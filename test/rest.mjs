import test from "node:test";
import assert from "node:assert/strict";
import { Pack } from "../src/dogs.ts";
import { restScore, keepSleeping } from "../src/rest.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());

const away = {deck:-2,x:0,z:0, name: "p1"};
function advance(pack, seconds, player=away) {
  for (let i=0;i<seconds*60;i++) {
    pack.step(1/60,[player],1);
    stepDoors(pack.doors, player,0,0,1/60);
  }
}

test("travel cost depends on remaining reserves and allows a nearby favorite",()=>{
  const rested={energy:.75,drainPerSecond:.016};
  const tired={...rested,energy:.12};
  const prefersBed=needs=>restScore(needs,.5,7)>restScore(needs,.25,1);
  assert.ok(prefersBed(rested));
  assert.ok(!prefersBed(tired));
});

test("a species with a sleep schedule can stay asleep after recovery",()=>{
  const full={energy:1,drainPerSecond:.01};
  assert.equal(keepSleeping(full,10,3,.95),false);
  assert.equal(keepSleeping({...full,sleepPressure:1},10,3,.95),true);
});

test("Biscuit chooses local rest over a familiar pillow across decks",()=>{
  const pack=new Pack(new CabDoors(structure));
  const biscuit=pack.dogs[1];
  const start=pack.map.cells.get("-3,-8");
  Object.assign(biscuit,start,{anchor:"-3,-8",energy:.12});
  const favorite="1:2,-6";
  biscuit.places[favorite]={comfort:1,safety:1,familiarity:1,lastVisited:0};
  const travel={speed:1.3,seconds:new Map()};
  pack.map.routes(start,false,travel);
  const pillow=pack.map.cells.get(favorite);
  assert.ok(travel.seconds.get(pillow)>20);
  advance(pack,.25);
  const task=pack.tasks[1];
  assert.equal(task.action,"Rest");
  assert.ok(travel.seconds.get(task.goal)<10);
  assert.ok(task.choices.some(c=>c.action==="Rest" && c.target===favorite));
  pack.doors.lockdown();
  const closed={speed:1.3,seconds:new Map()};
  pack.map.routes(start,false,closed);
  assert.equal(closed.seconds.has(pillow),false);
});

test("exhausted dogs sleep through the old timers, recover, and respond to calls",()=>{
  const pack=new Pack(new CabDoors(structure));
  const d=pack.dogs[0], t=pack.tasks[0];
  d.energy=.03;
  advance(pack,1);
  assert.equal(t.action,"Rest");
  assert.ok(t.arrived>0);
  t.age=27;
  advance(pack,9);
  assert.ok(t.arrived>9);
  assert.equal(t.action,"Rest");
  assert.ok(d.energy<.95);
  pack.sound("Call");
  advance(pack,.25,{deck:0,x:-1,z:-6,name:"p1"});
  assert.equal(t.target,"Call");
  assert.equal(t.arrived,0);
  pack.reset();
  pack.dogs[0].energy=.03;
  advance(pack,16);
  assert.ok(pack.dogs[0].energy>.9);
  assert.notEqual(pack.tasks[0].action,"Rest");
});
