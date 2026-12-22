import test from "node:test";
import assert from "node:assert/strict";
import { push, drive } from "../src/touch.ts";
import { Walker } from "../src/ship.ts";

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
    const walker=new Walker({x:0,z:0,deck:0});
    walker.effort=effort;
    walker.step(0,1,.05);
    return walker.p.z;
  };
  assert.ok(Math.abs(distance(.5)-distance(1)/2)<1e-9 && distance(1)>0);
});
test("a wavering thumb keeps its direction through the catwalk camera turn", () => {
  const walk=waver=>{
    const walker=new Walker({x:-3.8,z:0,deck:0});
    for(let i=0;i<40;i++){
      const a=waver*Math.sin(i);
      walker.step(-Math.cos(a),Math.sin(a),.05);
    }
    return walker.p;
  };
  const steady=walk(0), wavering=walk(.2);
  assert.ok(Math.abs(steady.x)>=4.5,"reaches the catwalk");
  assert.ok(Math.abs(wavering.x-steady.x)<.2 && Math.abs(wavering.z-steady.z)<.4);
  // A deliberate turn adopts the rail-aligned controls.
  const walker=new Walker({x:-5,z:1.5,deck:0});
  walker.step(0,1,.05);
  const z=walker.p.z;
  walker.step(1,0,.05);
  assert.notEqual(walker.p.z,z);
});
