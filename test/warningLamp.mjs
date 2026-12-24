import {test} from "node:test";
import assert from "node:assert/strict";
import {WarningLamp} from "../src/warningLamp.ts";

// One frame with or without a warning.
const update=(lamp,active,...at)=>{lamp.watch(active);return lamp.glow(...at);};

test("light acknowledgement survives repeated radar hits and resets on all-clear",()=>{
  const lamp=new WarningLamp();
  lamp.clear();
  assert.equal(update(lamp,true,0,false),1);
  assert.ok(update(lamp,true,.5,false)<.1);
  lamp.clear();
  assert.equal(update(lamp,true,12,false),0);
  assert.equal(update(lamp,false,13,false),0);
  assert.equal(update(lamp,true,14,false),1);
});

test("reduced motion keeps the warning steady until cleared",()=>{
  const lamp=new WarningLamp();
  assert.equal(update(lamp,false,0,true),0);
  assert.equal(update(lamp,true,1,true),1);
  assert.equal(update(lamp,true,1.5,true),1);
  lamp.clear();
  assert.equal(update(lamp,true,2,true),0);
});
