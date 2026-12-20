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
