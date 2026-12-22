import { test } from "node:test";
import assert from "node:assert/strict";
import { exposed, windStep } from "../src/exposure.ts";
import { Walker, switchback, Structure, homeship } from "../src/ship.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";

const structure = new Structure(homeship());

const gale = {east:0, forward:100};
const dt = 1/60;

test("threshold and directional response respect world forward (-Z)",()=>{
  for (const forward of [0,30,45])
    assert.deepEqual(windStep(.02,.04,dt,{east:0,forward}),{dx:.02,dz:.04});
  assert.ok(windStep(0,0,dt,{east:0,forward:46}).dz > -.0001);
  const into=windStep(0,2.9*dt,dt,gale);
  assert.ok(into.dz>0 && into.dz<.1*2.9*dt);
  assert.ok(windStep(0,-2.9*dt,dt,gale).dz < -2.9*dt);
  assert.equal(windStep(.04,0,dt,gale).dx,.04);
  assert.deepEqual(windStep(0,0,dt,gale),windStep(0,0,dt,{east:0,forward:340}));
});

test("exposure follows the hull including the open underbody aisle",()=>{
  for (const [deck,x,z] of [[-1,0,-8],[0,-3,-8],[0,0,0],[1,0,0],[2,0,0]]) {
    const w=new Walker({deck,x,z}, new Vehicle(structure));
    assert.equal(w.exposed,false);
    stepAlone(w, 0,0,dt,true,false,gale);
    assert.deepEqual(w.p,{deck,x,z});
  }
  for(const [deck,x,z] of [[0,2,-8],[-2,0,-14],[-1,0,0],[-1,0,3],[-1,2,7],[-1,7,0],[0,-5,0],[2,0,8],[3,0,0]])
    assert.equal(exposed({deck,x,z}),true);
});

test("wind moves idle walkers on both gangways without spending stamina or bypassing rails",()=>{
  for (const side of [-1,1]) {
    const w=new Walker({deck:0,x:side*5,z:1}, new Vehicle(structure));
    stepAlone(w, 0,0,dt,true,true,gale);
    assert.ok(w.p.z<1);
    assert.equal(w.stamina,1);
    const before=w.p.z;
    stepAlone(w, side,0,dt,true,false,gale);
    assert.ok(before-w.p.z>2.9*dt);
    for(let i=0;i<120;i++) stepAlone(w, 0,0,dt,true,false,{east:side*150,forward:0});
    assert.ok(Math.abs(w.p.x)<=5.3);
    assert.equal(w.route,undefined);
  }
});

test("interior stair shafts stay calm and exposed flights allow a stationary grip",()=>{
  const inside=new Walker({deck:0,x:-4,z:4}, new Vehicle(structure));
  for(let i=0;i<20;i++) stepAlone(inside, 0,-1,dt,true,false,gale);
  assert.ok(inside.route && !inside.exposed);
  assert.equal(inside.p.x,-4);
  const outside=new Walker({...switchback[0]}, new Vehicle(structure));
  for(let i=0;i<12;i++) stepAlone(outside, 0,1,dt);
  assert.ok(outside.route && outside.exposed);
  const z=outside.p.z;
  stepAlone(outside, 0,0,dt,true,false,gale);
  assert.equal(outside.p.z,z);
  stepAlone(outside, 0,1,dt,true,false,gale);
  assert.ok(outside.p.z>z && outside.p.z-z<.01);
});
