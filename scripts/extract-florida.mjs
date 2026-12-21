// Extract original archive blocks for a repeatable district build.
import {open,readFile,writeFile} from "node:fs/promises";
import {encode} from "@msgpack/msgpack";
const [dir="../florida/archive",output="scripts/tampa.blocks",lon="-82.451",lat="27.967"]=process.argv.slice(2);
const east=111195*Math.cos(28.291974*Math.PI/180);
const x=(+lon+81.4078027)*east,z=(28.291974-lat)*111195;
const district={lon:+lon,lat:+lat};
for(const layer of ["roads","buildings","land","terrain"]){
  const idx=await readFile(dir+"/"+layer+".idx"),file=await open(dir+"/"+layer+".bin");
  const blocks=district[layer]=[];
  for(let i=0;i<idx.length;i+=20){
    const a=idx.readInt32LE(i),b=idx.readInt32LE(i+4);
    if(layer==="terrain"){
      if(a+128<x/75-320 || a>x/75+385 || b+128<z/75-608 || b>z/75+257) continue;
    }else if(Math.abs(a-Math.floor(x/512))>8 || Math.abs(b-Math.floor(z/512))>5) continue;
    const offset=Number(idx.readBigUInt64LE(i+8)),size=idx.readUInt32LE(i+16);
    const buf=Buffer.alloc(size);
    if((await file.read(buf,0,size,offset)).bytesRead!==size || buf.readInt32LE()!==a ||
       buf.readInt32LE(4)!==b || buf.readUInt32LE(12)!==size-16) throw Error("Invalid "+layer+" index");
    blocks.push(buf);
  }
  await file.close();
  console.log(layer,blocks.length,blocks.reduce((n,b)=>n+b.length,0));
}
await writeFile(output,encode(district));
