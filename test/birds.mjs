import test from "node:test";
import assert from "node:assert/strict";
import {Scene, Vector3 as V} from "three";
import {birds, Eagle, steer, clearFlight} from "../src/birds.ts";
import {horde} from "../src/horde.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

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

for (const mode of ["stay","dodge","shelter"]) test("eagle dive - "+mode,()=>{
  const e=new Eagle();
  let feet=new V(8,-4.39,0);
  const events=[];
  for(let i=0;i<480;i++){
    const event=e.step(1/60,feet);
    if(event) events.push(event);
    if(event==="call"){
      if(mode==="dodge") feet.z+=3;
      if(mode==="shelter") feet=undefined;
    }
  }
  assert.deepEqual(events,mode==="stay"?["call","scratch"]:["call"]);
});

test("hull blocks strikes and the eagle circles while sheltered",()=>{
  const e=new Eagle();
  for(let i=0;i<900;i++) assert.equal(e.step(1/60),undefined);
  assert.equal(e.phase,"circle");
  assert.equal(clearFlight(new V(14,12,0),new V(0,-2,0)),false);
});

test("shooting down an eagle cancels the attack and counts one kill",()=>{
  const scene=new Scene(), {step,eagle}=birds(scene);
  const enemies=horde(scene, structure,[],undefined,eagle);
  const feet=new V(0,7.13,0);
  for(let i=0;i<600 && eagle.phase!=="dive";i++) step(1/60,feet);
  assert.equal(eagle.phase,"dive");
  for (const bird of eagle.flock) bird.gone=10; // Isolate the eagle hitbox.
  const start=feet.clone().add(new V(0,1,0));
  for(let i=0;i<4;i++) assert.ok(enemies.hit(start,eagle.p));
  assert.equal(eagle.hp,2);
  for(let i=0;i<2;i++) assert.ok(enemies.hit(start,eagle.p));
  assert.equal(eagle.hp,0);
  assert.match(enemies.status,/KILLS 1 · EAGLE DOWN/);
  for(let i=0;i<180;i++) assert.equal(step(1/60,feet),undefined);
});

test("dead eagles land and remain in the world after the next eagle arrives",()=>{
  const e=new Eagle();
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
  for(let i=0;i<3300;i++) e.step(1/60);
  assert.equal(e.hp,6);
  assert.deepEqual(e.remains[0].p,landed);
});

test("an eagle provokes the flock, gunfire alone never does",()=>{
  const scene=new Scene(), {step,eagle}=birds(scene);
  const targets=horde(scene, structure,[],undefined,eagle);
  const feet=new V(0,7.13,2);
  const first=eagle.flock[0];
  eagle.p.set(65,18,0);
  assert.ok(targets.hit(first.p.clone().add(new V(0,2,0)),first.p));
  step(1/60,feet);
  assert.equal(eagle.angry,false);
  eagle.p.copy(eagle.flock[1].p);
  let pecked=false;
  for(let i=0;i<360;i++) if(step(1/60,feet)==="peck") pecked=true;
  assert.ok(pecked);
  eagle.damage(eagle.maxHp);
  for(let i=0;i<300;i++) assert.notEqual(step(1/60,feet),"peck");
  assert.equal(eagle.angry,false);
});

test("an airburst wounds a healthy eagle and downs nearby flock members",()=>{
  const scene=new Scene(), {eagle}=birds(scene);
  const targets=horde(scene, structure,[],undefined,eagle);
  const at=eagle.flock[0].p;
  eagle.p.copy(at);
  targets.blast(at,5);
  assert.equal(eagle.hp,2);
  targets.blast(at,5);
  assert.equal(eagle.hp,0);
  assert.ok(eagle.flock.filter(b=>b.gone).length>1);
  assert.ok(eagle.flock.some(b=>!b.gone));
});

test("disabling enemies clears encounters, keeps the flock and blocks respawns until re-enabled",()=>{
  const scene=new Scene();
  const sky=birds(scene);
  const {eagle}=sky;
  const enemies=horde(scene, structure,[],undefined,eagle);
  enemies.spawnSkitter();
  eagle.phase="dive";
  eagle.angry=true;
  enemies.setEnemies(false);
  assert.equal(enemies.spawnSkitter(),0);
  assert.equal(enemies.spawnGroup(),0);
  for(let i=0;i<600;i++){
    enemies.step(.1,0);
    assert.equal(sky.step(.1,new V()),undefined);
  }
  assert.equal(enemies.voices.length,0);
  assert.equal(eagle.hp,0);
  assert.equal(eagle.angry,false);
  assert.equal(eagle.flock.length,24);
  enemies.setEnemies(true);
  assert.ok(enemies.voices.length);
  assert.equal(eagle.phase,"circle");
  assert.equal(eagle.hp,6);
  assert.equal(enemies.spawnSkitter(),1);
});
