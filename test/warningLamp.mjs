import {test} from "node:test";
import assert from "node:assert/strict";
import {WarningLamp} from "../src/warningLamp.ts";

test("light acknowledgement survives repeated radar hits and resets on all-clear",()=>{
  const lamp=new WarningLamp();
  lamp.clear();
  assert.equal(lamp.update(true,0,false),1);
  assert.ok(lamp.update(true,.5,false)<.1);
  lamp.clear();
  assert.equal(lamp.update(true,12,false),0);
  assert.equal(lamp.update(false,13,false),0);
  assert.equal(lamp.update(true,14,false),1);
});

test("reduced motion keeps the warning steady until cleared",()=>{
  const lamp=new WarningLamp();
  assert.equal(lamp.update(false,0,true),0);
  assert.equal(lamp.update(true,1,true),1);
  assert.equal(lamp.update(true,1.5,true),1);
  lamp.clear();
  assert.equal(lamp.update(true,2,true),0);
});
