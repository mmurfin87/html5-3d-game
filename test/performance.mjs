import {test} from "node:test";
import assert from "node:assert/strict";
import {FrameStats} from "../src/performance.ts";

test("performance snapshots count rendered intervals, skip pauses and retain rare snow costs",()=>{
  const stats=new FrameStats();
  const frame=t=>stats.record(t,2,4,100,2000);
  frame(0);
  frame(20);
  stats.pause();
  frame(10000);
  stats.snowPhysicsMs=1;
  stats.snowTicks=2;
  frame(10020);
  stats.begin();
  const report=stats.snapshot();
  assert.equal(report.fps,50);
  assert.equal(report.snowTicks,2);
  assert.equal(report.perFrame.snowPhysicsMs.mean,.5);
  assert.equal(report.perFrame.snowPhysicsMs.peak,1);
  for(let i=1;i<=180;i++) frame(10020+i*10);
  assert.equal(stats.snapshot().frames,180);
  assert.equal(stats.snapshot().snowTicks,0);
  assert.equal(stats.snapshot().fps,100);
  stats.reset();
  assert.equal(stats.snapshot().fps,null);
  assert.equal(stats.snapshot().targets.mobile.minimumSustainedFps,30);
});
