import {instruments} from "./devices.ts";
import {Outlook,type Observation,type Ray} from "./forecast.ts";
import type { Weather } from "./weather.ts";

export const sectors=72, bins=24, range=6000, sweepSeconds=5;
export const arc=2*Math.PI/sectors;
// Near the truck, resolve both sides of a vortex inside a forecast bin.
export const closeRange=1500;
const coarse=range/bins, subdivision=5, nearBins=closeRange/coarse;
export const closeGates=nearBins*subdivision, gates=closeGates+bins-nearBins;
export const edge=(j:number)=>j<=closeGates ? j*coarse/subdivision : closeRange+(j-closeGates)*coarse;
type Spoke=Ray & {velocity:Float32Array; precip:Uint8Array};
type Rotation={x:number;y:number;time:number;difference:number};

// Look across bearings at the same range. Compare only consecutive, wet
// samples, including the wrap from the last spoke back to the first.
function couplet(rays:Spoke[],i:number,previous?:Rotation){
  const ray=rays[i];
  for(let k=1;k<=5;k++){
    const other=rays[(i+sectors-k)%sectors];
    if(!other || other.blind || ray.time-other.time>.85) break;
    for(let j=0;j<gates;j++){
      const distance=(edge(j)+edge(j+1))/2;
      if(distance*k*arc>300) break;
      const a=ray.velocity[j], b=other.velocity[j];
      if(a*b>=0 || Math.min(Math.abs(a),Math.abs(b))<15) continue;
      const difference=Math.abs(a-b);
      // Require a tighter reversal as the beams diverge, so a broad
      // crosswind passing through zero does not resemble a vortex.
      if(difference<55+7*k || (previous && ray.time-previous.time<1 && difference<=previous.difference)) continue;
      const bearing=(i+.5-k/2)*arc;
      previous={x:distance*Math.sin(bearing),y:ray.road+distance*Math.cos(bearing),
        time:ray.time,difference};
    }
  }
  return previous;
}

// The antenna only measures the sector currently passing through its beam.
// Keep each spoke's original position so old echoes follow the road as we move.
export const strikeLifetime=15;
export class Receiver {
  strikes:{x:number;y:number;time:number}[]=[];
  private seen=new WeakSet<Weather["strike"]>();
  readonly online=instruments();
  private previous=instruments();
  offlineSince?:number;
  forecast=new Outlook();
  rays:Spoke[]=[];
  rotation?:Rotation;
  warning(road:number){
    const r=this.rotation;
    if(!r) return "";
    const distance=Math.hypot(r.x,r.y-road);
    return "Tornado warning · "+(distance<100?"<100 m":Math.round(distance/100)*100+" m");
  }
  history:Observation[]=[];
  angle=0;
  lastSweep?:number;
  private scanned=0;
  private tick=-1;
  private second=-1;
  private population?:Weather["cells"];

  observe(weather:Weather, road:number){
    const time=weather.elapsed;
    const d=this.online, prev=this.previous;
    const reset=this.population!==weather.cells || d.receiver!==prev.receiver;
    const restart=reset || d.scanner!==prev.scanner;
    if(reset){
      this.strikes=[];
      this.population=weather.cells;
      this.history=[];
      this.second=-1;
    }
    // Passive pickup on the radio mast runs independently of the sweep.
    // Consume events even during outages so recovery cannot replay them.
    while(this.strikes.length && time-this.strikes[0].time>=strikeLifetime) this.strikes.shift();
    for(const bolt of [weather.strike,weather.visibleStrike]){
      if(this.seen.has(bolt)) continue;
      this.seen.add(bolt);
      if(reset || !d.receiver || !d.radio || bolt.time<0 || bolt.target==="Cloud") continue;
      const {x,y}=bolt;
      if(Math.hypot(x,y-road)<=range) this.strikes.push({x,y,time});
    }
    if(restart){
      this.forecast=new Outlook();
      this.scanned=0;
      this.tick=-1;
      this.lastSweep=undefined;
      this.offlineSince=d.scanner && d.receiver ? undefined : time;
      this.rays=[];
      this.rotation=undefined;
    }
    let changed=restart || this.second!==Math.floor(time) || d.speed!==prev.speed ||
      d.vane!==prev.vane || d.humidity!==prev.humidity || d.probe!==prev.probe || d.pressure!==prev.pressure;
    Object.assign(prev,d);
    if(!d.receiver) return;
    if(changed){
      const second=Math.floor(time);
      if(second===this.second) this.history.pop();
      this.second=second;
      const {surface:s,gust,shear,upper,mm,type}=weather.local;
      this.history.push({
        temperature:d.probe?s.temperature:undefined,
        humidity:d.humidity?s.humidity:undefined,
        pressure:d.pressure?s.pressure:undefined,
        speed:d.speed?Math.hypot(s.east,s.forward)*gust:undefined,
        bearing:d.vane?Math.atan2(s.east,s.forward):undefined,
        shear:d.speed && d.vane?shear:undefined,
        lapse:d.probe?s.temperature-upper.temperature:undefined,
        time,mm,snow:type==="Snow"
      });
      if(this.history.length>61) this.history.shift();
    }
    if(!d.scanner){
      if(changed) this.forecast.report(this.history,time,road,false);
      return;
    }
    const hadRotation=!!this.rotation;
    if(this.rotation && time-this.rotation.time>sweepSeconds+1) this.rotation=undefined;
    const position=time*sectors/sweepSeconds;
    this.angle=position*arc;
    const end=Math.floor(position);
    if(this.tick<0) this.tick=end-1;
    for(;this.tick<end;){
      const i=++this.tick%sectors;
      const bearing=(i+.5)*arc;
      const ray=this.rays[i]??={road,time,returns:new Uint8Array(bins),rate:new Float32Array(bins),
        velocity:new Float32Array(gates),precip:new Uint8Array(gates)};
      ray.road=road;
      ray.time=time;
      // The taller aft aerial shadows the two sectors straddling dead astern.
      ray.blind=Math.abs(bearing-Math.PI)<arc;
      const east=Math.sin(bearing),forward=Math.cos(bearing);
      for(let j=0;!ray.blind && j<gates;j++){
        const r=(edge(j)+edge(j+1))/2;
        const sample=weather.sample(weather.local.hour,r*east,road+r*forward);
        const mm=sample.mm<.1+.8*(r/range)**2 ? 0 : sample.mm;
        const {type,surface}=sample;
        const phase=type==="Snow"?1:type==="Sleet"||type==="Hail"?2:0;
        ray.precip[j]=!mm?0:1+phase*3+(mm<3?0:mm<15?1:2);
        // Ground-relative radial velocity, positive away. Dry gates have no scatterers.
        ray.velocity[j]=mm && surface ? surface.east*east+surface.forward*forward : 0;
        // Preserve the original uniform forecast grid at its exact sample centres.
        if(j>=closeGates || j%subdivision===Math.floor(subdivision/2)){
          const index=Math.floor(r/coarse);
          ray.rate[index]=mm;
          ray.returns[index]=ray.precip[j];
        }
      }
      if(!ray.blind) this.rotation=couplet(this.rays,i,this.rotation);
      if(++this.scanned===sectors){
        this.lastSweep=time;
        this.scanned=0;
        this.forecast.scan(this.rays,range,time,road);
        changed=true;
      }
    }
    if(changed || hadRotation!==!!this.rotation)
      this.forecast.report(this.history,time,road,true,!!this.rotation);
  }
}
