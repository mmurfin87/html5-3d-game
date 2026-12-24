import { test } from "node:test";
import assert from "node:assert/strict";
import { bareChassis, levelCount, tile, open, stairsFor, Walker, Structure, homeship } from "../src/ship.ts";
import { validateLayout, cycleStair, editable } from "../src/layout.ts";
import { capture, decode } from "./support/oldSaves.mjs";
import { Journey } from "../src/power.ts";
import { Weather } from "../src/weather.ts";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("the base keeps the cab and engineering without factory floors or flights", () => {
  const plan = bareChassis();
  validateLayout(plan);
  assert.equal(levelCount(plan),0);
  assert.equal(levelCount({}),3);
  assert.equal(tile(0,0,-8,plan),"cab");
  assert.equal(tile(-1,1,-8,plan),"floor");
  assert.equal(stairsFor(plan).length,0);
  for (const d of [0,1,2]) {
    assert.equal(tile(d,0,0,plan),"void");
    assert.equal(editable(d,0,0,plan),false);
  }
  for (const key of ["0,0,-8","-1,1,-8","0,0,-7","1,0,0"])
    assert.throws(()=>validateLayout({...plan,levels:"1",[key]:"floor"}),/protected/);
  assert.throws(()=>validateLayout({...plan,levels:"4"}),/level count/);
});

test("scratch decks connect through the cab and survive a journey save", () => {
  const plan = {...bareChassis(), levels:"2", "0,1,-6":"room"};
  for (const d of [0,1]) for (const z of (d ? [-5,-4] : [-6,-5])) plan[[d,0,z]] = "floor";
  assert.throws(()=>validateLayout(plan),/unreachable/);
  const built = cycleStair(plan,1,0,-5,"S").plan;
  validateLayout(built);
  assert.ok(open(0,1,-6,built));
  assert.equal(tile(1,0,-5,built),"stairs");
  const walker = new Walker({deck:0,x:0,z:-7}, new Vehicle(structure));
  const settings = {overview:false,fast:false,run:false,seated:false,channel:1,
    headlights:"Auto",cabLight:false,yaw:0,pitch:-0.19};
  try {
    structure.install(built);
    const saved = JSON.stringify(capture(new Journey(structure, new Clock()),walker,new Weather(),settings));
    structure.install({});
    assert.deepEqual(decode(saved).layout,built);
  } finally {
    structure.install({});
  }
});

test("the first row is editable on both sides of the permanent cab doorway", () => {
  for (const plan of [{}, {...bareChassis(), levels:"1"}]) {
    for (let x = -4; x <= 4; x++) {
      assert.equal(editable(0,x,-7,plan), x !== 0);
      if (x !== 0 && (plan.levels || x > 0)) plan[[0,x,-7]] = "floor";
    }
    validateLayout(plan);
    assert.equal(tile(0,-3,-7,plan),plan.levels ? "floor" : "stairs");
    assert.equal(tile(0,0,-7,plan),"door");
    assert.throws(() => validateLayout({...plan,"0,0,-7":"wall"}), /protected/);
  }
});
