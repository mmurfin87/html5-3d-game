import {extent} from "../src/extent.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {Journey} from "../src/power.ts";
import {branch,driveStep,junction,length,mainRoad,roadLabel,viewAt} from "../src/route.ts";
import {marker} from "../src/mapTable.ts";

function ready() {
  const j=new Journey(structure, new Clock());
  j.stepsRequestedUp=true;
  j.stairLift=1;
  return j;
}
function advance(j,metres,beatty=true) {
  const before=j.distance;
  j.distance+=metres;
  j.odometer+=Math.abs(metres);
  driveStep(j,before,beatty);
}
function position(j) {
  return new Vector3().setFromMatrixPosition(viewAt(j.distance,j.airportRoad,j).invert());
}

import {onRoad} from "../src/route.ts";
import {Obstacles} from "../src/obstacles.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("manual steering leaves pavement, holds heading and retraces in reverse",()=>{
  for(const beatty of [true,false]) {
    const j=ready();
    j.distance=320;
    const point=()=>beatty ? position(j) : new Vector3(j.lateral,0,-j.distance);
    const start=point();
    j.manual(1,1);
    advance(j,0,beatty);
    assert.equal(j.lateral,0);
    advance(j,15*Math.PI/2,beatty);
    assert.ok(!onRoad(j,beatty));
    j.manual(1);
    const a=point();
    advance(j,20,beatty);
    const b=point();
    advance(j,20,beatty);
    assert.ok(point().sub(b).distanceTo(b.clone().sub(a))<1e-6);
    j.manual(-1);
    advance(j,-40,beatty);
    j.manual(-1,1);
    advance(j,-15*Math.PI/2,beatty);
    assert.ok(point().distanceTo(start)<1e-6);
    assert.ok(onRoad(j,beatty));
  }
});

test("manual driving can turn freely onto and beyond Airport Road",()=>{
  assert.ok(mainRoad.getPointAt(junction/length).distanceTo(branch.getPointAt(0))<.01);
  const j=ready();
  j.distance=junction-15;
  assert.match(roadLabel(j,true),/now/);
  j.manual(1,-1);
  for(let i=0;i<104;i++) advance(j,.25);
  j.manual(1);
  advance(j,10);
  assert.ok(j.airportRoad && onRoad(j,true));
  assert.equal(j.turnStart,0);
  j.command("nav");
  for(let i=0;i<200;i++) advance(j,.25);
  assert.ok(Math.abs(j.lateral)<.001);
  const p=marker(j.distance,true,true,j);
  advance(j,8);
  assert.ok(marker(j.distance,true,true,j).y<p.y);
  advance(j,branch.getLength());
  assert.ok(position(j).distanceTo(branch.getPointAt(1))<.01);
  assert.equal(j.speed,0);
  j.manual(1);
  advance(j,20);
  assert.ok(!onRoad(j,true));
  assert.ok(position(j).distanceTo(branch.getPointAt(1))>19);
});

test("autopilot follows road center, manual neutral holds a straight world heading",()=>{
  const j=ready();
  j.lateral=5;
  j.command("nav");
  for(let i=0;i<500;i++) advance(j,.25);
  assert.ok(position(j).distanceTo(mainRoad.getPointAt(j.distance/length))<1e-6);
  j.manual(1);
  const start=position(j);
  advance(j,50);
  const mid=position(j);
  advance(j,50);
  assert.ok(position(j).sub(mid).distanceTo(mid.sub(start))<1e-6);
});

test("a solid obstacle stops travel and mileage, and backing away is possible",()=>{
  for(const beatty of [true,false]) {
    const j=ready(), obstacles=new Obstacles();
    const obstacle=beatty ? new Vector3(0,0,-13).applyMatrix4(viewAt(0).invert()) : new Vector3(0,0,-13);
    obstacles.add(obstacle.x,obstacle.z,1);
    function tick(travel) {
      const previous=j.distance;
      j.odometer+=Math.abs(travel);
      j.distance+=travel;
      return driveStep(j,previous,beatty,{obstacles,extent:extent(structure.plan,false)});
    }
    j.speed=3;
    assert.equal(tick(.75),.75);
    const before=j.distance;
    assert.equal(tick(.5),0);
    assert.equal(j.distance,before);
    assert.ok(Math.abs(j.odometer-.75)<1e-8);
    assert.equal(j.speed,0);
    assert.ok(j.blocked);
    assert.equal(tick(-.5),-.5);
    assert.ok(!j.blocked);
  }
});
