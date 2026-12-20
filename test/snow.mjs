import {test} from "node:test";
import assert from "node:assert/strict";
import {newSnow, surfaces, snowStep} from "../src/snow.ts";
import {Weather} from "../src/weather.ts";

const calm = {
  type:"Snow",mm:12,ground:-10,irradiance:0,gust:1,
  surface:{temperature:-10,east:0,forward:0}
};
const at = name=>surfaces.findIndex(s=>s.name===name);

test("glass, exposed decks, ground and eight individual sections retain deposits",()=>{
  const snow=newSnow();
  for(let i=0;i<100;i++) snowStep(snow,calm,1);
  assert.equal(surfaces.filter(s=>s.kind==="glass").length,20);
  assert.equal(surfaces.filter(s=>s.kind==="panel").length,8);
  assert.ok(snow.every(s=>s.mass>0 && s.depth>0));
  assert.ok(snow[at("Port glass 3")].mass<snow[at("Ground")].mass);
  const prior=structuredClone(snow);
  snowStep(snow,{...calm,mm:0},1);
  snow.forEach((s,i)=>{
    assert.equal(s.mass,prior[i].mass);
    assert.ok(s.depth<prior[i].depth);
  });
});

test("nested sections shelter lower faces and shelter varies with extension",()=>{
  const snow=newSnow();
  snowStep(snow,calm,0);
  const top=snow[at("Port solar 1")],lower=snow[at("Port solar 4")];
  assert.ok(top.mass>0);
  assert.equal(lower.mass,0);
  snowStep(snow,calm,.4);
  assert.ok(lower.mass>0 && lower.mass<top.mass/2);
  const before=lower.mass;
  snowStep(snow,calm,1);
  assert.ok(lower.mass>before);
  snowStep(snow,{...calm,mm:0},0);
  assert.ok(lower.mass>before);
});

test("wind moves powder leeward, sunshine and warm air melt it",()=>{
  const snow=newSnow();
  for(let i=0;i<50;i++) snowStep(snow,calm,1);
  const a=snow[at("Port glass 1")], b=snow[at("Starboard glass 1")];
  const mass=a.mass+b.mass;
  snowStep(snow,{...calm,mm:0,surface:{...calm.surface,east:90}},1);
  assert.ok(a.mass<b.mass && a.mass+b.mass<mass);
  const shade=structuredClone(snow);
  const mild={...calm,mm:0,surface:{...calm.surface,temperature:0}};
  for(let i=0;i<40;i++) {
    snowStep(shade,mild,1);
    snowStep(snow,{...mild,irradiance:950},1);
  }
  assert.ok(a.mass<shade[at("Port glass 1")].mass);
  const warm={...mild,ground:20,surface:{...mild.surface,temperature:20}};
  for(let i=0;i<200;i++) snowStep(snow,warm,1);
  assert.ok(snow.every(d=>!d.mass && !d.depth));
});

test("blizzard deposits agree across clock rates, survive scrubbing and pause with climate",()=>{
  const a=new Weather(), b=new Weather();
  for(const w of [a,b]){
    w.seed=w.stormSeed=123;
    w.trigger("Blizzard",0,0);
  }
  a.step(60,1,1,12,0,1);
  for(let i=0;i<60;i++) b.step(.125,8,1,12,0,1);
  assert.deepEqual(a.snow,b.snow);
  assert.ok(a.snow[0].depth>.03);
  b.seek(600,12,0);
  b.step(10,1,0,12,0,1);
  assert.deepEqual(a.snow,b.snow);
});

import { Walker, midpoint } from "../src/ship.ts";
import { footing, snowPace } from "../src/snow.ts";

test("deposits keep growing through the walking limit and thaw reopens the route",()=>{
  const snow=newSnow(), roof=snow[at("Roof gangway")];
  const w=new Walker({deck:3,x:0,z:0});
  const step=()=>w.step(0,1,.1,true,true,{east:0,forward:-110},snow);
  const heavy={...calm,mm:30};
  for(let i=0;i<500;i++) snowStep(snow,heavy,0);
  assert.ok(roof.depth>1);
  const before=roof.depth;
  snowStep(snow,heavy,0);
  assert.ok(roof.depth>before);
  step();
  assert.equal(w.p.z,0);
  assert.ok(w.snowBlocked && !w.running && w.stamina===1);
  const thaw={...calm,mm:0,ground:20,surface:{...calm.surface,temperature:20}};
  for(let i=0;i<600;i++) snowStep(snow,thaw,0);
  step();
  assert.ok(!w.snowBlocked && w.p.z>0);
});

test("walking and running slow progressively only on the affected surface",()=>{
  const snow=newSnow();
  for(const run of [false,true]){
    for(const depth of [0,.05,.25,.5,.99,1,2]){
      snow[at("Roof gangway")].depth=depth;
      const w=new Walker({deck:3,x:0,z:0});
      w.step(0,1,.1,true,run,undefined,snow);
      assert.ok(Math.abs(w.p.z-.29*(run?1.7:1)*snowPace(depth))<1e-8);
    }
  }
  assert.equal(snowPace(.05),1);
  assert.ok(snowPace(.25)>snowPace(.5) && snowPace(.5)>snowPace(.99));
  assert.equal(snowPace(1),0);
  snow[at("Port catwalk")].depth=1;
  assert.equal(footing(snow,{deck:0,x:-5,z:0}),1);
  assert.equal(footing(snow,{deck:0,x:5,z:0}),0);
  assert.equal(footing(snow,{deck:2,x:0,z:0}),0);
});

test("a buried patio blocks entry from the cab and the stairs",()=>{
  const snow=newSnow();
  snow[at("Patio")].depth=1;
  const cab=new Walker({deck:0,x:0,z:-8});
  const stair=new Walker({...midpoint});
  for(let i=0;i<60;i++){
    cab.step(1,0,1/60,true,true,undefined,snow);
    stair.step(1,0,1/60,true,true,undefined,snow);
  }
  assert.ok(cab.snowBlocked && cab.p.x<.5);
  assert.ok(stair.snowBlocked && !stair.route);
  snow[at("Patio")].depth=0;
  for(let i=0;i<14;i++) stair.step(1,0,1/60,true,false,undefined,snow);
  assert.ok(stair.route);
  snow[at("Patio")].depth=1;
  stair.step(1,0,1/60,true,false,undefined,snow);
  assert.ok(stair.snowBlocked);
  for(let i=0;i<24;i++) stair.step(-1,0,1/60,true,false,undefined,snow);
  assert.equal(stair.p.deck,-1);
});
