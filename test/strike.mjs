import test from "node:test";
import assert from "node:assert/strict";
import {Weather} from "../src/weather.ts";
import {Ray,Vector3,Scene} from "three";
import {horde} from "../src/horde.ts";
import {discharge} from "../src/severe.ts";

const samples = [0,.9,0];
const strike = discharge({x:54,y:180,radius:100,charge:1},1,180,0,()=>samples.shift());
const at = (x,skitter=false)=>({x,z:0,count:1,heading:0,skitter});
const tick = group => group.step(1/60,0,true,undefined,undefined,undefined,undefined,0,
  undefined,undefined,{distance:100,cars:[],impact() {}});

test("ground blasts scatter a group, with lethal, severing and outer zones",t=>{
  t.mock.method(Math,"random",()=>.5);
  const scene = new Scene();
  const group = horde(scene,[at(30),at(26.5),at(35),at(50)]);
  const [center,left,right,far] = group.voices;
  const event = strike;
  assert.equal(event.target,"Ground");
  for (const target of ["Cloud","Radar mast"]) group.groundStrike({...event,target},100);
  tick(group);
  assert.ok(!center.flight && !scene.children.some(o=>o.isSprite && o.visible));
  group.groundStrike(event,100);
  tick(group);
  assert.ok(scene.children.some(o=>o.isSprite && o.visible));
  assert.ok(center.flight && center.missing && left.missing && !right.missing);
  assert.ok(left.flight.velocity.x<0 && right.flight.velocity.x>0 && !far.flight);
  for(let i=0;i<105;i++) tick(group);
  assert.ok(center.delay && !left.delay && !right.delay && !left.flight && !right.flight);
  assert.ok(!scene.children.some(o=>o.isSprite && o.visible));
});

for (const skitter of [false,true]) test("rocks hit a "+(skitter?"skitter":"zombie")+" beyond the blast",t=>{
  t.mock.method(Math,"random",()=>.5);
  const group = horde(new Scene(),[at(39,skitter)]);
  group.voices[0].speed = 0;
  group.groundStrike(strike,100);
  assert.ok(!group.voices[0].flight);
  for(let i=0;i<38;i++) tick(group);
  assert.match(group.status,/KILLS 1 .*FLYING DEBRIS/);
});

test("lab clicks use the road position and reject sky and distant horizon",()=>{
  const group = horde(new Scene(),[]);
  const ray = new Ray(new Vector3(-12,10,24),new Vector3(0,-1,0));
  const target = group.strikeTarget(ray);
  assert.deepEqual(target,{x:-12,z:24});
  const w = new Weather();
  const event = w.strikeAt(target.x,target.z,100);
  assert.equal(event.x,-12*1.8);
  assert.equal(event.y,76*1.8);
  assert.equal(w.visibleStrike,event);
  assert.equal(w.flash,1);
  w.flash = 0;
  assert.notEqual(w.strikeAt(-12,24,100),event);
  assert.equal(w.flash,0);
  assert.equal(w.boltPower,1);
  ray.direction.y = 1;
  assert.equal(group.strikeTarget(ray),undefined);
  ray.direction.set(0,-.01,1).normalize();
  assert.equal(group.strikeTarget(ray),undefined);
});

for (const skitter of [false,true]) test("clicking a "+(skitter?"skitter":"zombie")+" targets its feet",()=>{
  const group = horde(new Scene(),[at(30,skitter)]);
  const a = group.voices[0];
  const ray = new Ray(a.centers[0].clone().add(new Vector3(0,0,12)),new Vector3(0,0,-1));
  const target = group.strikeTarget(ray);
  assert.deepEqual(target,{x:a.x,z:a.z});
  assert.equal(a.wounded,false);
  group.groundStrike(new Weather().strikeAt(target.x,target.z,100),100);
  assert.equal(a.flight.lightning,"fatal");
});
