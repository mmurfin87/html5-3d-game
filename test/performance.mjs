import {test} from "node:test";
import assert from "node:assert/strict";
import {FrameStats,ticksDue,tickSeconds} from "../src/performance.ts";

test("performance snapshots count rendered intervals, skip pauses and retain rare snow costs",()=>{
  const stats=new FrameStats();
  const frame=t=>stats.record(t,2,4,100,2000);
  frame(0);
  frame(20);
  stats.pause();
  frame(10000);
  stats.groundTrackMs=.75;
  stats.groundPrepMs=.25;
  stats.snowPhysicsMs=1;
  stats.snowTicks=2;
  frame(10020);
  stats.begin();
  const report=stats.snapshot();
  assert.equal(report.fps,50);
  assert.equal(report.perFrame.groundTrackMs.peak,.75);
  assert.equal(report.perFrame.groundPrepMs.mean,.125);
  assert.equal(stats.groundTrackMs,0);
  assert.equal(stats.groundPrepMs,0);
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


test("rounded display timestamps keep one walking tick per 60 Hz frame without drift",()=>{
  for(const hz of [60,120,144]){
    let last=0,carry=0,total=0;
    for(let i=1;i<=hz*10;i++){
      const now=Math.round(i*10000/hz)/10;
      carry+=(now-last)/1000;
      last=now;
      const steps=ticksDue(carry);
      if(hz===60) assert.equal(steps,1);
      total+=steps;
      carry-=steps*tickSeconds;
    }
    assert.equal(total,600);
    assert.ok(Math.abs(carry)<1e-9);
  }
  assert.equal(ticksDue(.15),9);
});
