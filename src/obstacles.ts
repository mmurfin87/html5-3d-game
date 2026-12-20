import { Matrix4, Vector3 } from "three";

// A capsule around the chassis against round footprints. The same footprints
// are registered when the matching scenery is built.
export class Obstacles {
  private items: {x:number;z:number;radius:number}[]=[];
  private period:number;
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
    for(const item of this.items) {
      const reach=5+item.radius;
      const a=item.x-x;
      if(Math.abs(a)>reach+6) continue;
      let b=item.z-z;
      if(this.period) b-=this.period*Math.round(b/this.period);
      if(Math.abs(b)>reach+6) continue;
      const t=Math.max(-6,Math.min(6,a*dx+b*dz));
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
