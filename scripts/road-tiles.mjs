import {publishElevation} from "./elevation-tiles.mjs";
import {mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {us95,airportRoad,streets} from "../src/orlando.ts";
import {intersected,size} from "../src/roadTiles.ts";

export function roadTiles(width=size){
  const [,lon,lat]=us95.points[0],east=111195*Math.cos(lat*Math.PI/180);
  const tiles=new Map();
  for(const [road,{points}] of [us95,airportRoad,...streets].entries()){
    for(let i=0;i+1<points.length;i++){
      const a=points[i],b=points[i+1];
      for(const key of intersected((a[1]-lon)*east,(lat-a[2])*111195,(b[1]-lon)*east,(lat-b[2])*111195,width)){
        if(!tiles.has(key)) tiles.set(key,[]);
        tiles.get(key).push([road,i,a,b]);
      }
    }
  }
  return tiles;
}

if(import.meta.main){
  const tiles=roadTiles();
  const version=createHash("sha256").update(JSON.stringify([size,us95,airportRoad,streets])).digest("hex").slice(0,16);
  const dir="public/maps/orlando";
  await publishElevation(dir);
  await mkdir(dir+"/"+version,{recursive:true});
  for(const [key,edges] of tiles)
    await writeFile(dir+"/"+version+"/"+key+".json",JSON.stringify({version,edges}));
  await writeFile(dir+"/manifest.json",JSON.stringify({version,size,keys:[...tiles.keys()]}));
  console.log(tiles.size,"Orlando road tiles",version);
}
