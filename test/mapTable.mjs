import test from "node:test";
import assert from "node:assert/strict";
import {marker} from "../src/mapTable.ts";
import {mainRoad,length} from "../src/route.ts";

test("Beatty marker follows highway bends and faces forward while backing up",()=>{
  for(const t of [0,.05,.32,.62,.98]) {
    const p=marker(t*length,true);
    const tangent=mainRoad.getTangentAt(t);
    assert.ok(Math.abs(Math.sin(p.heading)-tangent.x)<1e-7);
    assert.ok(Math.abs(Math.cos(p.heading)+tangent.z)<1e-7);
    assert.ok(p.x>=39 && p.x<=473 && p.y>40 && p.y<250);
    const previous=marker((t-1)*length,true);
    assert.ok(Math.hypot(p.x-previous.x,p.y-previous.y,p.heading-previous.heading)<1e-6);
  }
  assert.deepEqual(marker(length,true),marker(0,true));
});
test("straight highway uses a repeating five kilometre strip",()=>{
  assert.equal(marker(2500/1.8,false).x,256);
  assert.equal(marker(-2500/1.8,false).x,256);
  assert.equal(marker(5000/1.8,false).x,40);
});
