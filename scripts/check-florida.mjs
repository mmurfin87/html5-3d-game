// Compare an external Florida sizing archive with the published Orlando packets.
import {open,readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {inflateMap,unpackMap,vectorRuns} from "../src/binaryMap.ts";
import {floridaGrid as grid} from "../src/elevationTiles.ts";
const dir=process.argv[2]??"../florida/archive";
const root="public/maps/orlando";
const {version}=JSON.parse(await readFile(root+"/manifest.json","utf8"));

async function* blocks(layer,include){
  const idx=await readFile(dir+"/"+layer+".idx");
  const file=await open(dir+"/"+layer+".bin");
  try{
    for(let i=0;i<idx.length;i+=20){
      const x=idx.readInt32LE(i),z=idx.readInt32LE(i+4);
      if(!include(x,z)) continue;
      const offset=Number(idx.readBigUInt64LE(i+8)),size=idx.readUInt32LE(i+16);
      const buf=Buffer.alloc(size);
      assert.equal((await file.read(buf,0,size,offset)).bytesRead,size);
      assert.equal(buf.readInt32LE(),x);
      assert.equal(buf.readInt32LE(4),z);
      assert.equal(buf.readUInt32LE(12),size-16);
      const data=await inflateMap(buf.subarray(16));
      if(layer!=="terrain") assert.equal(data.length,buf.readUInt32LE(8));
      yield {x,z,data,w:buf.readUInt16LE(8),h:buf.readUInt16LE(10)};
    }
  }finally{await file.close();}
}
const heights=await readFile("src/orlando-dem.bin");
let samples=0;
for await(const {x,z,data,w,h} of blocks("terrain",(x,z)=>x<grid.columns-grid.eastOrigin &&
  z<grid.rows-grid.southOrigin && x+128>-grid.eastOrigin && z+128>-grid.southOrigin)){
  assert.equal(data.length,w*h*2);
  const view=new DataView(data.buffer);
  for(let j=0;j<h;j++) for(let i=0;i<w;i++){
    const col=x+i+grid.eastOrigin,row=z+j+grid.southOrigin;
    if(col<0||row<0||col>=grid.columns||row>=grid.rows) continue;
    assert.equal(view.getInt16((j*w+i)*2,true),heights.readUInt16LE((row*grid.columns+col)*2));
    samples++;
  }
}
assert.equal(samples,grid.columns*grid.rows);
console.log(samples,"matching elevations");
const points=new Map(),edges=new Set();
const near=(x,z)=>Math.abs(x+9)<=3 && Math.abs(z+41)<=3;
const pair=(a,b)=>[a[0],b[0]].sort().join("/");
for await(const {data} of blocks("roads",near)){
  for(const run of vectorRuns(data)){
    for(const p of run.points) points.set(p[0],p);
    for(let i=1;i<run.points.length;i++) edges.add(pair(run.points[i-1],run.points[i]));
  }
}
const found=new Set();
for(let x=-12;x<=-6;x++) for(let z=-44;z<=-38;z++){
  const key=x+"_"+z;
  const bytes=await readFile(root+"/"+version+"/"+key+".bin").catch(e=>{
    if(e.code!=="ENOENT") throw e;
  });
  if(!bytes) continue;
  const tile=await unpackMap(bytes,version,key);
  for(const [,,a,b] of tile.edges){
    assert.deepEqual(points.get(a[0]),a);
    assert.deepEqual(points.get(b[0]),b);
    assert.ok(edges.has(pair(a,b)),pair(a,b));
    found.add(pair(a,b));
  }
}
assert.ok(found.size>100);
console.log(found.size,"matching interchange edge pairs");
