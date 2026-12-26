import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
globalThis.location={search:"?route=i4west"};
const {buildDistrict}=await import("./district.mjs");
const {packets}=await import("./edge-packets.mjs");
const {publishElevation}=await import("./elevation-tiles.mjs");
const {publish}=await import("./road-tiles.mjs");
const source="scripts/i4.blocks",root="public/maps/i4west";
// Buildings drawn by hand, floor by floor.
const hospital=await import("./buildings/hospital.mjs");
const district=await buildDistrict(source,["39198909@0","47156128@0"],{[hospital.id]:hospital});
// Use original northbound carriageway IDs so the previous I-4 save keys
// and the Kissimmee to Tampa regression trip remain available.
function northbound(key){
  const road=district.roads.find(r=>r.key===key);
  if(!road || (road.way.tags.unsigned_ref??road.way.tags.ref)!=="SR 91" || road.way.tags.oneway!=="yes" ||
     road.curve.getTangentAt(.5).z>=0) throw Error("Missing northbound Turnpike way "+key);
  return road;
}
const start=northbound("1093372442@0"),end=northbound("45380885@0");
district.starts.northbound={street:start.index,distance:60/1.8,
  goal:{road:end.index,at:end.curve.getLength()/2}};
// `&at=hospital` parks on West Oak Street, across from the hospital's front door.
{
  const [,lon,lat]=district.origin, door=[(-81.4092419-lon)*111195*Math.cos(lat*Math.PI/180)/1.8,(lat-28.3001)*111195/1.8];
  let best;
  for(const road of district.roads) if(road.way.tags.name==="West Oak Street") for(let k=0;k<=40;k++){
    const p=road.curve.getPointAt(k/40), gap=Math.hypot(p.x-door[0],p.z-door[1]);
    if(!best || gap<best.gap) best={gap,street:road.index,distance:road.curve.getLength()*k/40};
  }
  if(!best || best.gap>60) throw Error("West Oak Street does not pass the hospital");
  district.starts.hospital={street:best.street,distance:best.distance};
}
console.log(district.roads.length,"corridor runs");
const id=createHash("sha256").update("i4-v1").update(await readFile(source)).update(await readFile("scripts/buildings/hospital.mjs")).update(await readFile("scripts/blueprint.mjs")).update(await readFile("scripts/furnish.mjs")).update(await readFile("src/worldScale.ts")).digest("hex").slice(0,16);
await publishElevation(root,district.heights);
await publish(root,id,await packets(district.tiles,district),district.scenery,district.origin,[]);
