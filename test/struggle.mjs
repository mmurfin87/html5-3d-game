import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { horde } from "../src/horde.ts";
import { Struggle, requiredPresses, escapeWindow } from "../src/struggle.ts";

function fixture() {
  const enemies = horde(new Scene(), structure,[]);
  enemies.spawnSkitter();
  const a = enemies.voices[0];
  Object.assign(a,{x:0,z:0.4,aboard:true,surface:Math.PI,tuck:1,y:1.68,
    waypoint:{deck:0,x:0,z:0}});
  const grip = new Struggle();
  function tick(n=1) {
    for(let i=0;i<n;i++) {
      enemies.step(1/60,0,false,undefined,undefined,undefined,undefined,0,{x:0,z:0});
      grip.step(1/60,enemies.voices,true);
    }
  }
  return {a,grip,tick,enemies};
}

test("missed escapes reset indefinitely, then knock the living attacker to the floor",()=>{
  const {a,grip,tick} = fixture();
  tick(22);
  assert.ok(grip.active && a.grabbed);
  for(let i=1;i<=3;i++) {
    for(let j=1;j<requiredPresses;j++) grip.press();
    tick(escapeWindow*60);
    assert.equal(grip.retries,i);
    assert.equal(grip.presses,0);
    assert.ok(grip.active && a.grabbed);
  }
  for(let j=0;j<requiredPresses;j++) grip.press();
  assert.ok(grip.recoil);
  tick(50);
  assert.ok(!grip.active && !a.grabbed && a.grounded && a.stun>0);
  assert.equal(a.y,0);
  assert.equal(a.delay,0);
  tick(120);
  assert.ok(!grip.active);
  tick(150);
  assert.ok(grip.active,"it attacks again from the floor");
});

test("a living attacker can hold the player from any surface, but not while stunned",()=>{
  const {a,grip,tick,enemies} = fixture();
  a.attacking = true;
  a.surface = 0;
  a.stun = 1;
  grip.step(1/60,enemies.voices,true);
  assert.equal(grip.active,false);
  a.stun = 0;
  grip.step(1/60,enemies.voices,true);
  assert.ok(grip.active);
  enemies.blast(a.centers[0],1);
  tick();
  assert.ok(!grip.active && !a.grabbed);
});

import { CabDoors } from "../src/doors.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

function patrol(side){
  const doors = new CabDoors(structure);
  const enemies = horde(new Scene(), structure,[{x:6*side,z:-5,count:1,heading:0,skitter:true}]);
  const player = {deck:0,x:3*side,z:-5};
  const a = enemies.voices[0];
  function tick(){
    doors.step(player,0,0,1/60);
    enemies.step(1/60,0,false,undefined,undefined,undefined,undefined,0,player,doors);
  }
  return {doors,a,tick,player};
}

for (const side of [1,-1])
  test("Skitter bypasses "+(side>0?"starboard":"port")+" fore door via mid entrance",()=>{
    const {doors,a,tick} = patrol(side);
    const prefix = side>0 ? "Starboard " : "Port ";
    const fore = doors.leaves.find(d=>d.name===prefix+"fore");
    doors.setAll("Manual");
    const mid = doors.leaves.find(d=>d.name===prefix+"mid");
    if (side<0) mid.toggleManual();
    else mid.setMode("Auto");
    let entered = false;
    for(let i=0;i<1500 && !a.attacking;i++){
      tick();
      assert.equal(fore?.open,side<0 ? 0 : undefined);
      if (a.aboard && !a.climbing && !entered) {
        assert.equal(a.z,0);
        assert.equal(mid.open,1);
        entered = true;
      }
    }
    assert.ok(entered && a.attacking);
    if(side<0) assert.equal(mid.open,1);
  });

test("a sealed vehicle keeps the Skitter outside until it revisits a reopened door",()=>{
  const {doors,a,tick} = patrol(1);
  doors.setAll("Manual");
  let crossedRear = false, crossedCab = false;
  for(let i=0;i<3600 && !crossedCab;i++){
    tick();
    if (a.z>7.5 && a.x<0) crossedRear=true;
    if (crossedRear && a.z< -9.5) crossedCab=true;
    assert.ok(!a.aboard || a.climbing);
    assert.ok(!a.attacking);
  }
  assert.ok(crossedCab);
  doors.leaves.find(d=>d.name==="Starboard mid").setMode("Auto");
  for(let i=0;i<1600 && !a.attacking;i++) tick();
  assert.ok(a.attacking);
});

test("a port cab entry leads across the seat to the cockpit doorway",()=>{
  const {doors,a,tick} = patrol(1);
  doors.setAll("Manual");
  for(const d of doors.leaves)
    if (d.name==="Port" || d.name==="Cockpit") d.setMode("Auto");
  let enteredCab = false;
  for(let i=0;i<3800 && !a.attacking;i++){
    tick();
    if (a.aboard && !a.climbing && a.z===-8) enteredCab=true;
  }
  assert.ok(enteredCab && a.attacking);
});

test("a Skitter cut off by the cockpit bulkhead goes outside and enters the cab",()=>{
  const {doors,a,tick,player} = patrol(1);
  for(let i=0;i<950 && !a.attacking;i++) tick();
  assert.ok(a.attacking);
  doors.leaves.find(d=>d.name==="Cockpit").setMode("Manual");
  Object.assign(player,{x:-1,z:-8});
  tick();
  let outside = false;
  for(let i=0;i<3600;i++){
    tick();
    if(a.climbing && a.z<-7.5) outside=true;
    if(a.attacking) break;
  }
  assert.ok(outside && a.attacking && a.z< -7.5);
});
