import {readFile} from "node:fs/promises";
import {Scene,Vector3} from "three";
import assert from "node:assert/strict";
import { Structure, homeship } from "../src/ship.ts";
import { stepJourney } from "../test/support/journey.mjs";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());
globalThis.location={search:"?route=i4west"};
globalThis.fetch=async url=>{
  assert.ok(url.startsWith("./maps/i4west/"),url);
  return new Response(await readFile((process.argv[2]??"public")+"/"+url));
};
const r=await import("../src/route.ts");
const {Journey}=await import("../src/power.ts");
const {Obstacles}=await import("../src/obstacles.ts");
const {beattyDrive}=await import("../src/beattyDrive.ts");
const {loadLandscape}=await import("../src/relief.ts");
globalThis.document={createElement:()=>({style:{}}),body:{append(){}}};
const land=await loadLandscape("i4west"),obstacles=new Obstacles(),scene=new Scene();
const {atlas}=await import("../src/region.ts");
const {levelCount,factoryBody,Structure}=await import("../src/ship.ts");
const {elevation}=await import("../src/model.ts");
const {plan}=new Structure(homeship());
assert.ok(factoryBody(plan));
obstacles.configure(false,4.47+elevation(levelCount(plan)),true);
const {street,distance,goal}=atlas.starts.northbound;
const j=Object.assign(new Journey(structure, new Clock()),{street,distance,autopilot:true,requested:false,extension:0,stepsRequestedUp:true,stairLift:1,speed:5});
const drive=beattyDrive(scene,obstacles,land);
await drive.preload(j);
const state=await r.requestDestination(j,true,goal);
assert.ok(state);
assert.equal(r.roads[street].name,"Florida's Turnpike");
assert.ok(state.plan.legs.every(l=>r.roads[l.road].name===r.roads[street].name));
console.log(r.roads[street].name,state.plan.total*1.8,[...new Set(state.plan.legs.map(l=>r.roads[l.road].name))]);
const pos=()=>new Vector3().setFromMatrixPosition(r.viewAt(j.distance,j.airportRoad,j).invert());
const start=pos();
for(let i=0;i<500;i++){
  const previous=j.distance;
  stepJourney(j, .2,r.routeSpeed(j,true));
  assert.ok(r.driveStep(j,previous,true,obstacles),JSON.stringify([i,j.blocked,j.clearance]));
  if(i%100===0)await drive.preload(j);
}
console.log(start,pos());
assert.ok(pos().z < start.z-400);
