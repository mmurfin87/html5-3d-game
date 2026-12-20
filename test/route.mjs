import {us95,airportRoad} from "../src/beatty.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {mainRoad,branch,frame,length,repeat,viewAt} from "../src/route.ts";

test("US 95 passes Airport Road and follows the mapped bends",()=>{
  assert.ok(length*1.8>4100 && length*1.8<4400);
  assert.equal(us95.tags.lanes,"2");
  assert.equal(us95.points[15][0],airportRoad.points[0][0]);
  assert.ok(mainRoad.points[15].equals(branch.points[0]));
  assert.ok(mainRoad.getTangentAt(0).angleTo(mainRoad.getTangentAt(.2))>.25);
  for(const t of [.02,.3,.85]) {
    const view=viewAt(length*t);
    assert.ok(mainRoad.getPointAt(t).applyMatrix4(view).length()<1e-7);
    assert.ok(mainRoad.getTangentAt(t).transformDirection(view).z<-.99999);
  }
});
test("adjacent highway copies meet in position and heading in both directions",()=>{
  const start=frame(mainRoad,0), end=frame(mainRoad,1);
  const joined=repeat.clone().multiply(start);
  end.elements.forEach((x,i)=>assert.ok(Math.abs(x-joined.elements[i])<1e-7));
  assert.deepEqual(viewAt(-10),viewAt(length-10));
});
