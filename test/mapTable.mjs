import test from "node:test";
import assert from "node:assert/strict";
import {marker} from "../src/mapTable.ts";
import {mainRoad,length} from "../src/route.ts";

test("Beatty marker follows highway bends and faces forward while backing up",()=>{
  for(const t of [0,.05,.32,.62,.98]) {
    const p=marker(t*length,true);
    const tangent=mainRoad.getTangentAt(t);
    assert.ok(Math.abs(Math.sin(p.heading)-tangent.x)<1e-7);
    assert.ok(Math.abs(Math.cos(p.heading)+tangent.z)<1e-7);
    assert.ok(p.x>=39 && p.x<=473 && p.y>40 && p.y<250);
    const previous=marker((t-1)*length,true);
    assert.ok(Math.hypot(p.x-previous.x,p.y-previous.y,p.heading-previous.heading)<1e-6);
  }
  assert.deepEqual(marker(length,true),marker(0,true));
});
test("straight highway uses a repeating five kilometre strip",()=>{
  assert.equal(marker(2500/1.8,false).x,256);
  assert.equal(marker(-2500/1.8,false).x,256);
  assert.equal(marker(5000/1.8,false).x,40);
});

import {snap} from "../src/mapTable.ts";
import {branch,limitSpur} from "../src/route.ts";
import {Journey} from "../src/power.ts";

test("dragging snaps to each road within the same repeated section",()=>{
  for(const airportRoad of [false,true]) {
    const d=(airportRoad ? branch.getLength() : length)*.67;
    const p=marker(d,true,airportRoad);
    const target=snap(p.x,p.y,-100,true);
    assert.equal(target.airportRoad,airportRoad);
    assert.ok(Math.abs(target.distance-(d-length))<.01);
  }
  assert.equal(snap(256,-200,0,false).distance,2500/1.8);
  const end=marker(length-.001,true);
  assert.ok(Math.abs(snap(end.x,end.y,0,true).distance-length)<.01);
});
test("Airport Road stops at its ends without counting overshoot",()=>{
  for(const direction of [-1,1]) {
    const j=new Journey(structure, new Clock());
    j.airportRoad=true;
    j.speed=direction;
    const end=direction<0?0:branch.getLength();
    j.distance=end+direction;
    j.odometer=10;
    limitSpur(j,end-direction);
    assert.equal(j.speed,0);
    assert.equal(j.distance,end);
    assert.equal(j.odometer,9);
  }
});

import {dragFacing} from "../src/mapTable.ts";
import {driveStep,junction,roadLabel,viewAt} from "../src/route.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("a quick pull sets facing, slow corrections and jitter retain it",()=>{
  const pull=dragFacing({x:300,y:150,time:0},false);
  assert.equal(pull({x:100,y:150,time:300},0),true);
  for(let i=1;i<=30;i++)
    assert.equal(pull({x:100+i,y:150,time:300+i*20},0),true);
  assert.equal(pull({x:134,y:150,time:901},0),true);
  assert.equal(pull({x:134,y:80,time:930},0),true);
  assert.equal(pull({x:244,y:80,time:1020},0),false);
  const slow=dragFacing({x:300,y:150,time:0},false);
  assert.equal(slow({x:100,y:150,time:2000},0),false);
});

test("flicking along Airport Road uses the branch tangent and the next drag retains facing",()=>{
  const p=marker(500,true,true);
  const pull=dragFacing({...p,time:0},false);
  const q=marker(50,true,true);
  assert.equal(pull({...q,time:60},q.heading),true);
  const next=dragFacing({...q,time:500},true);
  assert.equal(next({...p,time:1200},p.heading),true);
});

test("flipped forward travel follows the marker and right steering stays cab-relative",()=>{
  for(const beatty of [false,true]) for(const airportRoad of beatty?[true,false]:[false]) {
    const j=new Journey(structure, new Clock());
    Object.assign(j,{distance:150,reversed:true,airportRoad});
    const p=marker(j.distance,beatty,airportRoad,j);
    j.distance+=2;
    driveStep(j,150,beatty);
    const q=marker(j.distance,beatty,airportRoad,j);
    assert.ok(Math.abs(j.distance-148)<.01);
    assert.ok((q.x-p.x)*Math.cos(p.heading)+(q.y-p.y)*Math.sin(p.heading)>0);
    j.steering=1;
    const before=j.distance;
    j.distance++;
    driveStep(j,before,beatty);
    assert.ok(j.lateral<0);
  }
});

test("southbound US 95 can turn right onto Airport Road without a position jump",()=>{
  const j=new Journey(structure, new Clock());
  Object.assign(j,{distance:junction+20,reversed:true,steering:1});
  assert.match(roadLabel(j,true),/→/);
  const pose=()=>viewAt(j.distance,j.airportRoad,j).invert().elements;
  for(let i=0;i<600 && !j.airportRoad;i++){
    const before=pose(), d=j.distance;
    j.distance+=.1;
    driveStep(j,d,true);
    const after=pose();
    assert.ok(Math.hypot(before[12]-after[12],before[14]-after[14])<.12);
    assert.ok(before[8]*after[8]+before[10]*after[10]>.99);
  }
  assert.ok(j.airportRoad && !j.reversed);
});
