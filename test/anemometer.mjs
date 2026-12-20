import test from "node:test";
import assert from "node:assert/strict";
import {Anemometer} from "../src/anemometer.ts";

function run(east, forward, truck=0, gust=1, meter=new Anemometer()) {
  for(let i=0;i<240;i++) meter.step(1/60,{east,forward},gust,truck);
  return meter;
}

test("truck motion cancels a matching tailwind and adds to a headwind",()=>{
  assert.equal(run(0,0).angle,0);
  assert.equal(run(0,12.96,2).rate,0);
  assert.ok(run(0,-12.96,2).rate > run(0,0,2).rate);
  assert.equal(run(0,0,-2).rate,run(0,0,2).rate);
  assert.ok(Math.cos(run(0,0,-2).vane)<-0.99);
});

test("gusts scale the crosswind before combining it with truck speed",()=>{
  const meter=run(4.86,0,2,2);
  assert.ok(Math.abs(meter.rate-run(16.2,0).rate)<1e-8);
  assert.ok(Math.abs(Math.sin(meter.vane)-0.6)<1e-6);
  const previous=meter.rate;
  meter.step(1/60,{east:0,forward:0},1,0);
  assert.ok(meter.rate>0 && meter.rate<previous);
  assert.ok(run(0,0,0,1,meter).rate<0.001);
});
