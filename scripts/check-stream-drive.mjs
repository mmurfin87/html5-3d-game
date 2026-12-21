// Run separately so region.ts has no access to the reference route singleton.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Group} from "three";
import {Obstacles} from "../src/obstacles.ts";
import {placeFixture} from "../src/interchange.ts";
import {Journey} from "../src/power.ts";

globalThis.location={search:"?route=orlando&stream=1"};
const files=JSON.parse(readFileSync(0,"utf8"));
const requests=[];
globalThis.fetch=async url=>{
  const name=url.split("/").at(-1);
  requests.push(name);
  assert.ok(Object.hasOwn(files,name),"Unexpected request "+url);
  return new Response(JSON.stringify(files[name]));
};
const r=await import("../src/route.ts");
const {streamRoads}=await import("../src/streamRoads.ts");
const obstacles=new Obstacles();
obstacles.configure(true,0,true,true);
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
  const j=Object.assign(new Journey(),entry,{autopilot:true});
  const position=()=>r.roads[j.street].curve.getPointAt(j.distance/r.roads[j.street].curve.getLength());
  await load(position());
  j.lateral=r.laneCenter(j.street,j.distance);
  assert.ok(r.selectDestination(j,true,goal));
  for(let i=0;i<30000 && !j.arrived;i++){
    const start=j.distance;
    j.distance+=.1;
    assert.ok(r.driveStep(j,start,true,obstacles));
    if(i%100===0) await load(position());
  }
  assert.ok(j.arrived);
}
assert.ok(windowCount>2);
assert.ok(!requests.some(p=>p.startsWith("route_")));
await load(r.mainRoad.getPointAt(0));
assert.equal(r.grades.size,0);
assert.ok(r.roads.filter(r=>r.curve.runs.length).length<r.roads.length/2);
const j=new Journey();
for(const name of ["stcloud","downtown","interchange"]){
  const {street,distance}=r.floridaEntry(name);
  const result=await r.requestDestination(j,true,{road:street,at:distance});
  assert.ok(result?.plan.total>1000);
  assert.equal(result.plan.legs.at(-1).road,street);
}
assert.ok(requests.some(p=>p.startsWith("route_")));
assert.ok(!requests.includes("network.json"));
