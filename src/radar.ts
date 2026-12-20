import {instruments} from "./devices.ts";
import {Outlook,type Observation,type Ray} from "./forecast.ts";
import type { Weather } from "./weather.ts";

export const sectors=72, bins=24, range=6000, sweepSeconds=5;
export const arc=2*Math.PI/sectors;
// The antenna only measures the sector currently passing through its beam.
// Keep each spoke's original position so old echoes follow the road as we move.
export class Receiver {
  readonly online=instruments();
  private previous=instruments();
  offlineSince?:number;
  forecast=new Outlook();
  rays:Ray[]=[];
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
      this.population=weather.cells;
      this.history=[];
      this.second=-1;
    }
    if(restart){
      this.forecast=new Outlook();
      this.scanned=0;
      this.tick=-1;
      this.lastSweep=undefined;
      this.offlineSince=d.scanner && d.receiver ? undefined : time;
      this.rays=[];
    }
    let changed=restart || this.second!==Math.floor(time) || d.speed!==prev.speed ||
      d.vane!==prev.vane || d.probe!==prev.probe || d.pressure!==prev.pressure;
    Object.assign(prev,d);
    if(!d.receiver) return;
    if(changed){
      const second=Math.floor(time);
      if(second===this.second) this.history.pop();
      this.second=second;
      const {surface:s,gust,shear,upper,mm,type}=weather.local;
      this.history.push({
        temperature:d.probe?s.temperature:undefined,
        humidity:d.probe?s.humidity:undefined,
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
    const position=time*sectors/sweepSeconds;
    this.angle=position*arc;
    const end=Math.floor(position);
    if(this.tick<0) this.tick=end-1;
    for(;this.tick<end;){
      const i=++this.tick%sectors;
      const bearing=(i+.5)*arc;
      const ray=this.rays[i]??={road,time,returns:new Uint8Array(bins),rate:new Float32Array(bins)};
      ray.road=road;
      ray.time=time;
      // The taller aft aerial shadows the two sectors straddling dead astern.
      ray.blind=Math.abs(bearing-Math.PI)<arc;
      for(let j=0;!ray.blind && j<bins;j++){
        const r=(j+.5)*range/bins;
        const sample=weather.sample(weather.local.hour,r*Math.sin(bearing),road+r*Math.cos(bearing));
        // Weak returns fall below sensitivity at long range.
        const mm=sample.mm<.1+.8*(r/range)**2 ? 0 : sample.mm;
        const type=sample.type;
        const phase=type==="Snow"?1:type==="Sleet"||type==="Hail"?2:0;
        ray.rate[j]=mm;
        ray.returns[j]=!mm?0:1+phase*3+(mm<3?0:mm<15?1:2);
      }
      if(++this.scanned===sectors){
        this.lastSweep=time;
        this.scanned=0;
        this.forecast.scan(this.rays,range,time,road);
        changed=true;
      }
    }
    if(changed) this.forecast.report(this.history,time,road);
  }
}
