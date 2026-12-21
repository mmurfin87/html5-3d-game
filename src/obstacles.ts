import {horizontalScale,verticalScale,camperSize,semiSize} from "./worldScale.ts";
import { Matrix4, Vector3 } from "three";

// A capsule around the chassis against round footprints. The same footprints
// are registered when the matching scenery is built.
export class Obstacles {
  private items: {x:number;z:number;radius:number}[]=[];
  private period:number;
  vehicleHeight=11.6;
  vehicleRadius=5;
  vehicleReach=6;
  camper=false;
  private rearOffset=0;
  configure(camper:boolean,shipHeight:number,mapped:boolean,semi=false){
    this.camper=camper;
    const horizontal=mapped ? horizontalScale : 1;
    this.rearOffset=0;
    if(semi){
      const rear=semiSize.trailerFront+semiSize.trailerLength+.22;
      this.vehicleHeight=semiSize.height/(mapped ? verticalScale : 1);
      this.vehicleRadius=semiSize.width/(2*horizontal);
      this.vehicleReach=(rear-semiSize.front)/(2*horizontal)-this.vehicleRadius;
      this.rearOffset=(rear+semiSize.front)/(2*horizontal);
      return;
    }
    this.vehicleHeight=(camper ? camperSize.height : shipHeight)/(mapped ? verticalScale : 1);
    this.vehicleRadius=(camper ? camperSize.width/2 : 5)/horizontal;
    this.vehicleReach=(camper ? camperSize.length/2-camperSize.width/2 : 6)/horizontal;
  }
  private spans:{x:number;z:number;cos:number;sin:number;half:number;base:number;top:number}[]=[];
  span(x:number,z:number,angle:number,half:number,base:number,top:number){
    this.spans.push({x,z,cos:Math.cos(angle),sin:Math.sin(angle),half,base,top});
  }
  // Project the chassis capsule onto narrow transverse slices of each deck.
  clearance(x:number,z:number,heading:number,floor:number){
    let free=Infinity;
    const dx=Math.sin(heading), dz=-Math.cos(heading);
    x-=this.rearOffset*dx;
    z-=this.rearOffset*dz;
    const steps=Math.ceil(this.vehicleReach*2);
    for(const s of this.spans){
      if(s.top-floor<1.2 || Math.abs(x-s.x)>24 || Math.abs(z-s.z)>24) continue;
      for(let sample=0;sample<=steps;sample++){
        const i=this.vehicleReach*(2*sample/steps-1);
        const a=x+i*dx-s.x,b=z+i*dz-s.z;
        const u=Math.max(0,Math.abs(a*s.cos-b*s.sin)-s.half);
        const v=Math.max(0,Math.abs(a*s.sin+b*s.cos)-.8);
        if(u*u+v*v<this.vehicleRadius**2) free=Math.min(free,Math.max(0,s.base-floor));
      }
    }
    return free;
  }
  constructor(period=0) {this.period=period;}
  add(x:number,z:number,radius:number) {
    this.items.push({x,z,radius});
  }
  repeat(matrix:Matrix4,count:number) {
    for(let i=0;i<count;i++) {
      const {x,z,radius}=this.items[i];
      const p=new Vector3(x,0,z).applyMatrix4(matrix);
      this.add(p.x,p.z,radius);
    }
  }
  get size() {return this.items.length;}
  blocked(x:number,z:number,heading:number) {
    const dx=Math.sin(heading), dz=-Math.cos(heading);
    x-=this.rearOffset*dx;
    z-=this.rearOffset*dz;
    for(const item of this.items) {
      const reach=this.vehicleRadius+item.radius;
      const a=item.x-x;
      if(Math.abs(a)>reach+this.vehicleReach) continue;
      let b=item.z-z;
      if(this.period) b-=this.period*Math.round(b/this.period);
      if(Math.abs(b)>reach+this.vehicleReach) continue;
      const t=Math.max(-this.vehicleReach,Math.min(this.vehicleReach,a*dx+b*dz));
      if((a-t*dx)**2+(b-t*dz)**2<reach*reach) return true;
    }
    return false;
  }
}

// Reloading an off-road save must reproduce the same nearby obstacles.
export function sceneryRandom() {
  let seed=94371;
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
