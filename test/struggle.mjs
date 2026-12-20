import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { horde } from "../src/horde.ts";
import { Struggle, requiredPresses, escapeWindow } from "../src/struggle.ts";

function fixture() {
  const enemies = horde(new Scene(),[]);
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
  tick(250);
  assert.ok(!grip.active);
});

test("only a live overhead attacker can hold the player",()=>{
  const {a,grip,tick,enemies} = fixture();
  a.attacking = true;
  a.surface = 0;
  grip.step(1/60,enemies.voices,true);
  assert.equal(grip.active,false);
  a.surface = Math.PI;
  tick(2);
  assert.ok(grip.active);
  enemies.blast(a.centers[0],1);
  tick();
  assert.ok(!grip.active && !a.grabbed);
});

test("a locked side entrance prevents an overhead ambush until unlocked",async()=>{
  const {CabDoors} = await import("../src/doors.ts");
  const doors = new CabDoors();
  const door = doors.leaves.find(d=>d.name==="Starboard fore");
  door.setMode("Locked");
  const enemies = horde(new Scene(),[{x:6,z:-5,count:1,heading:0,skitter:true}]);
  const player = {deck:0,x:3,z:-5};
  const a = enemies.voices[0];
  function advance(){
    for(let i=0;i<300;i++){
      doors.step(player,0,0,1/60);
      enemies.step(1/60,0,false,undefined,undefined,undefined,undefined,0,player,doors);
    }
  }
  advance();
  assert.ok(a.climbing && a.x>4.5 && !a.attacking);
  door.setMode("Auto");
  advance();
  assert.ok(a.attacking && a.surface===Math.PI);
});

test("a Skitter waits at a manual entrance until opened and leaves it open",async()=>{
  const {CabDoors} = await import("../src/doors.ts");
  const doors = new CabDoors();
  const door = doors.leaves.find(d=>d.name==="Port fore");
  door.setMode("Manual");
  const enemies = horde(new Scene(),[{x:-6,z:-5,count:1,heading:0,skitter:true}]);
  const player = {deck:0,x:-3,z:-5};
  const a = enemies.voices[0];
  function advance(){
    for(let i=0;i<300;i++){
      doors.step(player,0,0,1/60);
      enemies.step(1/60,0,false,undefined,undefined,undefined,undefined,0,player,doors);
    }
  }
  advance();
  assert.ok(a.climbing && a.x < -4.5 && !a.attacking);
  assert.equal(door.open,0);
  door.toggleManual();
  advance();
  assert.ok(a.attacking && a.surface===Math.PI);
  assert.equal(door.open,1);
  door.toggleManual();
  advance();
  assert.equal(door.open,0);
});
