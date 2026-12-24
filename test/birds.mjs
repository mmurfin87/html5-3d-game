import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4, Scene, Vector3 as V} from "three";
import {Eagle, Eagles, steer, clearFlight} from "../src/birds.ts";
import { birds, horde } from "./support/staged.mjs";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());
const solo = {enabled:true,size:1};
function single(scene) {
  const sky=birds(scene,solo);
  return {...sky,eagle:sky.eagles.members[0]};
}

test("flock separates at close range, aligns with neighbors and regroups",()=>{
  const bird=x=>({p:new V(x,0,0),v:new V(),force:new V()});
  const a=bird(0), b=bird(1);
  b.v.z=3;
  steer([a,b],a.p,new V(20,0,0));
  assert.ok(a.force.x<0 && a.force.z>0);
  b.p.x=6;
  steer([a,b],a.p,new V(20,0,0));
  assert.ok(a.force.x>0);
  b.p.x=10;
  steer([a,b],a.p,new V(20,0,0));
  assert.equal(a.force.length(),0);
});

// An eagle overhead that has already lost its Crows.
function alone(e=new Eagle()) {
  e.phase="circle";
  e.p.set(18,23,0);
  return e;
}
const player={};
const prey=(feet,kind="player",victim=player)=>feet ? [{victim,kind,feet}] : [];
const roof=prey(new V(0,7.13,2));
// Run until the condition holds, and fail if it never does.
function until(sky,done,feet,seconds=60) {
  for(let i=0;i<seconds*60;i++) {
    if(done()) return;
    sky.step(1/60,feet);
  }
  assert.fail("never happened: "+done);
}

for (const mode of ["stay","dodge","shelter"]) test("eagle dive - "+mode,()=>{
  const e=alone();
  let feet=new V(8,-4.39,0);
  const events=[];
  for(let i=0;i<900 && !(events.length && (e.phase==="circle" || e.phase==="grip"));i++){
    const event=e.step(1/60,prey(feet));
    if(event) events.push(event);
    if(event==="call"){
      if(mode==="dodge") feet.z+=3;
      if(mode==="shelter") feet=undefined;
    }
  }
  assert.deepEqual(events,mode==="stay"?["call","latch"]:["call"]);
});

test("hull blocks strikes and an eagle without Crows circles while its prey is sheltered",()=>{
  const e=alone();
  for(let i=0;i<900;i++) assert.equal(e.step(1/60),undefined);
  assert.equal(e.phase,"circle");
  assert.equal(clearFlight(new V(14,12,0),new V(0,-2,0)),false);
});

test("an eagle calls Crows from afar, sends them in, dives once they are dead and flees when hit",()=>{
  const scene=new Scene(), sky=single(scene), {eagles,eagle}=sky;
  const enemies=horde(scene, structure,[],undefined,eagles);
  const distance=()=>Math.hypot(eagle.p.x,eagle.p.z);
  assert.ok(distance()>40 && eagle.p.y>22);
  for(let round=0;round<2;round++) {
    until(sky,()=>eagle.crows.length,roof);
    assert.equal(eagle.phase,"standoff");
    assert.ok(distance()>40);
    assert.ok(eagle.crows.length>=5 && eagle.crows.length<=8);
    assert.ok(eagle.crows.every(c=>c.p.distanceTo(eagle.p)<30));
    assert.equal(enemies.raiders.length,1); // The Crows have yet to be sent.
    until(sky,()=>eagle.phase==="circle",roof);
    let pecked=false;
    for(let i=0;i<1800;i++) {
      const event=sky.step(1/60,roof);
      pecked||=event==="peck";
      assert.equal(eagle.phase,"circle");
      if(i>300) assert.ok(eagle.p.y>19 && distance()<30);
    }
    assert.ok(pecked);
    assert.ok(enemies.raiders.length>=6);
    for(const c of [...eagle.crows]) {
      const above=c.p.clone().add(new V(0,.5,0));
      while(!c.gone) assert.ok(enemies.hit(above,c.p));
    }
    // Shots at the Crows may have scared the eagle off, so bring it back.
    if(eagle.phase!=="circle") { eagle.crows=[]; alone(eagle); }
    until(sky,()=>eagle.phase==="dive",roof);
    const hp=eagle.hp;
    assert.ok(enemies.hit(eagle.p.clone().add(new V(0,2,0)),eagle.p));
    assert.equal(eagle.hp,hp-1);
    assert.notEqual(eagle.phase,"dive");
    until(sky,()=>eagle.phase==="standoff" && distance()>40 && eagle.p.y>22,roof);
    assert.equal(eagle.crows.length,0);
  }
});

test("near misses drive an eagle off and keep it from calling Crows",()=>{
  const scene=new Scene(), sky=single(scene), {eagles,eagle}=sky;
  const enemies=horde(scene, structure,[],undefined,eagles);
  const miss=()=>enemies.hit(eagle.p.clone().add(new V(2,5,0)),eagle.p.clone().add(new V(2,-5,0)));
  for(let i=0;i<1200;i++) {
    if(i%60===0) assert.equal(miss(),false);
    sky.step(1/60,roof);
  }
  assert.equal(eagle.hp,20);
  assert.equal(eagle.crows.length,0);
  alone(eagle);
  enemies.hit(eagle.p.clone().add(new V(9,5,0)),eagle.p.clone().add(new V(9,-5,0)));
  assert.equal(eagle.phase,"circle");
  miss();
  assert.equal(eagle.phase,"standoff");
  alone(eagle);
  enemies.blast(eagle.p.clone().add(new V(0,7,0)),5);
  assert.equal(eagle.hp,20);
  assert.equal(eagle.phase,"standoff");
});

test("an eagle driven off keeps its living Crows, and the Crows scatter when it dies",()=>{
  const sky=single(new Scene()), {eagles,eagle}=sky;
  until(sky,()=>eagle.phase==="circle",roof);
  const crows=[...eagle.crows];
  eagle.damage(1);
  assert.equal(eagle.phase,"standoff");
  until(sky,()=>eagle.phase==="circle",roof);
  assert.deepEqual(eagle.crows,crows);
  eagle.damage(eagle.maxHp);
  for(let i=0;i<780;i++) assert.equal(sky.step(1/60,roof),undefined);
  assert.equal(eagles.minions.length,0);
});

test("shooting down an eagle cancels the attack and counts one kill",()=>{
  const scene=new Scene(), sky=single(scene), {step,eagles,eagle}=sky;
  const enemies=horde(scene, structure,[],undefined,eagles);
  alone(eagle);
  until(sky,()=>eagle.phase==="dive",roof);
  for (const crow of eagles.wild) crow.gone=10; // Isolate the eagle hitbox.
  const start=()=>eagle.p.clone().add(new V(0,3,0));
  for(let i=0;i<15;i++) assert.ok(enemies.hit(start(),eagle.p));
  assert.equal(eagle.hp,5);
  for(let i=0;i<5;i++) assert.ok(enemies.hit(start(),eagle.p));
  assert.equal(eagle.hp,0);
  assert.match(enemies.status,/KILLS 1 · EAGLE DOWN/);
  for(let i=0;i<180;i++) assert.equal(step(1/60,roof),undefined);
});

test("dead eagles land and remain in the world after the next eagle arrives",()=>{
  const flight=new Eagles(solo), [e]=flight.members;
  e.v.set(3,-6,1);
  e.damage(e.maxHp);
  let turn=0;
  for(let i=0;i<180 && !e.grounded;i++) {
    const before=e.p.clone(), heading=e.v.clone();
    e.step(1/60);
    assert.ok(e.p.y<before.y);
    turn+=Math.atan2(heading.z*e.v.x-heading.x*e.v.z,heading.x*e.v.x+heading.z*e.v.z);
    assert.ok(Math.hypot(e.p.x-before.x,e.p.z-before.z)>0);
  }
  assert.ok(turn>2*Math.PI);
  assert.ok(e.grounded);
  const landed=e.p.clone();
  assert.ok(landed.y>-4.4 && landed.y<-3.8);
  for(let i=0;i<3300;i++) flight.step(1/60);
  assert.equal(flight.live.length,1);
  assert.equal(flight.live[0].hp,20);
  assert.deepEqual(flight.remains[0].p,landed);
});

test("wild Crows never attack, even when shot at",()=>{
  const scene=new Scene(), {step,eagles,eagle}=single(scene);
  const targets=horde(scene, structure,[],undefined,eagles);
  const [first,second]=eagles.wild;
  assert.ok(targets.hit(first.p.clone().add(new V(0,2,0)),first.p));
  assert.ok(first.gone);
  assert.match(targets.status,/KILLS 0/);
  for(let i=0;i<240;i++) {
    eagle.p.copy(second.p);
    assert.notEqual(step(1/60,roof),"peck");
  }
});

test("an airburst wounds a healthy eagle and downs nearby Crows",()=>{
  const scene=new Scene(), {eagles,eagle}=single(scene);
  const targets=horde(scene, structure,[],undefined,eagles);
  const at=eagles.wild[0].p;
  eagle.p.copy(at);
  targets.blast(at,5);
  assert.equal(eagle.hp,16);
  for(let i=0;i<4;i++) targets.blast(at,5);
  assert.equal(eagle.hp,0);
  assert.ok(eagles.wild.filter(c=>c.gone).length>1);
  assert.ok(eagles.wild.some(c=>!c.gone));
});

test("disabling enemies clears encounters, keeps wild Crows and blocks respawns until re-enabled",()=>{
  const scene=new Scene();
  const sky=single(scene);
  const {eagles,eagle}=sky;
  const enemies=horde(scene, structure,[],undefined,eagles);
  enemies.spawnSkitter();
  eagle.phase="dive";
  enemies.setEnemies(false);
  assert.equal(enemies.spawnSkitter(),0);
  assert.equal(enemies.spawnKind("zombies"),0);
  for(let i=0;i<600;i++){
    enemies.step(.1,0);
    assert.equal(sky.step(.1,prey(new V())),undefined);
  }
  assert.equal(enemies.voices.length,0);
  assert.equal(eagles.members.length,0);
  assert.equal(eagles.wild.length,24);
  enemies.setEnemies(true);
  assert.ok(enemies.voices.length);
  assert.equal(eagles.members.length,1);
  assert.equal(eagles.live[0].hp,20);
  assert.equal(enemies.spawnSkitter(),1);
});

test("a group of eagles circles apart, attacks in turn and returns together",()=>{
  const setting={enabled:true,size:3}, group=new Eagles(setting);
  group.setEnabled(false);
  group.setEnabled(true);
  group.members.length=0;
  assert.equal(group.spawn(3),3);
  const gap=()=>Math.min(...group.live.flatMap((a,i)=>group.live.slice(i+1).map(b=>a.p.distanceTo(b.p))));
  for(let i=0;i<600;i++) {
    group.step(1/60);
    assert.ok(gap()>4);
  }
  group.members.forEach(e=>{ e.phase="circle"; e.crows=[]; });
  const events=[];
  for(let i=0;i<1500;i++) {
    const event=group.step(1/60,prey(new V(0,7.13,0)));
    if(event) events.push(event);
    if(event==="latch") {
      const holders=group.live.filter(e=>e.clutching);
      assert.equal(holders.length,1);
      holders[0].letGo();
    }
  }
  assert.ok(events.filter(e=>e==="latch").length>=3);
  const [a,b,c]=group.members;
  a.damage(20);
  for(let i=0;i<3600;i++) group.step(1/60);
  assert.deepEqual(group.members,[b,c]); // No replacement while the others live.
  b.damage(20);
  c.damage(20);
  for(let i=0;i<3240;i++) group.step(1/60);
  assert.equal(group.live.length,0);
  for(let i=0;i<120;i++) group.step(1/60);
  assert.ok(group.live.length>=2 && group.live.length<=4);
  assert.equal(group.remains.length,3);
});

test("an eagle swoops at double speed and holds the player without ever lifting them",()=>{
  const e=alone(), feet=new V(0,7.13,2);
  let fastest=0;
  for(let i=0;i<1800 && !e.clutching;i++) {
    const before=e.p.clone();
    e.step(1/60,prey(feet));
    if(e.phase==="dive") fastest=Math.max(fastest,before.distanceTo(e.p)*60);
  }
  assert.ok(e.clutching && Math.abs(fastest-40.8)<.1);
  for(let i=0;i<3600;i++) e.step(1/60,prey(feet));
  assert.ok(e.clutching);
  e.flee();
  assert.ok(e.clutching,"a near miss is not enough");
  e.damage(1);
  assert.ok(!e.catch && e.phase==="climb");
  for(let i=0;i<600 && e.phase==="climb";i++) e.step(1/60,prey(feet));
  assert.equal(e.phase,"standoff");
});

for(const [kind,seconds] of [["person",3.5],["animal",1]]) test("an eagle takes about "+seconds+" s to lift a "+kind+", then flies to its nest and back",()=>{
  const e=alone(), target=prey(new V(0,7.13,2),kind);
  for(let i=0;i<1800 && !e.clutching;i++) e.step(1/60,target);
  let held=0;
  while(e.clutching && held<10) { e.step(1/60,target); held+=1/60; }
  assert.equal(e.phase,"carry");
  assert.ok(Math.abs(held-seconds)<.1);
  let y=e.p.y;
  for(let i=0;i<1200 && e.phase==="carry";i++) { e.step(1/60); if(e.phase==="carry") { assert.ok(e.p.y>=y-1e-6); y=e.p.y; } }
  assert.equal(e.phase,"nest");
  for(let i=0;i<26*60;i++) e.step(1/60);
  assert.equal(e.phase,"standoff");
  assert.ok(!e.catch && e.p.length()<100);
});

test("guarded targets are left alone, and the nearest of the rest is chosen",()=>{
  const e=alone(), near={}, far={};
  const list=[{...prey(new V(4,7.13,0),"player",near)[0],guarded:true},...prey(new V(-4,7.13,0),"person",far)];
  for(let i=0;i<1800 && !e.clutching;i++) e.step(1/60,list);
  assert.equal(e.catch.victim,far);
});

test("an eagle catches and keeps hold of people aboard a moving truck",()=>{
  const {step,eagle}=single(new Scene()), road=new Matrix4().makeTranslation(0,0,8/60);
  alone(eagle);
  for(let i=0;i<900 && !eagle.clutching;i++) step(1/60,roof,road);
  assert.ok(eagle.clutching);
  for(let i=0;i<120;i++) step(1/60,roof,road);
  assert.ok(eagle.clutching && eagle.p.distanceTo(eagle.goal)<1);
});

test("an eagle carries its catch clear of the hull while the truck drives on",()=>{
  for(const [x,y,z] of [[3,0,-8],[0,7.13,2],[-6,-1.9,2],[0,3.8,8]]) {
    const {step,eagle}=single(new Scene()), road=new Matrix4().makeTranslation(0,0,25/60);
    const feet=new V(x,y,z), target=prey(feet,"person");
    Object.assign(eagle,{phase:"grip",time:3.4,catch:target[0]});
    eagle.p.copy(feet).add(new V(0,2.35,0));
    eagle.goal.copy(eagle.p);
    eagle.v.set(0,0,1);
    for(let i=0;i<900 && eagle.phase!=="nest";i++) {
      const before=eagle.p.clone();
      step(1/60,target,road);
      if(eagle.phase==="carry") assert.ok(clearFlight(before,eagle.p),x+","+y+","+z+" at "+eagle.p.toArray());
    }
    assert.equal(eagle.phase,"nest");
  }
});

test("crows mob the nearest player, and say whom they pecked",()=>{
  const sky=single(new Scene()), {eagle}=sky, other={};
  until(sky,()=>eagle.phase==="circle",roof);
  // The eagle circles, so hold it over the second player.
  const list=[...prey(new V(0,7.13,-6)),...prey(new V(0,7.13,6),"player",other)];
  const seen=new Set();
  for(let i=0;i<1800;i++) {
    eagle.p.set(0,20,12);
    const event=sky.step(1/60,list);
    if(event==="peck") for(const p of sky.pecked) seen.add(p);
    else if(!event) assert.equal(sky.pecked.size,0);
  }
  assert.ok(seen.has(other) && !seen.has(player));
});
