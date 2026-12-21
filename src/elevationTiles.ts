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

// Four terrain patches per overview block. Each block includes its far edge.
export const block=cells*4, radius=6;
export function meshCenter(east:number,south:number){
  const center=(n:number,origin:number,length:number)=>
    Math.max(0,Math.min((length-1)/cells-1,Math.floor((n/spacing+origin)/cells)));
  return [center(east,eastOrigin,columns),center(south,southOrigin,rows)];
}

function overviewKeys(east:number,south:number){
  const [cx,cz]=meshCenter(east,south);
  const keys=new Set<string>();
  // Include one extra cell for normals on the outermost mesh edges.
  const start=(c:number)=>Math.max(0,Math.floor(((c-radius)*cells-1)/block));
  const end=(c:number,n:number)=>Math.floor(Math.min(n-2,(c+radius+1)*cells+1)/block);
  for(let x=start(cx);x<=end(cx,columns);x++)
    for(let z=start(cz);z<=end(cz,rows);z++) keys.add(x+"_"+z);
  return keys;
}

function overviewAt(pages:Map<string,Uint16Array>,i:number,j:number){
  const x=Math.floor(Math.min(columns-2,i)/block),z=Math.floor(Math.min(rows-2,j)/block);
  return pages.get(x+"_"+z)?.[(j-z*block)*(block+1)+i-x*block];
}

// The sparse bootstrap is used only for placing resident objects before the
// first move. Rank each mask byte once to avoid expanding a regional DEM.
export function decodeOverview(bytes:Uint8Array){
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const offsets=new Uint32Array(Math.ceil(count/8));
  let cursor=offsets.length;
  for(let n=0;n<offsets.length;n++){
    offsets[n]=cursor;
    for(let bits=bytes[n];bits;bits&=bits-1) cursor+=2;
  }
  if(cursor!==bytes.length) throw Error("Invalid elevation overview");
  function get(k:number){
    const byte=k>>3,bit=1<<(k%8);
    if(!(bytes[byte]&bit)) return missing;
    let offset=offsets[byte];
    for(let bits=bytes[byte]&(bit-1);bits;bits&=bits-1) offset+=2;
    return data.getUint16(offset,true);
  }
  return (i:number,j:number)=>{
    const value=get(j*columns+i);
    if(value!==missing) return value;
    const a=j%4,b=i%4,k=(j-a)*columns+i-b;
    const nw=get(k),ne=get(k+4),sw=get(k+4*columns),se=get(k+4*columns+4);
    if(Math.max(nw,ne,sw,se)===missing) throw Error("Missing overview anchor");
    return Math.round(((4-a)*((4-b)*nw+b*ne)+a*((4-b)*sw+b*se))/16);
  };
}

export function overviewBlock(at:ReturnType<typeof decodeOverview>,x:number,z:number){
  const page=new Uint16Array((block+1)**2);
  for(let j=0;j<=block;j++) for(let i=0;i<=block;i++)
    page[j*(block+1)+i]=at(Math.min(columns-1,x*block+i),Math.min(rows-1,z*block+j));
  return page;
}

export class ElevationWindow {
  bootstrap?:ReturnType<typeof decodeOverview>;
  pages=new Map<string,Uint16Array>();
  active=new Map<string,Uint16Array>();
  datum:number;
  read:(key:string,signal?:AbortSignal)=>Promise<ArrayBuffer>;
  constructor(base:ReturnType<typeof decodeOverview>,read:(key:string,signal?:AbortSignal)=>Promise<ArrayBuffer>){
    this.bootstrap=base;
    this.datum=base(eastOrigin,southOrigin);
    this.read=read;
  }
  at(i:number,j:number){
    const x=Math.floor(Math.min(columns-2,i)/cells),z=Math.floor(Math.min(rows-2,j)/cells);
    const patch=this.active.get(x+"_"+z);
    if(patch) return patch[(j-z*cells)*(cells+1)+i-x*cells];
    return overviewAt(this.pages,i,j)??this.bootstrap?.(i,j)??this.datum;
  }
  async prepare(keys:Set<string>,east:number,south:number,signal?:AbortSignal){
    signal?.throwIfAborted();
    const pages=new Map<string,Uint16Array>(),next=new Map<string,Uint16Array>();
    const wanted=overviewKeys(east,south);
    // Long edges can extend past the visible window.
    for(const key of keys){
      const [x,z]=key.split("_").map(Number);
      wanted.add(Math.floor(x*cells/block)+"_"+Math.floor(z*cells/block));
    }
    await Promise.all([...wanted].map(async key=>{
      const [x,z]=key.split("_").map(Number);
      const page=this.pages.get(key)??(this.bootstrap
        ?overviewBlock(this.bootstrap,x,z):new Uint16Array(await this.read("base_"+key,signal)));
      if(page.length!==(block+1)**2) throw Error("Incomplete overview block "+key);
      pages.set(key,page);
    }));
    signal?.throwIfAborted();
    await Promise.all([...keys].map(async key=>{
      const loaded=this.active.get(key);
      if(loaded){next.set(key,loaded);return;}
      const patch=new Uint16Array(await this.read(key,signal));
      const indices=patchIndices(key);
      if(patch.length!==indices.length) throw Error("Incomplete elevation tile "+key);
      const [x,z]=key.split("_").map(Number);
      const bx=Math.floor(x*cells/block),bz=Math.floor(z*cells/block);
      const page=pages.get(bx+"_"+bz)!;
      for(let n=0;n<indices.length;n++){
        const k=indices[n],i=k%columns,j=Math.floor(k/columns);
        if((i%cells===0 || j%cells===0) &&
          patch[n]!==page[(j-bz*block)*(block+1)+i-bx*block])
          throw Error("Elevation border mismatch "+key);
      }
      next.set(key,patch);
    }));
    signal?.throwIfAborted();
    return ()=>{
      signal?.throwIfAborted();
      const dirty:number[]=[];
      for(const key of this.active.keys()) if(!next.has(key)) dirty.push(...patchIndices(key));
      for(const key of next.keys()) if(!this.active.has(key)) dirty.push(...patchIndices(key));
      this.pages=pages;
      this.active=next;
      this.bootstrap=undefined;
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
