import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { horde } from "../src/horde.ts";
import { obstacle, projectile, touchdown, wind } from "../src/tornadoPhysics.ts";
import { roadHeight } from "../src/exterior.ts";

const storm = { distance: 160, cars: [], impact() {},
  funnel: { x: 54, y: 288, depth: 1, power: 1 } };
function tick(group, weather, dt=1/60) {
  group.step(dt,0,true,undefined,undefined,undefined,undefined,0,undefined,undefined,weather);
}

test("only touchdown captures, with inward and rotating winds outside the core", () => {
  assert.equal(touchdown({...storm,funnel:{...storm.funnel,depth:.9}}),undefined);
  const a = {x:55,z:0,y:roadHeight,yaw:0};
  wind(a,touchdown(storm),.1);
  assert.ok(a.x<55 && a.z>0 && !a.flight);
});

test("a captured zombie orbits, ejects, dies on landing and clears", t => {
  t.mock.method(Math,"random",()=>.05);
  const group = horde(new Scene(),[{x:38,z:0,count:1,heading:0}]);
  const [a] = group.voices;
  for(let i=0;i<60;i++) tick(group,storm);
  assert.ok(a.x<25 && a.y>roadHeight+4 && !a.attacking);
  for(let i=0;i<120;i++) tick(group,storm);
  assert.ok(Math.hypot(a.x-30,a.z)>12 && !a.delay);
  for(let i=0;i<420;i++) tick(group,{...storm,funnel:undefined});
  assert.equal(group.status,"KILLS 1");
  assert.equal(group.voices.length,0);
});

test("an ejected fragment still hits a zombie after the funnel lifts", t => {
  t.mock.method(Math,"random",()=>0);
  const {p,v} = projectile(touchdown(storm),2.399963,0);
  p.addScaledVector(v,.2);
  const group = horde(new Scene(),[]);
  tick(group,storm,1/16);
  group.spawnGroup({x:p.x,z:p.z,count:1,heading:0});
  tick(group,{...storm,funnel:undefined},.25);
  assert.match(group.status,/KILLS 1 .*FLYING DEBRIS/);
});

test("debris strikes the vehicle and tiled roadside geometry", () => {
  const road = {...storm,cars:[{x:14,y:1,z:5,width:1.7,length:3}],distance:163};
  const at = (x,h,z) => obstacle(new Vector3(x,h+roadHeight,z),road);
  assert.equal(at(4,5,0),"vehicle");
  assert.equal(at(4,1,5),"vehicle");
  assert.equal(at(14,.8,8),"wreck");
  assert.equal(at(14,3,-39),"sign");
  assert.equal(at(-11,.5,0),"rail");
  assert.equal(at(14,2,8),undefined);
});

test("high debris can kill a zombie during the lift", t => {
  t.mock.method(Math,"random",()=>.95);
  const group = horde(new Scene(),[{x:38,z:0,count:1,heading:0}]);
  for(let i=0;i<180 && !group.voices[0].delay;i++) tick(group,storm);
  assert.match(group.status,/KILLS 1 .*FLYING DEBRIS/);
  assert.ok(group.voices[0].y>roadHeight+4);
});

test("vehicle strikes trigger impact feedback", t => {
  t.mock.method(Math,"random",()=>.8);
  const group = horde(new Scene(),[]);
  let hits = 0;
  const nearby = {...storm,funnel:{...storm.funnel,x:22},impact(){ hits++; }};
  for(let i=0;i<120;i++) tick(group,nearby);
  assert.ok(hits>0);
});
