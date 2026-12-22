import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
import { survivorPower } from "../src/instruments.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("cab endurance uses total load less solar in game hours",()=>{
  const j=new Journey(structure, new Clock());
  j.charge=10;
  j.extension=1;
  j.requested=true;
  j.setSun({hours:12,irradiance:12.5});
  assert.deepEqual(survivorPower(j),{load:"2.04 kW",generation:"1.00 kW",remaining:"48.1 h"});
  j.toggleBreaker("radar");
  assert.equal(survivorPower(j).remaining,"CHARGING");
  j.charge=100;
  assert.equal(survivorPower(j).remaining,"STEADY");
  j.toggleBreaker("solar");
  j.toggleBreaker("radar");
  j.charge=.2;
  assert.equal(survivorPower(j).remaining,"29 min");
  j.charge=0;
  assert.equal(survivorPower(j).remaining,"EMPTY");
  j.toggleBreaker("main");
  assert.equal(survivorPower(j).remaining,"BUS OFF");
});
