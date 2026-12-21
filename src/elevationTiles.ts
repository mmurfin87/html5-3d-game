import {mapMetres} from "./worldScale.ts";

export const floridaGrid={columns:705,rows:865,eastOrigin:320,southOrigin:608};
export const spacing=75;
export const cells=32;
const {columns,rows,eastOrigin,southOrigin}=floridaGrid;
const count=columns*rows;
export const missing=65535;

// Grid coordinates refer to the original raster, including its outermost row.
export function patchIndices(key:string){
  const [x,z]=key.split("_").map(Number);
  const indices=[];
  for(let j=z*cells;j<=Math.min((z+1)*cells,rows-1);j++)
    for(let i=x*cells;i<=Math.min((x+1)*cells,columns-1);i++) indices.push(j*columns+i);
  return indices;
}

export function includeBounds(keys:Set<string>,x:number,z:number,u:number,v:number){
  const tile=(n:number,origin:number,length:number)=>
    Math.max(0,Math.min(Math.ceil((length-1)/cells)-1,Math.floor((n/spacing+origin)/cells)));
  for(let i=tile(x,eastOrigin,columns);i<=tile(u,eastOrigin,columns);i++)
    for(let j=tile(z,southOrigin,rows);j<=tile(v,southOrigin,rows);j++) keys.add(i+"_"+j);
}

// One bit per source sample, followed by the selected little-endian heights.
export function decodeOverview(bytes:Uint8Array){
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const grid=new Uint16Array(count);
  let cursor=Math.ceil(count/8);
  for(let i=0;i<count;i++){
    grid[i]=missing;
    if(bytes[i>>3]&(1<<(i%8))){
      grid[i]=data.getUint16(cursor,true);
      cursor+=2;
    }
  }
  if(cursor!==bytes.length) throw Error("Invalid elevation overview");
  for(let j=0;j<rows;j++) for(let i=0;i<columns;i++){
    if(grid[j*columns+i]!==missing) continue;
    const a=j%4,b=i%4,k=(j-a)*columns+i-b;
    const corners=[grid[k],grid[k+4],grid[k+4*columns],grid[k+4*columns+4]];
    if(!a && !b || corners.includes(missing)) throw Error("Missing overview anchor");
    const [nw,ne,sw,se]=corners;
    grid[j*columns+i]=Math.round(((4-a)*((4-b)*nw+b*ne)+a*((4-b)*sw+b*se))/16);
  }
  return grid;
}

export class ElevationWindow {
  base:Uint16Array;
  active=new Map<string,Uint16Array>();
  heights:Uint16Array;
  read:(key:string)=>Promise<ArrayBuffer>;
  constructor(base:Uint16Array,read:(key:string)=>Promise<ArrayBuffer>){
    this.base=base;
    this.heights=base.slice();
    this.read=read;
  }
  async prepare(keys:Set<string>){
    const next=new Map<string,Uint16Array>();
    await Promise.all([...keys].map(async key=>{
      const loaded=this.active.get(key);
      if(loaded){next.set(key,loaded);return;}
      const patch=new Uint16Array(await this.read(key));
      const indices=patchIndices(key);
      if(patch.length!==indices.length) throw Error("Incomplete elevation tile "+key);
      for(let n=0;n<indices.length;n++){
        const k=indices[n];
        if((k%columns%cells===0 || Math.floor(k/columns)%cells===0) && patch[n]!==this.base[k])
          throw Error("Elevation border mismatch "+key);
      }
      next.set(key,patch);
    }));
    return ()=>{
      const dirty:number[]=[];
      const apply=(key:string,patch?:Uint16Array)=>{
        patchIndices(key).forEach((k,n)=>{
          const value=patch?patch[n]:this.base[k];
          if(this.heights[k]!==value){this.heights[k]=value;dirty.push(k);}
        });
      };
      for(const key of this.active.keys()) if(!next.has(key)) apply(key);
      for(const [key,patch] of next) if(!this.active.has(key)) apply(key,patch);
      this.active=next;
      return dirty;
    };
  }
}

export function roadBounds(keys:Set<string>,a:{x:number;z:number},b:{x:number;z:number}){
  // Include shoulders, spline overshoot and a full cell for normal computation.
  const pad=spacing*2+Math.hypot(a.x-b.x,a.z-b.z)*mapMetres*.5;
  includeBounds(keys,Math.min(a.x,b.x)*mapMetres-pad,Math.min(a.z,b.z)*mapMetres-pad,
    Math.max(a.x,b.x)*mapMetres+pad,Math.max(a.z,b.z)*mapMetres+pad);
}
