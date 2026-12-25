import test from "node:test";
import assert from "node:assert/strict";
import { horde } from "../src/horde.ts";
import { Struggle, requiredPresses, escapeWindow, stepStruggles } from "../src/struggle.ts";

function fixture() {
  const enemies = horde(structure,[]);
  enemies.spawnSkitter();
  const a = enemies.voices[0];
  Object.assign(a,{x:0,z:0.4,aboard:true,surface:Math.PI,tuck:1,y:1.68,
    waypoint:{deck:0,x:0,z:0}});
  const grip = new Struggle();
  function tick(n=1) {
    for(let i=0;i<n;i++) {
      enemies.step(1/60, 0, false, undefined, undefined, undefined, people(undefined, {x:0,z:0}), 0);
      grip.step(1/60,enemies.voices,true);
    }
  }
  return {a,grip,tick,enemies};
}

test("breaking free knocks the living attacker to the floor",()=>{
  const {a,grip,tick} = fixture();
  tick(60);
  assert.ok(grip.active && a.grabbed);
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

test("whoever does not break free in time is lost, and nothing else can catch them",()=>{
  const {a,grip,tick,enemies} = fixture();
  tick(60);
  for(let j=1;j<requiredPresses;j++) grip.press();
  tick((escapeWindow-1.2)*60);
  assert.ok(grip.active && !grip.lost,"there is still time");
  tick(90);
  assert.ok(!grip.active && grip.helpless && !grip.ready);
  assert.deepEqual(grip.lost,{by:"skitter",elapsed:0});
  assert.ok(!a.grabbed && !a.delay,"it lives on");
  grip.press();
  grip.pry("Mara");
  Object.assign(a,{attacking:true,stun:0});
  grip.step(1/60,enemies.voices,true);
  assert.ok(!grip.active);
  grip.revive();
  assert.ok(!grip.helpless && grip.cooldown>4);
});

test("help from someone else holds off the end",()=>{
  const {grip,tick} = fixture();
  tick(60);
  tick((escapeWindow-1.2)*60);
  grip.pry("Mara");
  tick(80);
  grip.pry("Mara");
  tick(80);
  grip.pry("Mara");
  tick(30);
  assert.ok(!grip.helpless);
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
import { stepDoors } from "./support/walk.mjs";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());

// Crawling has some chance in it. Give each test the same luck every time.
const random = Math.random;
test.beforeEach(() => {
  let seed = 9;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
});
test.after(() => { Math.random = random; });

function patrol(side){
  const doors = new CabDoors(structure);
  const enemies = horde(structure,[{x:6*side,z:-5,count:1,heading:0,skitter:true}]);
  const player = {deck:0,x:3*side,z:-5};
  const a = enemies.voices[0];
  function tick(){
    stepDoors(doors, player,0,0,1/60);
    enemies.step(1/60, 0, false, undefined, undefined, undefined, people(undefined, player), 0, doors);
  }
  return {doors,a,tick,player};
}

for (const side of [1,-1])
  test("Skitter bypasses "+(side>0?"starboard":"port")+" fore door via mid entrance",()=>{
    // One that roams the hull for 45 seconds without noticing the way in gives up.
    for (let tries=0;tries<6;tries++) {
      const {doors,a,tick} = patrol(side);
      const prefix = side>0 ? "Starboard " : "Port ";
      const fore = doors.leaves.find(d=>d.name===prefix+"fore");
      doors.setAuto(false);
      const mid = doors.leaves.find(d=>d.name===prefix+"mid");
      if (side<0) mid.press();
      else mid.setMode("Auto");
      let entered = false;
      for(let i=0;i<3600 && !a.attacking;i++){
        tick();
        assert.equal(fore?.open,side<0 ? 0 : undefined);
        if (a.search?.entering && Math.abs(a.x)<4.5 && !entered) {
          assert.equal(a.z,0);
          assert.equal(mid.open,1);
          entered = true;
        }
      }
      if (!entered) continue;
      assert.ok(a.attacking);
      if(side<0) assert.equal(mid.open,1);
      return;
    }
    assert.fail("never found the open door");
  });

// Finding the way in takes some luck, and one that roams the hull for too long gives up.
const eventually = (attempt) => assert.ok([1,2,3,4,5,6,7,8].some(attempt));

test("a sealed vehicle keeps the Skitter outside until it revisits a reopened door",()=>{
  eventually(()=>{
    const {doors,a,tick} = patrol(1);
    doors.setAuto(false);
    const tried = new Set();
    for(let i=0;i<1200;i++){
      tick();
      for (const name of a.search?.checked ?? []) tried.add(name);
      assert.ok(!a.aboard || a.climbing);
      assert.ok(!a.attacking);
    }
    assert.ok(tried.size>=2,[...tried].join());
    doors.leaves.find(d=>d.name==="Starboard mid").setMode("Auto");
    for(let i=0;i<8000 && !a.attacking;i++) tick();
    return a.attacking;
  });
});

test("a port cab entry leads across the seat to the cockpit doorway",()=>{
  eventually(()=>{
    const {doors,a,tick} = patrol(1);
    doors.setAuto(false);
    for(const d of doors.leaves)
      if (d.name==="Port" || d.name==="Cockpit") d.setMode("Auto");
    let enteredCab = false;
    for(let i=0;i<9000 && !a.attacking;i++){
      tick();
      if (a.aboard && !a.climbing && a.z===-8) enteredCab=true;
    }
    if (a.attacking) assert.ok(enteredCab);
    return a.attacking;
  });
});

test("a Skitter cut off by the cockpit bulkhead goes outside and enters the cab",()=>{
  const {doors,a,tick,player} = patrol(1);
  for(let i=0;i<950 && !a.attacking;i++) tick();
  assert.ok(a.attacking);
  doors.leaves.find(d=>d.name==="Cockpit").setMode("Manual");
  Object.assign(player,{x:-1,z:-8});
  tick();
  let outside = false;
  for(let i=0;i<7000;i++){
    tick();
    if(a.climbing && a.z<-7.5) outside=true;
    if(a.attacking) break;
  }
  assert.ok(outside && a.attacking && a.z< -7.5);
});

const leaper = (x, more = {}) => ({ skitter: true, attacking: true, surface: 0, delay: 0, grabbed: false, grounded: false, stun: 0,
  deck: 0, x, y: 1.6, z: 0, tuck: 0, strike: 0, aboard: true, climbing: false, missing: 0, size: 1, face: 0, maul: 0, ...more });
const person = (x, more = {}) => ({ id: "p1", struggle: new Struggle(), at: { x, z: 0, deck: 0 }, available: true, ...more });

test("a skitter takes the player it landed on, and leaves the others free",()=>{
  const near=person(0), far=person(4), a=leaper(3.6);
  stepStruggles(1/60,[a],[near,far]);
  assert.ok(!near.struggle.active && far.struggle.attacker===a);
  // A second one can catch the first player at the same time.
  const b=leaper(.3);
  stepStruggles(1/60,[a,b],[near,far]);
  assert.equal(near.struggle.attacker,b);
  assert.equal(far.struggle.attacker,a);
  // Fighting one off does not help the other player.
  for(let i=0;i<requiredPresses;i++) near.struggle.press();
  for(let i=0;i<60;i++) stepStruggles(1/60,[a,b],[near,far]);
  assert.ok(!near.struggle.active && far.struggle.active);
  assert.ok(!b.grabbed && b.stun>0 && a.grabbed);
  assert.ok(near.struggle.cooldown>0 && !far.struggle.cooldown);
});
test("a skitter passes over players on other decks or out of reach",()=>{
  const above=person(0,{at:{x:0,z:0,deck:1}}), seated=person(0,{available:false}), here=person(1);
  const a=leaper(0);
  stepStruggles(1/60,[a],[above,seated,here]);
  assert.deepEqual([above,seated,here].map(p=>p.struggle.active),[false,false,true]);
});
test("two players cannot be held by one attacker",()=>{
  const people=[person(0),person(0)], a=leaper(0);
  stepStruggles(1/60,[a],people);
  assert.equal(people.filter(p=>p.struggle.active).length,1);
});
