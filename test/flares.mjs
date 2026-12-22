import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {Flares} from "../src/flares.ts";
import {atmosphere} from "../src/sky.ts";
import {horde} from "../src/horde.ts";
import {Weather} from "../src/weather.ts";
import {Structure, homeship} from "../src/ship.ts";

function heavens(t,reduced=false){
  const old=globalThis.matchMedia;
  globalThis.matchMedia=()=>({matches:reduced});
  t.after(()=>globalThis.matchMedia=old);
  const scene=new T.Scene(), flares=new Flares(), draw=atmosphere(scene,false,flares);
  const {bursts}=scene.children.find(o=>o.material?.uniforms).material.uniforms;
  const ambient=scene.children.find(o=>o.isHemisphereLight);
  const camera=new T.PerspectiveCamera();
  return {flares,bursts:bursts.value,ambient,camera,
    render(hour,change={},turn=new T.Quaternion()){
      const w=new Weather();
      Object.assign(w.local,{cloud:0,fog:0,strength:0,type:"Clear"},change);
      w.local.sight=change.sight ?? {metres:30000,veil:0,blowing:0};
      draw(hour,camera,w,0,turn);
    }};
}

test("a burst lights the sky towards it, then fades",t=>{
  const s=heavens(t);
  s.camera.position.set(5,2,0);
  s.render(0);
  const calm=s.ambient.intensity;
  s.flares.ignite(new T.Vector3(5,2,-30));
  s.render(0);
  assert.ok(s.bursts[0].w>.9);
  assert.ok(new T.Vector3().copy(s.bursts[0]).distanceTo(new T.Vector3(0,0,-1))<1e-6);
  assert.ok(s.ambient.intensity>calm);
  assert.ok(s.ambient.color.r>s.ambient.color.b);
  // The dome turns with the road, so the glow has to stay on the explosion.
  const turn=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),1);
  s.render(0,{},turn);
  assert.ok(new T.Vector3().copy(s.bursts[0]).applyQuaternion(turn).distanceTo(new T.Vector3(0,0,-1))<1e-6);
  for(let i=0;i<180;i++) s.flares.step(1/60);
  s.render(0);
  assert.equal(s.bursts[0].w,0);
  assert.equal(s.ambient.intensity,calm);
});

test("the glow is strong in fog and at night, faint on a clear day, and off for reduced motion",t=>{
  const s=heavens(t);
  s.flares.ignite(new T.Vector3(0,20,0));
  const power=(...a)=>(s.render(...a),s.bursts[0].w);
  assert.ok(power(0)>.9);
  assert.ok(power(12,{sight:{metres:40,veil:.6,blowing:0}})>.9);
  assert.ok(power(12)<.2);
  const calm=heavens(t,true);
  calm.flares.ignite(new T.Vector3(0,20,0));
  calm.render(0);
  assert.equal(calm.bursts[0].w,0);
});

test("steady flak merges into one glow and reuses the dimmest burst",()=>{
  const f=new Flares();
  let low=1;
  for(let i=0;i<300;i++){
    if(i%29===0) f.ignite(new T.Vector3(i,0,0));
    f.step(1/60);
    if(i>29) low=Math.min(low,f.glow);
    assert.ok(f.glow<=1);
  }
  assert.ok(low>.3);
  assert.ok(f.bursts.some(b=>b.p.x===290));
  f.clear();
  assert.equal(f.glow,0);
});

test("explosions of every shell pass through the horde and light the sky",()=>{
  const flares=new Flares();
  const targets=horde(new T.Scene(),new Structure(homeship()),[],undefined,undefined,undefined,flares);
  targets.hit(new T.Vector3(0,30,0),new T.Vector3(0,40,0));
  assert.equal(flares.glow,0);
  targets.blast(new T.Vector3(0,30,0),5);
  assert.equal(flares.glow,1);
});
