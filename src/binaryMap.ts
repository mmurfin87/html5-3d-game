import {decode} from "@msgpack/msgpack";
import {source} from "./mapFiles.ts";
import type {NodePoint,Tile} from "./roadTiles.ts";
import type {Context,Segment} from "./edgeCurve.ts";

// Florida vector block format. Each run resets its delta origin. Arithmetic
// stays in Number space because OSM IDs already exceed 32 bits.
export function* vectorRuns(bytes:Uint8Array){
  let pos=0;
  function integer(){
    let n=0;
    for(let scale=1;scale<=2**49;scale*=128){
      if(pos>=bytes.length) break;
      const b=bytes[pos++];
      n+=(b&127)*scale;
      if(b<128 && Number.isSafeInteger(n)) return n%2?-(n+1)/2:n/2;
    }
    throw Error("Invalid map integer");
  }
  while(pos<bytes.length){
    const road=integer(),ordinal=integer(),count=integer(),length=integer();
    if(road<0 || ordinal<0 || count<1 || length<0 || pos+length+3*count>bytes.length)
      throw Error("Invalid map run");
    const tags=bytes.subarray(pos,pos+length);
    pos+=length;
    const points:NodePoint[]=[];
    let id=0,x=0,y=0;
    for(let i=0;i<count;i++){
      id+=integer();x+=integer();y+=integer();
      if(!Number.isSafeInteger(id)||Math.abs(x)>180e7||Math.abs(y)>90e7) throw Error("Invalid map point");
      points.push([String(id),x/1e7,y/1e7]);
    }
    yield {road,ordinal,tags,points};
  }
}

export async function inflateMap(bytes:Uint8Array,limit=16*1024*1024){
  const stream=new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream("deflate"));
  const reader=stream.getReader(),chunks:Uint8Array[]=[];
  let length=0;
  while(true){
    const {value,done}=await reader.read();
    if(done) break;
    length+=value.length;
    if(length>limit){await reader.cancel();throw Error("Oversized map block");}
    chunks.push(value);
  }
  const raw=new Uint8Array(length);
  let offset=0;
  for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
  return raw;
}

export async function unpackMap(bytes:Uint8Array,version:string,key:string){
  const packet=decode(await inflateMap(bytes)) as {
    format:string;version:string;key:string;data:Omit<Tile,"edges">;geometry?:Uint8Array;contexts:Context[];
  };
  if(packet.format!=="SIT1" || packet.version!==version || packet.key!==key)
    throw Error("Wrong map packet "+key);
  if(key==="regions") return packet.data;
  if(!(packet.geometry instanceof Uint8Array) || !Array.isArray(packet.contexts)) throw Error("Missing geometry");
  const edges:Segment[]=[];
  for(const {road,ordinal,points} of vectorRuns(packet.geometry)){
    for(let i=1;i<points.length;i++)
      edges.push([road,ordinal+i-1,points[i-1],points[i],packet.contexts[edges.length]]);
  }
  if(edges.length!==packet.contexts.length) throw Error("Map context mismatch");
  return key.startsWith("route_")?edges:{...packet.data,edges};
}

export async function readMap<T>(root:string,version:string,key:string,signal:AbortSignal):Promise<T>{
  const response=await source.read(root+version+"/"+key+".bin",signal);
  if(!response.ok) throw Error(key+" "+response.status);
  const data=await unpackMap(new Uint8Array(await response.arrayBuffer()),version,key);
  signal.throwIfAborted();
  return data as T;
}
