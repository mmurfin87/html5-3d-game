import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {elevationGrid} from "../src/relief.ts";
import {mainRoad,branch} from "../src/route.ts";
import {us95} from "../src/beatty.ts";

test("USGS samples align with the Beatty origin and cover both drives",()=>{
  const bytes=readFileSync(new URL("../src/beatty-dem.bin",import.meta.url));
  const {elevation,heights}=elevationGrid(Uint8Array.from(bytes).buffer);
  assert.deepEqual(us95.points[0].slice(1),[-116.7572303,36.855918]);
  assert.equal(elevation(0,0),946);
  assert.ok(heights.every(h=>h>=823 && h<=1911));
  assert.equal(elevation(37.5,-37.5),
    (946+elevation(75,0)+elevation(0,-75)+elevation(75,-75))/4);
  for(const route of [mainRoad,branch]) {
    const path=route.getSpacedPoints(100).map(p=>elevation(p.x*1.8,p.z*1.8));
    assert.ok(Math.max(...path)-Math.min(...path)>10);
    assert.ok(path.every(h=>h>850 && h<1300));
  }
  assert.throws(()=>elevationGrid(new ArrayBuffer(100)),/Incomplete/);
});
