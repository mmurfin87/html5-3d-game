import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
globalThis.location={search:"?route=i4west"};
const {buildDistrict}=await import("./district.mjs");
const {packets}=await import("./edge-packets.mjs");
const {publishElevation}=await import("./elevation-tiles.mjs");
const {publish}=await import("./road-tiles.mjs");
const source="scripts/i4.blocks",root="public/maps/i4west";
// Buildings the source leaves out, drawn by hand.
const additions=await readFile("scripts/i4.additions.json");
const district=await buildDistrict(source,["39198909@0","47156128@0"],JSON.parse(additions));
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
console.log(district.roads.length,"corridor runs");
const id=createHash("sha256").update("i4-v1").update(await readFile(source)).update(additions).digest("hex").slice(0,16);
await publishElevation(root,district.heights);
await publish(root,id,await packets(district.tiles,district),district.scenery,district.origin,[]);
