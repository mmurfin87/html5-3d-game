import test from "node:test";
import assert from "node:assert/strict";
import {Scene, Vector3 as V} from "three";
import {birds, Eagle, steer, clearFlight} from "../src/birds.ts";
import {horde} from "../src/horde.ts";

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
  const enemies=horde(scene,[],undefined,eagle);
  const feet=new V(0,7.13,0);
  for(let i=0;i<600 && eagle.phase!=="dive";i++) step(1/60,feet);
  assert.equal(eagle.phase,"dive");
  const start=feet.clone().add(new V(0,1,0));
  for(let i=0;i<4;i++) assert.ok(enemies.hit(start,eagle.p));
  assert.equal(eagle.hp,0);
  assert.match(enemies.status,/KILLS 1 · EAGLE DOWN/);
  for(let i=0;i<180;i++) assert.equal(step(1/60,feet),undefined);
});
