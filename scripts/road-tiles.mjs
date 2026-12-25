import {packMap} from "./binary-map.mjs";
import {regions} from "../scripts/regions.mjs";
import {packets} from "./edge-packets.mjs";
import {sceneryTiles} from "./scenery-tiles.mjs";
import {publishElevation} from "./elevation-tiles.mjs";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {us95,airportRoad,streets,buildings,layers} from "../src/orlando.ts";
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
  globalThis.location={search:"?route=orlando"};
  const tiles=roadTiles(),scenery=await sceneryTiles();
  for(const key of scenery.keys()) if(!tiles.has(key)) tiles.set(key,[]);
  const {payload,pages,chart,starts,junction}=await packets(tiles);
  const version=createHash("sha256").update("binary-v1").update(JSON.stringify([size,us95,airportRoad,streets,[...scenery]])).digest("hex").slice(0,16);
  const dir="public/maps/orlando";
  await publishElevation(dir);
  await mkdir(dir+"/"+version,{recursive:true});
  // Keep routing separate from the detail sheets on the paper map.
  const sheets=[[-81.4065,28.296],[-81.2836,28.248],[-81.376,28.542]];
  for(const [i,[x,y]] of sheets.entries()){
    const chart=points=>points.some(([lon,lat])=>Math.abs(x-lon)<.012 && Math.abs(y-lat)<.021);
    const outlines=buildings.filter(b=>chart(b.ring)).map(({tags,ring})=>({ring,
      tags:{building:tags.building,tourism:tags.tourism,amenity:tags.amenity}}));
    const ground=layers.filter(l=>l.kind==="waterway"||chart(l.points));
    await writeFile(dir+"/chart-"+(i+1)+".json",JSON.stringify({outlines,ground}));
  }
  await publish(dir,version,{payload,pages,chart,starts,junction},scenery,us95.points[0],layers.filter(l=>l.kind==="waterway"));
  const {buildDistrict}=await import("./district.mjs");
  const district=await buildDistrict("scripts/tampa.blocks",["26764476@0","47156128@0"]);
  const id=createHash("sha256").update("tampa-v1").update(await readFile("scripts/tampa.blocks")).digest("hex").slice(0,16);
  const path="public/maps/tampa";
  await publishElevation(path,district.heights);
  await publish(path,id,await packets(district.tiles,district),district.scenery,district.origin,[]);
}

export async function publish(dir,version,{payload,pages,chart,starts,junction,posts=[]},scenery,origin,layers){
  await mkdir(dir+"/"+version,{recursive:true});
  const {files:regionsByKey,index}=regions(pages);
  const publish=(key,data)=>writeFile(dir+"/"+version+"/"+key+".bin",packMap(version,key,data));
  await publish("regions",index);
  for(const [key,edges] of regionsByKey) await publish("route_"+key,edges);
  for(const [key,packet] of payload)
    await publish(key,{version,...packet,scenery:scenery.get(key)??[]});
  await writeFile(dir+"/manifest.json",JSON.stringify({version,size,keys:[...payload.keys()],origin,chart,starts,junction,posts,layers}));
  console.log(payload.size,dir,version);
}
