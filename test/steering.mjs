import test from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {Journey} from "../src/power.ts";
import {branch,driveStep,junction,length,mainRoad,roadLabel,viewAt} from "../src/route.ts";
import {marker} from "../src/mapTable.ts";

function ready() {
  const j=new Journey();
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

test("steering requires motion, reverses with travel and holds an offset on release",()=>{
  for(const beatty of [true,false]) {
    const j=ready();
    j.autopilot=true;
    j.manual(1,1);
    assert.equal(j.autopilot,false);
    advance(j,0,beatty);
    assert.equal(j.lateral,0);
    for(let i=0;i<40;i++) advance(j,.1,beatty);
    assert.ok(j.lateral>0 && j.lateral<2);
    j.manual(1);
    for(let i=0;i<30;i++) advance(j,.1,beatty);
    const offset=j.lateral;
    advance(j,4,beatty);
    assert.equal(j.lateral,offset);
    j.manual(-1,1);
    advance(j,-2,beatty);
    assert.ok(j.lateral<offset);
    for(let i=0;i<500;i++) advance(j,-.1,beatty);
    assert.ok(j.lateral>=-6.4 && j.lateral<-4);
    j.command("nav");
    for(let i=0;i<600;i++) advance(j,.1,beatty);
    assert.ok(Math.abs(j.lateral)<.001);
  }
});

test("Airport Road turn is continuous from either shoulder and follows the shared junction",()=>{
  assert.ok(mainRoad.getPointAt(junction/length).distanceTo(branch.getPointAt(0))<.01);
  for(const lateral of [-6.4,0,6.4]) {
    const j=ready();
    j.distance=length+junction-20;
    j.lateral=lateral;
    assert.match(roadLabel(j,true),/now/);
    j.manual(1,-1);
    for(let i=0;i<600 && !j.airportRoad;i++) {
      const before=position(j);
      advance(j,.1);
      assert.ok(position(j).distanceTo(before)<.12);
      j.manual(1);
    }
    assert.ok(j.airportRoad);
    assert.ok(position(j).distanceTo(branch.getPointAt(22/branch.getLength()))<.11);
    const p=marker(j.distance,true,true,j);
    advance(j,8);
    assert.ok(marker(j.distance,true,true,j).y<p.y);
    advance(j,branch.getLength());
    assert.ok(position(j).distanceTo(branch.getPointAt(1))<.01);
    assert.equal(j.speed,0);
  }
});

test("straight driving bypasses the turn, and reversing out of a turn restores US 95",()=>{
  const j=ready();
  j.distance=junction-20;
  j.manual(1,-1);
  advance(j,5);
  assert.ok(j.turnStart);
  j.manual(-1);
  advance(j,-6);
  assert.equal(j.turnStart,0);
  j.manual(1);
  advance(j,50);
  assert.ok(!j.turnStart && !j.airportRoad);
});
