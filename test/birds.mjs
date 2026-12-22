import test from "node:test";
import assert from "node:assert/strict";
import {Scene, Vector3 as V} from "three";
import {birds, Eagle, Eagles, steer, clearFlight} from "../src/birds.ts";
import {horde} from "../src/horde.ts";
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
  const scene=new Scene(), {step,eagles,eagle}=single(scene);
  const enemies=horde(scene, structure,[],undefined,eagles);
  const feet=new V(0,7.13,0);
  for(let i=0;i<600 && eagle.phase!=="dive";i++) step(1/60,feet);
  assert.equal(eagle.phase,"dive");
  for (const bird of eagles.flock) bird.gone=10; // Isolate the eagle hitbox.
  const start=feet.clone().add(new V(0,1,0));
  for(let i=0;i<15;i++) assert.ok(enemies.hit(start,eagle.p));
  assert.equal(eagle.hp,5);
  for(let i=0;i<5;i++) assert.ok(enemies.hit(start,eagle.p));
  assert.equal(eagle.hp,0);
  assert.match(enemies.status,/KILLS 1 · EAGLE DOWN/);
  for(let i=0;i<180;i++) assert.equal(step(1/60,feet),undefined);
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

test("an eagle provokes the flock, gunfire alone never does",()=>{
  const scene=new Scene(), {step,eagles,eagle}=single(scene);
  const targets=horde(scene, structure,[],undefined,eagles);
  const feet=new V(0,7.13,2);
  const first=eagles.flock[0];
  eagle.p.set(65,18,0);
  assert.ok(targets.hit(first.p.clone().add(new V(0,2,0)),first.p));
  step(1/60,feet);
  assert.equal(eagle.angry,false);
  eagle.p.copy(eagles.flock[1].p);
  let pecked=false;
  for(let i=0;i<360;i++) if(step(1/60,feet)==="peck") pecked=true;
  assert.ok(pecked);
  eagle.damage(eagle.maxHp);
  for(let i=0;i<300;i++) assert.notEqual(step(1/60,feet),"peck");
  assert.equal(eagle.angry,false);
});

test("an airburst wounds a healthy eagle and downs nearby flock members",()=>{
  const scene=new Scene(), {eagles,eagle}=single(scene);
  const targets=horde(scene, structure,[],undefined,eagles);
  const at=eagles.flock[0].p;
  eagle.p.copy(at);
  targets.blast(at,5);
  assert.equal(eagle.hp,16);
  for(let i=0;i<4;i++) targets.blast(at,5);
  assert.equal(eagle.hp,0);
  assert.ok(eagles.flock.filter(b=>b.gone).length>1);
  assert.ok(eagles.flock.some(b=>!b.gone));
});

test("disabling enemies clears encounters, keeps the flock and blocks respawns until re-enabled",()=>{
  const scene=new Scene();
  const sky=single(scene);
  const {eagles,eagle}=sky;
  const enemies=horde(scene, structure,[],undefined,eagles);
  enemies.spawnSkitter();
  eagle.phase="dive";
  eagle.angry=true;
  enemies.setEnemies(false);
  assert.equal(enemies.spawnSkitter(),0);
  assert.equal(enemies.spawnKind("zombies"),0);
  for(let i=0;i<600;i++){
    enemies.step(.1,0);
    assert.equal(sky.step(.1,new V()),undefined);
  }
  assert.equal(enemies.voices.length,0);
  assert.equal(eagles.members.length,0);
  assert.equal(eagles.flock.length,24);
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
  const events=[];
  for(let i=0;i<900;i++) {
    const event=group.step(1/60,new V(0,7.13,0));
    if(event) events.push(event);
  }
  assert.ok(events.filter(e=>e==="scratch").length>=3);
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
