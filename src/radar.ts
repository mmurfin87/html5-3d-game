import {Outlook,type Observation,type Ray} from "./forecast.ts";
import type { Weather } from "./weather.ts";

export const sectors=72, bins=24, range=6000, sweepSeconds=5;
export const arc=2*Math.PI/sectors;
// The antenna only measures the sector currently passing through its beam.
// Keep each spoke's original position so old echoes follow the road as we move.
export class Receiver {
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
    if(this.population!==weather.cells){
      this.population=weather.cells;
      this.forecast=new Outlook();
      this.rays=[];
      this.scanned=0;
      this.history=[];
      this.tick=this.second=-1;
      this.lastSweep=undefined;
    }
    let changed=this.second!==Math.floor(time);
    if(changed){
      this.second=Math.floor(time);
      const {surface:s,gust,shear,upper,mm,type}=weather.local;
      this.history.push({temperature:s.temperature,humidity:s.humidity,pressure:s.pressure,
        time,shear,lapse:s.temperature-upper.temperature,mm,snow:type==="Snow",east:s.east*gust,forward:s.forward*gust});
      if(this.history.length>61) this.history.shift();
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
      for(let j=0;j<bins;j++){
        const r=(j+.5)*range/bins;
        const {mm,type}=weather.sample(weather.local.hour,r*Math.sin(bearing),road+r*Math.cos(bearing));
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
