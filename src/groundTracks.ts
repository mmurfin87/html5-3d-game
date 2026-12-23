import type { Tire } from "./tires.ts";
import {shovelFloor} from "./roofSnow.ts";
import type {Deposit} from "./snow.ts";
import {highwayTileLength as tileLength} from "./exterior.ts";
import type {CarFootprint} from "./highway.ts";

// Integer cell centres align with the edges of the two carriageways.
// An empty slot inherits the regional deposit without any local samples.
export const width=144, height=224;
const index=(x:number,z:number)=>(z+height/2)*width+x+width/2;
const level=(x:number,z:number)=>Math.max(Math.abs(x),Math.abs(z));
const fields=new WeakMap<Deposit,GroundTracks>();
export function groundDepth(d:Deposit,x:number,z:number){
  return fields.get(d)?.depthAt(x,z) ?? d.depth;
}
export function shovelGround(d:Deposit,x:number,z:number,amount:number){
  return fields.get(d)?.shovel(x,z,amount) ?? false;
}

// Relief of -128 is a full footprint, which is 12 cm in a deep pack. Values
// beyond it are shoveled pits, always at 12 cm per 128 units.
const deepest=.12,perMetre=128/deepest,cutSize=8;

// The chevron repeats every .365 terrain units, so 200 periods span
// exactly 73 whole cells. Both wheels share the same two-cell-wide stamp.
const repeat=73;
function treadPattern(n:number){
  const pattern=new Uint8Array(repeat*n*2*n);
  for(let r=0;r<repeat*n;r++){
    const z=(r+.5)/n-.5;
    for(let c=0;c<2*n;c++){
      const lateral=Math.abs((c+.5)/n-1);
      pattern[r*2*n+c]=Math.cos((z-lateral*.28)*Math.PI*2/.365)>0 ? 8 : 50;
    }
  }
  return pattern;
}

// Packed by detail level. A slot is also an instance ID in the terrain mesh.
// Reserve bounded pools once, with no per-footstep arrays or objects.
export class Patches {
  n:number;
  count=0;
  centers:Float32Array;
  samples:Uint8Array;
  readonly tread:Uint8Array;
  centersDirty=false;
  dirty=false;
  constructor(n:number,capacity:number){
    this.n=n;
    this.tread=treadPattern(n);
    this.centers=new Float32Array(capacity*2);
    this.samples=new Uint8Array(capacity*n*n);
  }
  add(x:number,z:number){
    const i=this.count++, size=this.n*this.n;
    this.centers[2*i]=x;
    this.centers[2*i+1]=z;
    this.samples.fill(128,i*size,(i+1)*size);
    this.centersDirty=this.dirty=true;
    return i;
  }
  remove(i:number,slots:Uint16Array){
    const last=--this.count,size=this.n*this.n;
    if(last!==i){
      const x=this.centers[2*last],z=this.centers[2*last+1];
      slots[index(x,z)]=i+1;
      this.centers[2*i]=x;
      this.centers[2*i+1]=z;
      this.samples.copyWithin(i*size,last*size,(last+1)*size);
    }
    this.centersDirty=this.dirty=true;
  }
}

export class GroundTracks {
  // The slot table doubles as the flat mesh's cutout map.
  slots=new Uint16Array(width*height);
  changed=true;
  near=new Patches(8,20*40);
  middle=new Patches(4,56*56);
  far=new Patches(2,width*height);
  batches=[this.near,this.middle,this.far];
  // Reuse scratch space across origin shifts. Only cells changing level
  // need a copy while the destination pools are still being compacted.
  private transfers:{x:number;z:number;n:number;data:Uint8Array}[]=[];
  // Shoveled depth in metres, 8 × 8 per cell at every level of detail.
  // Keys use landscape rows, so pits stay put when the origin shifts.
  private cuts=new Map<number,Float32Array>();
  private ground?:Deposit;
  private mass=0;
  private origin=0;
  scroll=0;
  private strides=new WeakMap<object,number>();
  private cars:CarFootprint[];
  constructor(cars:CarFootprint[]=[]){ this.cars=cars; }

  private batch(x:number,z:number){
    const d=level(x,z);
    // Include the entire playable road ahead of the steps, allowing up
    // to four cells of travel either side of the last origin shift.
    if(Math.abs(x)<10 && z>=-23 && z<=15) return this.near;
    return d<28 ? this.middle : this.far;
  }
  private cutKey(x:number,z:number){ return (z-this.origin)*width+x+width/2; }
  // u and v are fractions across the cell. Returned in sample units.
  private cut(x:number,z:number,u:number,v:number){
    if(!this.cuts.size) return 0;
    const cell=this.cuts.get(this.cutKey(x,z));
    if(!cell) return 0;
    const at=(t:number)=>Math.max(0,Math.min(cutSize-1,Math.floor(t*cutSize)));
    return cell[at(v)*cutSize+at(u)]*perMetre;
  }
  // Clear the cell and a margin beyond it. Edges between cells are averaged,
  // so an untouched neighbour would otherwise leave a wall along the seam.
  shovel(px:number,pz:number,amount:number){
    const depth=this.ground?.depth ?? 0;
    const cx=Math.round(px),cz=Math.round(pz-this.scroll),reach=.75;
    const unit=Math.min(deepest,depth*.65);
    let removed=false;
    for(let z=cz-1;z<=cz+1;z++) for(let x=cx-1;x<=cx+1;x++){
      if(x< -width/2 || x>=width/2 || z< -height/2 || z>=height/2) continue;
      const b=this.batch(x,z),n=b.n;
      const key=this.cutKey(x,z);
      let cell=this.cuts.get(key);
      for(let r=0;r<cutSize;r++) for(let c=0;c<cutSize;c++){
        const u=(c+.5)/cutSize,v=(r+.5)/cutSize;
        if(Math.abs(x+u-.5-cx)>reach || Math.abs(z+v-.5-cz)>reach) continue;
        const slot=this.slots[index(x,z)];
        const sample=slot ? b.samples[(slot-1)*n*n+Math.floor(v*n)*n+Math.floor(u*n)] : 128;
        const k=r*cutSize+c;
        const lift=Math.min(amount,depth+(sample-128)/128*unit-(cell?.[k] ?? 0)-shovelFloor);
        if(lift<=1e-6) continue;
        if(!cell) this.cuts.set(key,cell=new Float32Array(cutSize*cutSize));
        cell[k]+=lift;
        removed=true;
      }
      if(cell){
        this.ensure(b,x,z);
        b.dirty=true;
      }
    }
    return removed;
  }
  private ensure(b:Patches,x:number,z:number){
    const k=index(x,z);
    if(!this.slots[k]){
      this.slots[k]=b.add(x,z)+1;
      this.changed=true;
    }
    return (this.slots[k]-1)*b.n*b.n;
  }

  // Rebase in whole cells. Keep footprints in landscape coordinates and
  // resample only patches crossing a detail boundary. Preserve the deepest
  // impression when a footprint shrinks below one distant sample.
  private move(shift:number){
    this.slots.fill(0);
    this.changed=true;
    for(const b of this.batches){
      b.centersDirty=b.dirty=true;
      for(let i=0;i<b.count;i++){
        const x=b.centers[2*i];
        const z=b.centers[2*i+1]+shift;
        b.centers[2*i+1]=z;
        if(z>=-height/2 && z<height/2) this.slots[index(x,z)]=i+1;
      }
    }
    // Compact all three pools before inserting transfers. Their capacity
    // is bounded by area, so a full pool cannot accept incoming cells yet.
    let count=0;
    for(const b of this.batches){
      const size=b.n*b.n;
      for(let i=b.count-1;i>=0;i--){
        const x=b.centers[2*i],z=b.centers[2*i+1];
        if(z>=-height/2 && z<height/2){
          if(this.batch(x,z)===b) continue;
          const t=this.transfers[count++] ??= {x,z,n:b.n,data:new Uint8Array(this.near.n**2)};
          t.x=x;
          t.z=z;
          t.n=b.n;
          for(let k=0;k<size;k++) t.data[k]=b.samples[i*size+k];
          this.slots[index(x,z)]=0;
        }
        b.remove(i,this.slots);
      }
    }
    for(let j=0;j<count;j++){
      const {x,z,n,data}=this.transfers[j];
      const b=this.batch(x,z),offset=this.ensure(b,x,z);
      const size=Math.max(n,b.n);
      for(let r=0;r<size;r++) for(let c=0;c<size;c++){
        const v=data[Math.floor(r*n/size)*n+Math.floor(c*n/size)];
        const k=offset+Math.floor(r*b.n/size)*b.n+Math.floor(c*b.n/size);
        if(Math.abs(v-128)>Math.abs(b.samples[k]-128)) b.samples[k]=v;
      }
    }
    for(const key of this.cuts.keys()){
      const z=Math.floor(key/width)+this.origin;
      if(z< -height/2 || z>=height/2) this.cuts.delete(key);
    }
  }

  // Positive relief beside the barriers and parked vehicles. The landscape
  // repeats every highway tile, while footprints belong to a single tile.
  private bank(x:number,z:number,edge:number){
    if(z< -height/2 || z>=height/2) return;
    const b=this.batch(x,z),n=b.n,offset=this.ensure(b,x,z);
    for(let c=0;c<n;c++){
      const d=Math.abs(x+(c+.5)/n-.5-edge);
      const v=Math.round(128+90*Math.max(0,1-d/.58));
      for(let r=0;r<n;r++){
        const k=offset+r*n+c;
        if(b.samples[k]>=128) b.samples[k]=Math.max(b.samples[k],v);
      }
    }
    b.dirty=true;
  }
  private obstacles(){
    for(let z=-height/2;z<height/2;z++){
      this.bank(-11,z,-11);
      this.bank(11,z,10.7);
    }
    for(const car of this.cars){
      const center=car.z+this.origin;
      const start=center-Math.round(center/tileLength)*tileLength;
      for(let j=-1;j<=1;j++){
        const z=start+j*tileLength;
        for(let r=Math.round(z-car.length/2);r<=Math.round(z+car.length/2);r++)
          for(const side of [-1,1]){
            const edge=car.x+side*car.width/2;
            this.bank(Math.round(edge),r,edge);
          }
      }
    }
  }

  update(ground:Deposit,distance:number){
    const origin=Math.round(distance/8)*8,shift=origin-this.origin;
    this.origin=origin;
    this.scroll=distance-origin;
    const reset=ground!==this.ground || Math.abs(shift)>=height || (!ground.mass && this.mass>0);
    if(reset){
      if(this.ground) fields.delete(this.ground);
      this.ground=ground;
      fields.set(ground,this);
      this.slots.fill(0);
      this.cuts.clear();
      this.changed=true;
      for(const b of this.batches){ b.count=0; b.dirty=true; }
      this.strides=new WeakMap();
    }
    if(!ground.mass){ this.mass=0; return; }
    if(shift && !reset) this.move(shift);
    // Once the surroundings melt to the bottom of a pit, new snow fills both.
    for(const cell of this.cuts.values()) for(let k=0;k<cell.length;k++)
      if(cell[k]>ground.depth) cell[k]=ground.depth;
    if(reset || shift || !this.mass) this.obstacles();
    const fade=Math.round((ground.mass-this.mass)*32);
    if(!reset && fade>0) this.bury(fade);
    if(reset || fade || !this.mass) this.mass=ground.mass;
  }

  private bury(fade:number){
    for(const b of this.batches){
      const size=b.n*b.n;
      for(let i=b.count-1;i>=0;i--){
        let flat=!this.cuts.has(this.cutKey(b.centers[2*i],b.centers[2*i+1]));
        for(let k=i*size;k<(i+1)*size;k++){
          if(b.samples[k]<128){
            b.samples[k]=Math.min(128,b.samples[k]+fade);
            b.dirty=true;
          }
          if(b.samples[k]!==128) flat=false;
        }
        if(flat){
          this.slots[index(b.centers[2*i],b.centers[2*i+1])]=0;
          b.remove(i,this.slots);
          this.changed=true;
        }
      }
    }
  }

  // Return the closest sample in a tile touching this edge or corner.
  // Missing tiles are rendered by a single flat run, so pin their edges.
  private adjoining(x:number,z:number,u:number,v:number){
    if(x< -width/2 || x>=width/2 || z< -height/2 || z>=height/2) return NaN;
    const slot=this.slots[index(x,z)];
    if(!slot) return NaN;
    const b=this.batch(x,z),n=b.n;
    return b.samples[(slot-1)*n*n+Math.min(n-1,Math.floor(v*n))*n+Math.min(n-1,Math.floor(u*n))]-128
      -this.cut(x,z,u,v);
  }

  private corner(x:number,z:number){
    const sum=this.adjoining(x-1,z-1,1,1)+this.adjoining(x,z-1,0,1)
      +this.adjoining(x-1,z,1,0)+this.adjoining(x,z,0,0);
    return Number.isNaN(sum) ? 0 : sum/4;
  }

  // Both sides evaluate in the same order. Different resolutions share
  // a straight segment between corners to avoid cracks at T-junctions.
  vertex(x:number,z:number,n:number,c:number,r:number){
    const edgeX=c<0 || c>=n,edgeZ=r<0 || r>=n;
    if(!edgeX && !edgeZ) return this.batch(x,z).samples[(this.slots[index(x,z)]-1)*n*n+r*n+c]-128
      -this.cut(x,z,(c+.5)/n,(r+.5)/n);
    if(c>=n) x++;
    if(r>=n) z++;
    if(edgeX && edgeZ) return this.corner(x,z);
    const t=((edgeX ? r : c)+.5)/n;
    const a=x-Number(edgeX),b=z-Number(edgeZ);
    if(this.batch(a,b)!==this.batch(x,z)){
      return (1-t)*this.corner(x,z)+t*this.corner(x+Number(edgeZ),z+Number(edgeX));
    }
    const sum=edgeX ? this.adjoining(a,b,1,t)+this.adjoining(x,z,0,t)
                    : this.adjoining(a,b,t,1)+this.adjoining(x,z,t,0);
    return Number.isNaN(sum) ? 0 : sum/2;
  }

  depthAt(px:number,pz:number){
    const depth=this.ground?.depth ?? 0;
    pz-=this.scroll;
    const x=Math.round(px),z=Math.round(pz);
    if(x< -width/2 || x>=width/2 || z< -height/2 || z>=height/2) return depth;
    const slot=this.slots[index(x,z)];
    if(!slot) return depth;
    const b=this.batch(x,z),n=b.n;
    const u=(px-x+.5)*n-.5,v=(pz-z+.5)*n-.5;
    const a=Math.floor(u),r=Math.floor(v);
    const sample=(c:number,row:number)=>this.vertex(x,z,n,c,row);
    const fx=a<0 ? 2*u+1 : a===n-1 ? 2*(u-a) : u-a;
    const fz=r<0 ? 2*v+1 : r===n-1 ? 2*(v-r) : v-r;
    const relief=sample(a,r)*(1-Math.max(fx,fz))+sample(a+1,r+1)*Math.min(fx,fz)
      + (fx>fz ? sample(a+1,r)*(fx-fz) : sample(a,r+1)*(fz-fx));
    return Math.max(0,depth+Math.max(-128,relief)/128*Math.min(deepest,depth*.65)
      +Math.min(0,relief+128)/perMetre);
  }

  // Sweep the contact strip between frames. The tread phase is fixed to
  // the terrain so the same chevrons survive rebasing and repeated passes.
  roll(travel:number,tires:readonly Tire[]) {
    if(!this.ground?.mass || !travel) return;
    for(const tire of tires){
      const center=tire.z-this.scroll;
      const first=center+Math.min(0,travel)-.32;
      const last=center+Math.max(0,travel)+.32;
      for(let z=Math.max(-height/2,Math.round(first));z<=Math.min(height/2-1,Math.round(last));z++){
        // All three cells beneath a tire share the same level of detail.
        const b=this.batch(tire.x,z),n=b.n;
        const start=Math.max(0,Math.ceil((first-z+.5)*n-.5));
        const end=Math.min(n,Math.floor((last-z+.5)*n-.5)+1);
        if(start>=end) continue;
        const phase=((z-this.origin)%repeat+repeat)%repeat;
        for(let x=tire.minX;x<=tire.maxX;x++){
          const base=this.ensure(b,x,z);
          const offset=(x-tire.x)*n+n/2;
          const left=Math.max(0,-offset),right=Math.min(n,2*n-offset);
          for(let r=start;r<end;r++){
            const stamp=(phase*n+r)*2*n+offset;
            const row=base+r*n;
            for(let c=left;c<right;c++){
              const pressed=b.tread[stamp+c];
              if(b.samples[row+c]>pressed){
                b.samples[row+c]=pressed;
                b.dirty=true;
              }
            }
          }
        }
      }
    }
  }

  step(actor:{x:number;z:number},dx:number,dz:number,crawling=false){
    if(!this.ground?.mass) return;
    const travel=Math.hypot(dx,dz);
    if(!travel || travel>.5) return;
    const stride=this.strides.get(actor) ?? .01;
    const side=Math.sign(stride),left=Math.abs(stride)-travel;
    this.strides.set(actor,left>0 ? side*left : -side*Math.max(.001,left+(crawling ? .13 : .36)));
    if(left>0) return;
    const sin=dx/travel,cos=dz/travel,offset=crawling ? 0 : side*.085;
    const px=actor.x+offset*cos,pz=actor.z-offset*sin-this.scroll;
    for(let z=Math.round(pz-.25);z<=Math.round(pz+.25);z++)
      for(let x=Math.round(px-.25);x<=Math.round(px+.25);x++){
        if(x< -width/2 || x>=width/2 || z< -height/2 || z>=height/2) continue;
        const b=this.batch(x,z),n=b.n;
        const radius=Math.max(crawling ? .21 : .1,.68/n);
        const length=Math.max(.17,.68/n);
        const startX=Math.max(0,Math.floor((px-x+.25)*n));
        const startZ=Math.max(0,Math.floor((pz-z+.25)*n));
        const endX=Math.min(n,Math.ceil((px-x+.75)*n));
        const endZ=Math.min(n,Math.ceil((pz-z+.75)*n));
        for(let r=startZ;r<endZ;r++) for(let c=startX;c<endX;c++){
          const a=x+(c+.5)/n-.5-px,d=z+(r+.5)/n-.5-pz;
          const u=(a*cos-d*sin)/radius,v=(a*sin+d*cos)/length;
          const strength=Math.min(1,1.45-u*u-v*v);
          if(strength<=0) continue;
          const k=this.ensure(b,x,z)+r*n+c;
          b.samples[k]=Math.min(b.samples[k],Math.round(128*(1-strength)));
          b.dirty=true;
        }
      }
  }
}
