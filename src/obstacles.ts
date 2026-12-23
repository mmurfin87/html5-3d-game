import type {Extent} from "./extent.ts";
import { Matrix4, Vector3 } from "three";

// Capsules around a vehicle against round footprints. The same footprints
// are registered when the matching scenery is built. Every query is given the
// vehicle's extent, so any number of vehicles can share the obstacles.
export class Obstacles {
  private items: {x:number;z:number;radius:number;toX:number;toZ:number}[]=[];
  private period:number;
  private cells=new Map<string,typeof this.items>();
  private spans:{x:number;z:number;cos:number;sin:number;half:number;base:number;top:number}[]=[];
  clearSpans(){this.spans.length=0;}
  span(x:number,z:number,angle:number,half:number,base:number,top:number){
    this.spans.push({x,z,cos:Math.cos(angle),sin:Math.sin(angle),half,base,top});
  }
  // The capsules for the body and any trailer, swung by the bend at the pin.
  private sections(e:Extent,x:number,z:number,heading:number,bend:number){
    const t=e.trailer;
    if(!t) return [{x,z,heading,reach:e.reach}];
    const theta=heading-bend;
    return [
      {x:x-t.offset*Math.sin(heading),z:z+t.offset*Math.cos(heading),heading,reach:e.reach},
      {x:x-t.pin*Math.sin(heading)-t.middle*Math.sin(theta),z:z+t.pin*Math.cos(heading)+t.middle*Math.cos(theta),
        heading:theta,reach:t.reach}
    ];
  }
  // The lowest free height over any part of a vehicle at this pose.
  clearance(e:Extent,x:number,z:number,heading:number,floor:number,bend=0){
    return Math.min(...this.sections(e,x,z,heading,bend).map(s=>this.headroom(s.x,s.z,s.heading,floor,s.reach,e.radius)));
  }
  private headroom(x:number,z:number,heading:number,floor:number,reach:number,radius:number){
    let free=Infinity;
    const dx=Math.sin(heading), dz=-Math.cos(heading);

    const steps=Math.ceil(reach*2);
    for(const s of this.spans){
      if(s.top-floor<1.2 || Math.abs(x-s.x)>24 || Math.abs(z-s.z)>24) continue;
      for(let sample=0;sample<=steps;sample++){
        const i=reach*(2*sample/steps-1);
        const a=x+i*dx-s.x,b=z+i*dz-s.z;
        const u=Math.max(0,Math.abs(a*s.cos-b*s.sin)-s.half);
        const v=Math.max(0,Math.abs(a*s.sin+b*s.cos)-.8);
        if(u*u+v*v<radius**2) free=Math.min(free,Math.max(0,s.base-floor));
      }
    }
    return free;
  }
  constructor(period=0) {this.period=period;}
  // Vehicles only meet the footprint. For someone on foot, it continues to
  // toX, toZ so that nobody slips between two samples of one wall.
  add(x:number,z:number,radius:number,toX=x,toZ=z) {
    const item={x,z,radius,toX,toZ};
    this.items.push(item);
    // The articulated rig tests both tractor and trailer every tick.
    if(!this.period){
      const margin=radius+16;
      for(let u=Math.floor((x-margin)/48);u<=Math.floor((x+margin)/48);u++)
        for(let v=Math.floor((z-margin)/48);v<=Math.floor((z+margin)/48);v++){
          const key=u+","+v;
          if(!this.cells.has(key)) this.cells.set(key,[]);
          this.cells.get(key)!.push(item);
        }
    }
  }
  // Bridge spans use a separate index and survive scenery window changes.
  replaceFootprints(groups:Iterable<Obstacles>){
    this.items=[];
    this.cells.clear();
    for(const group of groups) for(const p of group.items) this.add(p.x,p.z,p.radius,p.toX,p.toZ);
  }
  repeat(matrix:Matrix4,count:number) {
    for(let i=0;i<count;i++) {
      const {x,z,radius,toX,toZ}=this.items[i];
      const p=new Vector3(x,0,z).applyMatrix4(matrix);
      const to=new Vector3(toX,0,toZ).applyMatrix4(matrix);
      this.add(p.x,p.z,radius,to.x,to.z);
    }
  }
  get size() {return this.items.length;}
  // Whether someone on foot at this height would be standing in something.
  stops(x:number,z:number,radius:number,floor=0) {
    const nearby=this.period ? this.items : this.cells.get(Math.floor(x/48)+","+Math.floor(z/48)) ?? [];
    for(const item of nearby) {
      const a=x-item.x,u=item.toX-item.x,v=item.toZ-item.z;
      let b=z-item.z;
      if(this.period) b-=this.period*Math.round(b/this.period);
      const t=Math.max(0,Math.min(1,(a*u+b*v)/(u*u+v*v || 1)));
      if(Math.hypot(a-t*u,b-t*v)<item.radius+radius) return true;
    }
    return this.spans.some(s=>{
      if(s.base-floor>.3 || s.top-floor<.3) return false;
      const a=x-s.x,b=z-s.z;
      return Math.hypot(Math.max(0,Math.abs(a*s.cos-b*s.sin)-s.half),
        Math.max(0,Math.abs(a*s.sin+b*s.cos)-.47))<radius;
    });
  }
  blocked(e:Extent,x:number,z:number,heading:number,bend=0) {
    return this.sections(e,x,z,heading,bend).some(s=>this.hits(s.x,s.z,s.heading,s.reach,e.radius));
  }
  private hits(x:number,z:number,heading:number,extent:number,radius:number){
    const dx=Math.sin(heading), dz=-Math.cos(heading);

    const nearby=this.period || extent+radius>16 ? this.items :
      this.cells.get(Math.floor(x/48)+","+Math.floor(z/48)) ?? [];
    for(const item of nearby) {
      const reach=radius+item.radius;
      const a=item.x-x;
      if(Math.abs(a)>reach+extent) continue;
      let b=item.z-z;
      if(this.period) b-=this.period*Math.round(b/this.period);
      if(Math.abs(b)>reach+extent) continue;
      const t=Math.max(-extent,Math.min(extent,a*dx+b*dz));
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
