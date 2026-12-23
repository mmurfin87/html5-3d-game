import {readFile} from "node:fs/promises";
import {Group} from "three";
import assert from "node:assert/strict";
import {Journey} from "../src/power.ts";
import {Obstacles} from "../src/obstacles.ts";
import {placeFixture} from "../src/interchange.ts";
import {loadLandscape} from "../src/relief.ts";
import { Structure, homeship, camperVan } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());
globalThis.location={search:"?route=tampa"};
const urls=new Set();
globalThis.fetch=async url=>{
  assert.ok(url.startsWith("./maps/tampa/"),url);
  urls.add(url);
  return new Response(await readFile("public/"+url));
};
const r=await import("../src/route.ts");
const {streamRoads}=await import("../src/streamRoads.ts");
const {sceneryRenderer}=await import("../src/beattyDrive.ts");
const land=await loadLandscape("tampa"),obstacles=new Obstacles();
const {extent}=await import("../src/extent.ts");
const size=extent(camperVan(),true);
const scenery=sceneryRenderer(new Group(),obstacles,land.height,()=>{});
let windows=0;
const load=streamRoads(new Group(),()=>new Group(),land,tiles=>{
  windows++;
  obstacles.clearSpans();
  for(const tile of tiles.values()) for(const f of tile.fixtures)
    if(f.type==="span") placeFixture(new Group(),obstacles,land.height,f);
  scenery(tiles);
});
const j=Object.assign(new Journey(structure, new Clock()),{autopilot:true});
await load(r.mainRoad.getPointAt(0));
const {goal}=r.rampDrive("transfer");
const state=await r.requestDestination(j,true,goal);
assert.ok(state);
assert.ok(state.plan.total*1.8>8000 && state.plan.total*1.8<8200);
assert.equal(r.roads[0].name,"I 4");
assert.equal(r.roads[goal.road].name,"I 275");
assert.ok(state.plan.legs.some(l=>r.roads[l.road].kind==="motorway_link"));
assert.ok([...urls].some(url=>url.endsWith("/regions.bin")));
assert.ok([...urls].some(url=>url.includes("/terrain/") && url.endsWith(".bin")));
let highest=0;
for(let i=0;i<60000 && !j.arrived;i++){
  const previous=j.distance;
  j.distance+=.2;
  assert.ok(r.driveStep(j,previous,true,{obstacles,extent:size}),"Tampa drive stopped at step "+i+" on road "+r.alignedRoad(j));
  highest=Math.max(highest,r.pavementLift(r.alignedRoad(j),j.distance));
  if(i%500===0) await load(state.plan.curve.getPointAt(state.progress/state.plan.total));
}
assert.ok(j.arrived && windows>10);
assert.equal(r.alignedRoad(j),goal.road);
assert.ok(highest>3 && obstacles.size>0);
console.log("Tampa van arrived",Math.round(state.plan.total*1.8),"m,",windows,"windows,",urls.size,"files");
