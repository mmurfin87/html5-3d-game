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
