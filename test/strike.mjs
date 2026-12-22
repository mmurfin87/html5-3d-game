import test from "node:test";
import assert from "node:assert/strict";
import {Weather} from "../src/weather.ts";
import {roofCamera} from "../src/roofCamera.ts";
import {project} from "../src/weatherProjection.ts";
import {Raycaster,Vector3,Scene,Group,Mesh,BoxGeometry} from "three";
import {horde} from "../src/horde.ts";
import {discharge} from "../src/severe.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

const samples = [0,.9,0];
const strike = discharge({x:54,y:180,radius:100,charge:1},1,180,0,()=>samples.shift());
const at = (x,skitter=false)=>({x,z:0,count:1,heading:0,skitter});
const tick = group => group.step(1/60,0,true,undefined,undefined,undefined,undefined,0,
  undefined,undefined,{distance:100,cars:[],impact() {}});

test("ground blasts scatter a group, with lethal, severing and outer zones",t=>{
  t.mock.method(Math,"random",()=>.5);
  const scene = new Scene();
  const group = horde(scene, structure,[at(30),at(26.5),at(35),at(50)]);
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
  const group = horde(new Scene(), structure,[at(39,skitter)]);
  group.voices[0].speed = 0;
  group.groundStrike(strike,100);
  assert.ok(!group.voices[0].flight);
  for(let i=0;i<38;i++) tick(group);
  assert.match(group.status,/KILLS 1 .*FLYING DEBRIS/);
});

test("lab clicks use the road position and reject sky and distant horizon",()=>{
  const group = horde(new Scene(), structure,[]);
  const picker = new Raycaster(new Vector3(-12,10,24),new Vector3(0,-1,0));
  const target = group.strikeTarget(picker,new Group());
  assert.deepEqual(target,{x:-12,y:-4.4,z:24,name:"Ground"});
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
  picker.ray.direction.y = 1;
  assert.equal(group.strikeTarget(picker,new Group()),undefined);
  picker.ray.direction.set(0,-.01,1).normalize();
  assert.equal(group.strikeTarget(picker,new Group()),undefined);
});

for (const skitter of [false,true]) test("clicking a "+(skitter?"skitter":"zombie")+" blasts the surrounding group",t=>{
  t.mock.method(Math,"random",()=>.5);
  const scene = new Scene();
  const group = horde(scene, structure,[at(30,skitter),at(28),at(35),at(50)]);
  tick(group);
  const a = group.voices[0];
  const picker = new Raycaster(a.centers[0].clone().add(new Vector3(0,0,12)),new Vector3(0,0,-1));
  const target = group.strikeTarget(picker,new Group());
  assert.equal(target.victim,a);
  assert.ok(target.y>-4.39 && target.z>a.z);
  group.strikeVictim(target.victim);
  const [,near,outer,far] = group.voices;
  assert.equal(a.flight.lightning,"fatal");
  assert.equal(near.flight.lightning,"fatal");
  assert.equal(outer.flight.lightning,"survive");
  assert.ok(near.flight.velocity.x<0 && outer.flight.velocity.x>0 && !far.flight);
  tick(group);
  assert.ok(scene.children.some(o=>o.isSprite && o.visible));
  for(let i=0;i<105;i++) tick(group);
  assert.ok(a.delay>0 && near.delay>0);
});

test("a visible PTZ intercepts the strike above the ship and hidden decks are ignored",()=>{
  const group=horde(new Scene(), structure,[]);
  const ship=new Group(),roof=new Group();
  ship.add(roof);
  roofCamera(roof, structure);
  const patio=new Mesh(new BoxGeometry(10,.1,22));
  ship.add(patio);
  ship.updateMatrixWorld();
  const picker=new Raycaster(new Vector3(-.46,12,1),new Vector3(0,-1,0));
  const hit=group.strikeTarget(picker,ship);
  assert.equal(hit.name,"PTZ camera");
  const event=new Weather().strikeAt(hit.x,hit.z,100,hit.y,hit.name);
  assert.ok(project(event.x,event.y,event.altitude,180).distanceTo(new Vector3(-.46,2.653,1))<1e-5);
  roof.visible=false;
  assert.equal(group.strikeTarget(picker,ship).name,"Homeship");
  picker.ray.origin.set(3,12,-9);
  assert.equal(group.strikeTarget(picker,ship).name,"Patio");
});
