import {readFile} from "node:fs/promises";
import {Scene,Vector3} from "three";
import assert from "node:assert/strict";
import { Structure, homeship, camperVan } from "../src/ship.ts";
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
const {tileIndex,RoadWindow,edgeId}=await import("../src/roadTiles.ts");
globalThis.document={createElement:()=>({style:{}}),body:{append(){}}};
let maxRoads=0,transfers=0;
const move=RoadWindow.prototype.move;
RoadWindow.prototype.move=async function(...args){
  const old=this.owners;
  await move.apply(this,args);
  maxRoads=Math.max(maxRoads,this.tiles.size);
  assert.ok(this.tiles.size<=49);
  const ids=new Set();
  for(const [k,group] of this.groups) for(const edge of group){
    const id=edgeId(edge);
    assert.ok(!ids.has(id));
    assert.equal(this.owners.get(id),k);
    if(old.has(id)&&old.get(id)!==k) transfers++;
    ids.add(id);
  }
  for(const tile of this.tiles.values()) for(const edge of tile.edges) assert.ok(ids.has(edgeId(edge)));
};
const land=await loadLandscape("i4west"),obstacles=new Obstacles(),scene=new Scene();
const {extent}=await import("../src/extent.ts");
const size=extent(camperVan(),true);
const j=Object.assign(new Journey(structure, new Clock()),{autopilot:true,requested:false,extension:0,infinitePower:true,stepsRequestedUp:true,stairLift:1});
const drive=beattyDrive(scene,obstacles,land);
await drive.preload(j);
const {goal}=r.rampDrive("transfer");
const state=await r.requestDestination(j,true,goal);
assert.ok(state);
const {plan}=state;
assert.ok(plan.total*1.8>120000 && plan.total*1.8<125000);
assert.ok(plan.legs.some(l=>r.roads[l.road].name==="I 4"));
const elevation=p=>land.height(p.x,p.z)+r.pavementLift(r.alignedRoad(j),j.distance-j.spurOrigin);
let lakeland=false;
console.log(plan.total*1.8,plan.legs.length,[...new Set(plan.legs.map(l=>r.roads[l.road].name))].slice(0,35));
let key="",windows=0,peak=0,patches=0,active=0,pages=0,peakBytes=0;
const pos=()=>new Vector3().setFromMatrixPosition(r.viewAt(j.distance,j.airportRoad,j).invert());
while(!j.arrived){
  const p=pos(),next=tileIndex(p.x)+"_"+tileIndex(p.z);
  if(next!==key){
    const y=elevation(p);
    await drive.preload(j);
    assert.equal(elevation(p),y,"Deck or ground moved "+next);
    if(Math.hypot(p.x*1.8+53500,p.z*1.8-24500)<6000) lakeland=true;
    assert.ok(pos().distanceTo(p)<.001,"Road shifted "+next);
    assert.ok(land.tiles.patches.size<=169);
    patches=Math.max(patches,land.tiles.patches.size);
    pages=Math.max(pages,land.stream.pages.size);
    active=Math.max(active,land.stream.active.size);
    key=next;
    if(++windows%10===1 || state.progress>plan.total-1500){
      globalThis.gc?.();
      let bytes=0;
      scene.traverse(o=>{if(o.geometry){
        for(const a of Object.values(o.geometry.attributes)) bytes+=a.array.byteLength;
        bytes+=o.geometry.index?.array.byteLength??0;
      }});
      peakBytes=Math.max(peakBytes,bytes);
      const heap=process.memoryUsage().heapUsed;
      peak=Math.max(peak,heap);
      console.log(windows,key,Math.round(state.progress*.0018),Math.round(heap/1e6),Math.round(bytes/1e6));
    }
  }
  const previous=j.distance;
  stepJourney(j, .2,r.routeSpeed(j,true));
  assert.ok(r.driveStep(j,previous,true,{obstacles,extent:size}),JSON.stringify([key,state.progress,j.street,j.distance,j.blocked,j.clearance,r.roads[j.street].key,p]));
}
assert.ok(lakeland && transfers>0 && windows>250);
assert.equal(j.charge,100);
assert.equal(r.alignedRoad(j),goal.road);
assert.ok(pages<=36 && active<=64);
assert.ok(peakBytes<300_000_000);
if(globalThis.gc) assert.ok(peak<256_000_000);
console.log("arrived",{windows,peak,peakBytes,patches,pages,active,maxRoads,transfers});
