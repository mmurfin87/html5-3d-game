import {test} from "node:test";
import {definitions} from "../src/definitions.ts";
import assert from "node:assert/strict";
import {camperVan, isVan, levelCount, Structure, tile, fitsFloor, Walker, homeship} from "../src/ship.ts";
import {editable, validateLayout} from "../src/layout.ts";
import { capture, decode } from "./support/oldSaves.mjs";
import {Journey} from "../src/power.ts";
import {Weather} from "../src/weather.ts";
import {floor} from "../src/dogRoutes.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("the camper has one editable living space, a permanent cab and no truck decks",()=>{
  const plan = camperVan();
  validateLayout(plan);
  assert.equal(levelCount(plan),1);
  assert.equal(tile(0,0,-8,plan),"cab");
  assert.equal(tile(0,-3,-3,plan),"bedS");
  assert.equal(tile(0,-2,-2,plan),"foot");
  assert.equal(editable(0,-3,-3,plan),true);
  for(const [deck,x,z] of [[0,1,-6],[0,-4,-6],[0,0,-1],[1,0,-6],[-1,0,-8],[0,-5,-8]]){
    assert.equal(editable(deck,x,z,plan),false);
    assert.equal(tile(deck,x,z,plan),"void");
    assert.throws(()=>validateLayout({...plan,[[deck,x,z].join()]:"floor"}));
  }
  assert.throws(()=>validateLayout({...plan,levels:"2"}));
  assert.throws(()=>validateLayout({...plan,"0,-1,-5":"void"}));
  assert.equal(isVan({}),false);
});

test("camper interior and cab navigation survive a journey save",()=>{
  const plan={...camperVan(),"0,-3,-7":"plant"};
  const walker=new Walker({deck:0,x:0,z:-7}, new Vehicle(structure));
  try {
    structure.install(plan);
    assert.ok(fitsFloor(walker.p, structure.plan));
    const routes=floor(walker.doors);
    assert.ok(routes.nodes.some(p=>p.z===-8));
    assert.ok(routes.nodes.some(p=>p.z===-2));
    const settings={overview:false,fast:false,run:false,seated:false,channel:1,
      headlights:"Auto",cabLight:false,yaw:0,pitch:-0.19};
    const saved=JSON.stringify(capture(new Journey(structure, new Clock()),walker,new Weather(),settings));
    structure.install({});
    assert.deepEqual(decode(saved).layout,plan);
  } finally {structure.install({});}
});

function walk(walker,dx,dz,frames,parked=true) {
  for(let i=0;i<frames;i++){
    const step=stepAlone(walker, dx,dz,1/60,parked);
    assert.ok(Math.hypot(step.x,step.z)<.06,"crossing the sill must not teleport the stride");
    assert.ok(fitsFloor(walker.p, structure.plan));
    assert.equal(walker.route,undefined);
  }
}

for(const side of [-1,1]) test("camper cab door "+side+" supports exit, outdoor saves and re-entry",()=>{
  structure.install(camperVan());
  try {
    const walker=new Walker({deck:0,x:side<0?-3:0,z:-8}, new Vehicle(structure));
    walk(walker,side,0,40,false);
    assert.equal(walker.p.deck,0);
    walk(walker,side,0,23);
    assert.equal(walker.p.deck,-2);
    assert.ok(walker.exposed);
    walk(walker,0,0,60);
    const settings={overview:false,fast:false,run:false,seated:false,channel:1,
      headlights:"Auto",cabLight:false,yaw:0,pitch:-0.19};
    const save=decode(JSON.stringify(capture(new Journey(structure, new Clock()),walker,new Weather(),settings)));
    const back=new Walker(save.player, new Vehicle(structure));
    walk(back,-side,0,38);
    assert.equal(back.p.deck,0);
    assert.ok(!back.exposed);
  } finally {structure.install({});}
});

test("a camper door in manual mode blocks travel from either side until opened",()=>{
  structure.install(camperVan());
  try {
    const w=new Walker({deck:0,x:0,z:-8}, new Vehicle(structure));
    const door=w.doors.nearest(w.doorPosition);
    door.setMode("Manual");
    walk(w,1,0,45);
    assert.equal(w.p.deck,0);
    door.press();
    walk(w,1,0,26);
    assert.equal(w.p.deck,-2);
    door.press();
    walk(w,0,0,45);
    walk(w,-1,0,30);
    assert.equal(w.p.deck,-2);
    assert.equal(w.doors.nearest(w.doorPosition),door);
    door.press();
    walk(w,-1,0,25);
    assert.equal(w.p.deck,0);
  } finally {structure.install({});}
});

test("walk across the cab past the seat, around the nose and back through the opposite door",()=>{
  structure.install(camperVan());
  try {
    const w=new Walker({deck:0,x:0,z:-7}, new Vehicle(structure));
    walk(w,0,-1,21);
    walk(w,-1,0,122);
    assert.equal(w.p.deck,-2);
    walk(w,0,-1,75);
    walk(w,1,0,160);
    walk(w,0,1,80);
    walk(w,-1,0,48);
    assert.equal(w.p.deck,0);
  } finally {structure.install({});}
});

test("the auto switch and lockdown carry over between the van and the truck",()=>{
  const {doors} = new Walker({deck:0,x:0,z:-8}, new Vehicle(structure));
  try {
    structure.install(camperVan());
    assert.deepEqual(doors.leaves.map(d=>d.name),["Port","Patio","Cockpit"]);
    doors.leaves.forEach(d=>d.press());
    doors.lockdown();
    assert.ok(!doors.auto && doors.leaves.every(d=>d.mode==="Manual" && !d.manualOpen && !d.hold));
    structure.install({});
    assert.equal(doors.leaves.length,definitions.homeship.doors.length);
    doors.setAuto(true);
    assert.ok(doors.leaves.every(d=>d.mode==="Auto"));
  } finally {structure.install({});}
});
