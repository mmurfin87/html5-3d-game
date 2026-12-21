import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Vector3} from "three";
import {dischargePaths,lightning} from "../src/lightning.ts";

const start=new Vector3(-16,95,0), end=new Vector3(14,0,0);

test("lightning keeps its exact contacts and repeatable branching",()=>{
  const paths=dischargePaths(start,end,12);
  assert.deepEqual(paths.trunk.slice(0,3),start.toArray());
  assert.deepEqual(paths.trunk.slice(-3),end.toArray());
  assert.deepEqual(dischargePaths(start,end,12),paths);
  assert.notDeepEqual(dischargePaths(start,end,13).forks,paths.forks);
});

test("impact follows road travel and reduced motion suppresses both bolt and light",()=>{
  const scene=new Scene(), effect=lightning(scene);
  const group=scene.children.find(child=>child.isGroup);
  const light=scene.children.find(child=>child.isPointLight);
  effect.strike(start,end,12,1,100);
  effect.update(1,109,false);
  assert.equal(group.position.z,5);
  assert.equal(light.position.z,5);
  assert.ok(group.visible && light.intensity>0);
  for(const [flash,reduced] of [[1,true],[0,false]]){
    effect.update(flash,109,reduced);
    assert.equal(group.visible,false);
    assert.equal(light.intensity,0);
  }
});

import {boltField} from "../src/hazards.ts";
import {Weather,boltLimit} from "../src/weather.ts";
import {strikeDistance,strikePan} from "../src/thunder.ts";

test("overlapping lab strikes have independent lights, arrival distances and stereo positions",()=>{
  const scene=new Scene(), render=boltField(scene), w=new Weather();
  const lights=()=>scene.children.filter(o=>o.isPointLight && o.intensity>0);
  const left=w.strikeAt(-10,0,100);
  w.step(.25,1,0,12,180);
  const right=w.strikeAt(10,0,100);
  assert.deepEqual(render(w.bolts,180,false),[left,right]);
  assert.deepEqual(render(w.bolts,180,false),[]);
  assert.deepEqual(lights().map(l=>l.position.x),[-10,10]);
  assert.ok(lights()[0].intensity<lights()[1].intensity);
  const ear={x:-5,y:-4.4,z:0,rightX:1,rightZ:0};
  assert.equal(strikeDistance(ear,left,180),9);
  assert.equal(strikeDistance(ear,right,180),27);
  assert.equal(strikePan(ear,left,180),-1);
  assert.equal(strikePan(ear,right,180),1);
  w.step(.4,1,0,12,180);
  assert.deepEqual(render(w.bolts,180,false),[]);
  assert.deepEqual(lights().map(l=>l.position.x),[10]);
  render(w.bolts,180,true);
  assert.equal(lights().length,0);
});

test("rapid bursts recycle the oldest channel without replaying the others",()=>{
  const scene=new Scene(), render=boltField(scene), w=new Weather();
  for(let i=0;i<boltLimit+5;i++) {
    const e=w.strikeAt(i,0,0);
    assert.deepEqual(render(w.bolts,0,false),[e]);
  }
  assert.equal(w.bolts.length,boltLimit);
  assert.equal(scene.children.filter(o=>o.isPointLight).length,boltLimit);
  w.step(.7,1,0,12);
  assert.deepEqual(w.bolts,[]);
});
