import test from "node:test";
import assert from "node:assert/strict";
import { push, drive, thumbstick } from "../src/touch.ts";
import { Walker, Structure, homeship } from "../src/ship.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";

const structure = new Structure(homeship());

test("thumbstick ignores a resting thumb and runs past the ring", () => {
  assert.equal(push(4,3,56).amount,0);
  const gentle=push(20,0,56), full=push(56,0,56), beyond=push(70,0,56);
  assert.ok(gentle.effort>.4 && gentle.effort<full.effort && !gentle.run);
  assert.equal(full.effort,1);
  assert.ok(!full.run && beyond.run);
});
test("thumbstick snaps near an axis and keeps diagonals", () => {
  assert.deepEqual([push(5,-50,56).x,push(5,-50,56).y],[0,-1]);
  const p=push(40,-40,56);
  assert.ok(Math.abs(p.x-Math.SQRT1_2)<1e-9 && Math.abs(p.y+Math.SQRT1_2)<1e-9);
});
test("driving reaches full throttle and steering together", () => {
  const {throttle,steering}=drive(push(60,-60,56));
  assert.ok(Math.abs(throttle-1)<1e-9 && Math.abs(steering-1)<1e-9);
  const idle=drive(push(0,0,56));
  assert.deepEqual([idle.throttle,idle.steering],[0,0]);
});
test("partial effort slows the walk", () => {
  const distance=effort=>{
    const walker=new Walker({x:0,z:0,deck:0}, new Vehicle(structure));
    walker.effort=effort;
    stepAlone(walker, 0,1,.05);
    return walker.p.z;
  };
  assert.ok(Math.abs(distance(.5)-distance(1)/2)<1e-9 && distance(1)>0);
});
test("a wavering thumb keeps its direction through the catwalk camera turn", () => {
  const walk=waver=>{
    const walker=new Walker({x:-3.8,z:0,deck:0}, new Vehicle(structure));
    for(let i=0;i<40;i++){
      const a=waver*Math.sin(i);
      stepAlone(walker, -Math.cos(a),Math.sin(a),.05);
    }
    return walker.p;
  };
  const steady=walk(0), wavering=walk(.2);
  assert.ok(Math.abs(steady.x)>=4.5,"reaches the catwalk");
  assert.ok(Math.abs(wavering.x-steady.x)<.2 && Math.abs(wavering.z-steady.z)<.4);
  // A deliberate turn adopts the rail-aligned controls.
  const walker=new Walker({x:-5,z:1.5,deck:0}, new Vehicle(structure));
  stepAlone(walker, 0,1,.05);
  const z=walker.p.z;
  stepAlone(walker, 1,0,.05);
  assert.notEqual(walker.p.z,z);
});

test("the thumbstick passes a quick tap to the control beneath it", t => {
  globalThis.addEventListener ??= () => {};
  const part=()=>({style:{},offsetWidth:112,offsetLeft:0,offsetTop:0});
  const zone=Object.assign(new EventTarget(),{offsetWidth:158,classList:{toggle(){},add(){},remove(){}},
    querySelector:part,setPointerCapture(){},hasPointerCapture:()=>false,
    getBoundingClientRect:()=>({left:0,top:0,width:158})});
  let taps=0, covering=true;
  const stick=thumbstick(zone,()=>{},()=>covering ? ()=>taps++ : undefined);
  const e=(x,ms)=>({pointerId:1,button:0,clientX:x,clientY:50,timeStamp:ms});
  const touch=(dx,ms)=>{
    zone.onpointerdown(e(50,0));
    zone.onpointermove(e(50+dx,ms));
    zone.onpointerup(e(50+dx,ms));
  };
  touch(8,120);
  assert.equal(taps,1);
  touch(40,120);
  touch(0,900);
  zone.onpointerdown(e(50,0));
  zone.onpointercancel(e(50,50));
  covering=false;
  touch(0,100);
  assert.equal(taps,1);
  zone.onpointerdown(e(50,0));
  zone.onpointermove(e(100,50));
  assert.ok(stick.value.amount>0);
  zone.onpointerup(e(100,80));
  assert.equal(stick.value.amount,0);
});
