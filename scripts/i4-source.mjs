import {open,readFile,writeFile} from "node:fs/promises";
import {encode} from "@msgpack/msgpack";
import {inflateSync} from "node:zlib";
import {vectorRuns} from "../src/binaryMap.ts";
const dir=process.argv[2]??"../florida/archive";
const lon=-81.4078027,lat=28.291974;
async function scan(layer,include,visit){
 const idx=await readFile(dir+"/"+layer+".idx"),file=await open(dir+"/"+layer+".bin");
 for(let i=0;i<idx.length;i+=20){
  const x=idx.readInt32LE(i),z=idx.readInt32LE(i+4);
  if(!include(x,z))continue;
  const pos=Number(idx.readBigUInt64LE(i+8)),length=idx.readUInt32LE(i+16);
  const bytes=Buffer.alloc(length);
  if((await file.read(bytes,0,length,pos)).bytesRead!==length)throw Error("Short read");
  visit(bytes,x,z);
 }
 await file.close();
}
// Trace both carriageways and keep a shoulder of adjacent cells.
const path=new Set();
await scan("roads",(x,z)=>x>=-214&&x<=25&&z>=-60&&z<=79,(b,x,z)=>{
 for(const run of vectorRuns(inflateSync(b.subarray(16)))){
  const t=new TextDecoder().decode(run.tags);
  if(/(?:^|,)ref=(I%20%4|US%20%192)(,|$)/.test(t)) path.add(x+","+z);
  if(x>=-21 && z<=20 && /(?:^|,)(?:unsigned_)?ref=SR%20%91(,|$)/.test(t)) path.add(x+","+z);
 }
});
for(let x=-208;x<=-190;x++)for(let z=69;z<=73;z++)path.add(x+","+z);
const data={lon,lat};
for(const layer of ["terrain","roads","land","buildings"]){
 const list=data[layer]=[];
 const near=new Set(),r=layer==="roads"?2:1;
 for(const k of path){
  const [a,b]=k.split(",").map(Number);
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)near.add((a+i)+","+(b+j));
 }
 await scan(layer,(x,z)=>layer==="terrain"?x+128>=-1728&&x<=256&&z+128>=-640&&z<=832:near.has(x+","+z),b=>list.push(b));
 console.log(layer,list.length,list.reduce((s,b)=>s+b.length,0));
}
await writeFile("scripts/i4.blocks",encode(data));
