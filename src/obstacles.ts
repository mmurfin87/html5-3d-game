import {horizontalScale,verticalScale,camperSize,semiSize} from "./worldScale.ts";
import {pin,rear} from "./trailer.ts";
import { Matrix4, Vector3 } from "three";

// A capsule around the chassis against round footprints. The same footprints
// are registered when the matching scenery is built.
export class Obstacles {
  private items: {x:number;z:number;radius:number}[]=[];
  private period:number;
  private cells=new Map<string,typeof this.items>();
  vehicleHeight=11.6;
  vehicleRadius=5;
  vehicleReach=6;
  camper=false;
  semi=false;
  scale=1;
  configure(camper:boolean,shipHeight:number,mapped:boolean,semi=false){
    this.camper=camper;
    const horizontal=mapped ? horizontalScale : 1;
    this.semi=semi;
    this.scale=horizontal;
    if(semi){
      this.vehicleHeight=semiSize.height/(mapped ? verticalScale : 1);
      this.vehicleRadius=semiSize.width/(2*horizontal);
      this.vehicleReach=(9.5-semiSize.front)/(2*horizontal)-this.vehicleRadius;
      return;
    }
    this.vehicleHeight=(camper ? camperSize.height : shipHeight)/(mapped ? verticalScale : 1);
    this.vehicleRadius=(camper ? camperSize.width/2 : 5)/horizontal;
    this.vehicleReach=(camper ? camperSize.length/2-camperSize.width/2 : 6)/horizontal;
  }
  private spans:{x:number;z:number;cos:number;sin:number;half:number;base:number;top:number}[]=[];
  clearSpans(){this.spans.length=0;}
  span(x:number,z:number,angle:number,half:number,base:number,top:number){
    this.spans.push({x,z,cos:Math.cos(angle),sin:Math.sin(angle),half,base,top});
  }
  // Project the chassis capsule onto narrow transverse slices of each deck.
  private sections(x:number,z:number,heading:number,bend:number){
    const h=pin/this.scale,offset=((semiSize.trailerFront+rear+.22)/2-pin)/this.scale;
    const theta=heading-bend;
    return [
      {x:x-.75*Math.sin(heading)/this.scale,z:z+.75*Math.cos(heading)/this.scale,heading,reach:this.vehicleReach},
      {x:x-h*Math.sin(heading)-offset*Math.sin(theta),z:z+h*Math.cos(heading)+offset*Math.cos(theta),
        heading:theta,reach:(semiSize.trailerLength+.22)/(2*this.scale)-this.vehicleRadius}
    ];
  }
  clearance(x:number,z:number,heading:number,floor:number,bend=0){
    if(!this.semi) return this.headroom(x,z,heading,floor,this.vehicleReach);
    return Math.min(...this.sections(x,z,heading,bend).map(s=>this.headroom(s.x,s.z,s.heading,floor,s.reach)));
  }
  private headroom(x:number,z:number,heading:number,floor:number,reach:number){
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
        if(u*u+v*v<this.vehicleRadius**2) free=Math.min(free,Math.max(0,s.base-floor));
      }
    }
    return free;
  }
  constructor(period=0) {this.period=period;}
  add(x:number,z:number,radius:number) {
    const item={x,z,radius};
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
    for(const group of groups) for(const p of group.items) this.add(p.x,p.z,p.radius);
  }
  repeat(matrix:Matrix4,count:number) {
    for(let i=0;i<count;i++) {
      const {x,z,radius}=this.items[i];
      const p=new Vector3(x,0,z).applyMatrix4(matrix);
      this.add(p.x,p.z,radius);
    }
  }
  get size() {return this.items.length;}
  blocked(x:number,z:number,heading:number,bend=0) {
    if(!this.semi) return this.hits(x,z,heading,this.vehicleReach);
    return this.sections(x,z,heading,bend).some(s=>this.hits(s.x,s.z,s.heading,s.reach));
  }
  private hits(x:number,z:number,heading:number,extent:number){
    const dx=Math.sin(heading), dz=-Math.cos(heading);

    const nearby=this.period || extent+this.vehicleRadius>16 ? this.items :
      this.cells.get(Math.floor(x/48)+","+Math.floor(z/48)) ?? [];
    for(const item of nearby) {
      const reach=this.vehicleRadius+item.radius;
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
