import {extent} from "../src/extent.ts";
import {Obstacles} from "../src/obstacles.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {Walker,semiLayout,Structure, homeship} from "../src/ship.ts";
import {rear,articulate,pin,cargoHeight,cargoFloor} from "../src/trailer.ts";
import {Journey} from "../src/power.ts";
import { capture, decode } from "./support/oldSaves.mjs";
import {Weather} from "../src/weather.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("a turning tractor swings the trailer and straight travel settles it",()=>{
  const pose=(x,z,heading)=>({p:{x,z},heading});
  let angle=articulate(pose(0,0,0),pose(.5,-3,.2),0,1);
  assert.ok(angle>.2);
  const straight=(z)=>pose(0,z,0);
  assert.ok(articulate(straight(0),straight(1),angle,1)>angle);
  for(let i=0;i<200;i++) angle=articulate(straight(0),straight(-1),angle,1);
  assert.ok(Math.abs(angle)<.001);
});

for(const side of [-1,1])test("parked sleeper cab to cargo, save, and return via side "+side,()=>{
  structure.install(semiLayout());
  try{
    const walker=new Walker({deck:0,x:side<0?-3:0,z:-8}, new Vehicle(structure));
    const p=walker.p;
    const walk=(dx,dz,n)=>{for(let i=0;i<n;i++)stepAlone(walker, dx,dz,1/60,true)};
    walk(side,0,80);
    assert.equal(p.deck,-2);
    const x=p.x;
    walk(0,1,Math.round((rear+4-p.z)*60/2.9));
    assert.ok(p.z>rear+3);
    walk(-side,0,Math.round(Math.abs(x)*60/2.9));
    walk(0,-1,200);
    assert.equal(cargoHeight(p,0),cargoFloor);
    const settings={overview:false,fast:false,run:false,seated:false,channel:1,headlights:"Auto",cabLight:false,yaw:0,pitch:-.19};
    const save=decode(JSON.stringify(capture(new Journey(structure, new Clock()),walker,new Weather(),settings)));
    assert.deepEqual(save.player,p);
    walk(0,1,200);
    walk(side,0,Math.round(Math.abs(x)*60/2.9));
    walk(0,-1,Math.round((p.z+2.25)*60/2.9));
    walk(-side,0,85);
    assert.equal(p.deck,0);
  } finally {structure.install({});}
});

test("swinging trailer picks up obstacles outside the tractor path",()=>{
  const o=new Obstacles();
  const semi=extent(semiLayout(),true);
  o.add(4,8,.15);
  assert.equal(o.blocked(semi,0,0,0),false);
  assert.ok(o.blocked(semi,0,0,0,.55));
});

test("rear boarding steps follow the parked trailer",()=>{
  structure.install(semiLayout());
  try{
    const angle=.4,s=Math.sin(angle),c=Math.cos(angle);
    const z=rear+4-pin;
    const walker=new Walker({deck:-2,x:z*s,z:pin+z*c}, new Vehicle(structure));
    walker.trailerAngle=angle;
    for(let i=0;i<180;i++) stepAlone(walker, -s,-c,1/60,true);
    assert.equal(cargoHeight(walker.p,angle),cargoFloor);
  } finally {structure.install({});}
});
