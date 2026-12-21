import test from "node:test";
import assert from "node:assert/strict";
import {roads,terrain,planRoute} from "../src/route.ts";

test("Beatty refresh retains the mapped layers and unique save keys",()=>{
  assert.equal(new Set(roads.map(r=>r.key)).size,roads.length);
  for(const kind of ["landuse","natural","parking","waterway"])
    assert.ok(terrain.some(t=>t.kind===kind),kind);
  for(const {kind,points} of terrain) {
    assert.ok(points.length>=2);
    if(kind!=="waterway") assert.ok(points[0].equals(points.at(-1)));
  }
  const state=roads.find(r=>r.way.tags.ref==="SR 374");
  assert.ok(planRoute({road:0,at:0},{road:state.index,at:5}));
});
