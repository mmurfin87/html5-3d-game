import {packMap} from "./binary-map.mjs";
// Run separately so region.ts has no access to the reference route singleton.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Group} from "three";
import {Obstacles} from "../src/obstacles.ts";
import {placeFixture} from "../src/interchange.ts";
import {Journey} from "../src/power.ts";
import { Structure, homeship, camperVan, semiLayout } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

globalThis.location={search:"?route=orlando&stream=1"};
const files=JSON.parse(readFileSync(0,"utf8"));
const requests=[];
globalThis.fetch=async url=>{
  const name=url.split("/").at(-1);
  requests.push(name);
  if(name.endsWith(".bin")){
    const key=name.slice(0,-4);
    assert.ok(Object.hasOwn(files,key+".json"),"Unexpected request "+url);
    return new Response(packMap("test",key,files[key+".json"]));
  }
  assert.equal(name,"manifest.json");
  return new Response(JSON.stringify(files[name]));
};
const r=await import("../src/route.ts");
const {streamRoads}=await import("../src/streamRoads.ts");
const obstacles=new Obstacles();
const {extent}=await import("../src/extent.ts");
let size=extent(semiLayout(),true);
let windowCount=0;
const load=streamRoads(new Group(),()=>new Group(),undefined,tiles=>{
  windowCount++;
  obstacles.clearSpans();
  for(const tile of tiles.values()) for(const f of tile.fixtures)
    placeFixture(new Group(),obstacles,()=>0,f);
});
assert.deepEqual(requests,["manifest.json"]);
assert.ok(r.roads.every(r=>!r.curve.runs.length));
for(const name of ["offramp","onramp"]){
  const {goal,...entry}=r.rampDrive(name);
  const j=Object.assign(new Journey(structure, new Clock()),entry,{autopilot:true});
  const position=()=>r.roads[j.street].curve.getPointAt(j.distance/r.roads[j.street].curve.getLength());
  await load(position());
  j.lateral=r.laneCenter(j.street,j.distance);
  assert.ok(r.selectDestination(j,true,goal));
  for(let i=0;i<30000 && !j.arrived;i++){
    const start=j.distance;
    j.distance+=.1;
    assert.ok(r.driveStep(j,start,true,{obstacles,extent:size}));
    if(i%100===0) await load(position());
  }
  assert.ok(j.arrived);
}
assert.ok(windowCount>2);
assert.ok(!requests.some(p=>p.startsWith("route_")));
await load(r.mainRoad.getPointAt(0));
assert.equal(r.grades.size,0);
assert.ok(r.roads.filter(r=>r.curve.runs.length).length<r.roads.length/2);
const j=new Journey(structure, new Clock());
for(const name of ["stcloud","downtown","interchange"]){
  const {street,distance}=r.floridaEntry(name);
  const result=await r.requestDestination(j,true,{road:street,at:distance});
  assert.ok(result?.plan.total>1000);
  assert.equal(result.plan.legs.at(-1).road,street);
}
assert.ok(requests.some(p=>p.startsWith("route_")));
assert.ok(!requests.includes("network.json"));

// Force the Turnpike transfer instead of the direct surface-street route.
const trip=Object.assign(new Journey(structure, new Clock()),{autopilot:true});
size=extent(camperVan(),true);
const begin=requests.length;
const {plan}=await r.downtownViaTurnpike(trip);
const fetched=requests.slice(begin).filter(p=>p.startsWith("route_"));
assert.ok(fetched.length>3 && fetched.length<Object.keys(files).filter(p=>p.startsWith("route_")).length);
assert.equal(fetched.length,new Set(fetched).size);
const names=plan.legs.map(l=>r.roads[l.road].name);
const entry=names.indexOf("Florida's Turnpike N");
assert.ok(entry>0);
assert.deepEqual(names.slice(entry+1,entry+7),[...Array(5).fill("Ramp"),"I-4 E"]);
assert.ok(plan.total*1.8>35000 && plan.total*1.8<37000);
for(let i=0;i<25000 && !trip.arrived;i++){
  const previous=trip.distance;
  trip.distance+=1;
  assert.ok(r.driveStep(trip,previous,true,{obstacles,extent:size}),"Drive stopped at step "+i);
  if(i%100===0) await load(plan.curve.getPointAt(Math.min(1,(i+1)/plan.total)));
}
assert.ok(trip.arrived);
assert.equal(trip.distance,r.floridaEntry("downtown").distance);
