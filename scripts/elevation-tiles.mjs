import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {buildings,layers,streets,us95} from "../src/orlando.ts";
import {overviewBlock,block,decodeOverview,floridaGrid,cells,spacing,patchIndices} from "../src/elevationTiles.ts";

const {columns,rows,eastOrigin,southOrigin}=floridaGrid;
export function overview(heights,local=false){
  const mask=Buffer.alloc(Math.ceil(heights.length/8));
  const mark=k=>mask[k>>3]|=1<<(k%8);
  for(let j=0;j<rows;j++) for(let i=0;i<columns;i++)
    if(i%cells===0 || j%cells===0 || (i%4===0 && j%4===0)) mark(j*columns+i);
  // Preserve the footprints of resident objects whose heights are baked once.
  const [,lon,lat]=us95.points[0],east=111195*Math.cos(lat*Math.PI/180);
  function pin(points,pad){
    const xs=points.map(([x])=>eastOrigin+(x-lon)*east/spacing);
    const zs=points.map(([,z])=>southOrigin+(lat-z)*111195/spacing);
    for(let j=Math.max(0,Math.floor(Math.min(...zs)-pad));j<=Math.min(rows-1,Math.ceil(Math.max(...zs)+pad));j++)
      for(let i=Math.max(0,Math.floor(Math.min(...xs)-pad));i<=Math.min(columns-1,Math.ceil(Math.max(...xs)+pad));i++)
        mark(j*columns+i);
  }
  if(!local){
    for(const {ring} of buildings) pin(ring,.1);
    for(const {points,kind} of layers) pin(points,kind==="waterway"?1:.1);
    function corridor(points,start,end){
      for(let i=start;i<end;i++) pin([points[i].slice(1),points[i+1].slice(1)],1);
    }
    corridor(us95.points,0,us95.points.length-1);
    for(const {points,tags} of streets) if(tags.sections){
      for(const [a,b,lanes,layer] of JSON.parse(tags.sections)){
        if(layer) corridor(points,a,b);
      }
      if(tags.destination) corridor(points,0,Math.min(2,points.length-1));
    }
  }
  const values=heights.filter((_,k)=>mask[k>>3]&(1<<(k%8)));
  return Buffer.concat([mask,Buffer.from(values.buffer)]);
}

export async function publishElevation(dir,local){
  const heights=local??new Uint16Array(Uint8Array.from(await readFile("src/orlando-dem.bin")).buffer);
  if(heights.length!==columns*rows) throw Error("Invalid Orlando DEM");
  const base=overview(heights,!!local);
  const version=createHash("sha256").update("blocks-v1").update(heights).update(base).digest("hex").slice(0,16);
  const path=dir+"/terrain/"+version;
  await mkdir(path,{recursive:true});
  const datum=heights[southOrigin*columns+eastOrigin];
  const at=decodeOverview(base);
  for(let x=0;x*block<columns-1;x++) for(let z=0;z*block<rows-1;z++){
    await writeFile(path+"/base_"+x+"_"+z+".bin",overviewBlock(at,x,z));
  }
  for(let x=0;x*cells<columns-1;x++) for(let z=0;z*cells<rows-1;z++){
    const key=x+"_"+z;
    await writeFile(path+"/"+key+".bin",Uint16Array.from(patchIndices(key),i=>heights[i]));
  }
  await writeFile(dir+"/terrain/manifest.json",JSON.stringify({version,datum,block,cells,spacing,...floridaGrid}));
}
