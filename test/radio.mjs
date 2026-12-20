import {test} from "node:test";
import assert from "node:assert/strict";
import {spectrum,tune} from "../src/radio.ts";

test("ten channels wrap and remap legacy channel saves",()=>{
  assert.equal(tune(10),10);
  assert.equal(tune(11),1);
  assert.equal(tune(12),2);
  assert.equal(tune(0),10);
});

test("all channels transmit intermittently even when another channel is selected",()=>{
  const frames=Array.from({length:90},(_,i)=>spectrum(i,123,0,0));
  assert.equal(frames[0].length,10);
  for(let i=0;i<10;i++){
    assert.ok(frames.some(f=>f[i].received));
    assert.ok(frames.some(f=>!f[i].received));
  }
});

test("storm charge can mask a beacon and a strong strike masks the entire band",()=>{
  assert.ok(spectrum(1,0,0,0)[0].received);
  assert.ok(!spectrum(1,0,1,0)[0].received);
  assert.ok(spectrum(1,0,0,1.6).every(b=>!b.received && b.level===b.noise));
  assert.ok(spectrum(5,0,0,0)[0].received);
});
