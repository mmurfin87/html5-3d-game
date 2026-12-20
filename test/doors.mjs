import { test } from "node:test";
import assert from "node:assert/strict";
import { CabDoors } from "../src/doors.ts";

test("every exit is locally reachable and refuses approach from either side when locked", () => {
  const doors = new CabDoors();
  assert.equal(new Set(doors.leaves.map(d => d.name)).size, 13);
  for (const door of doors.leaves) {
    for (const side of [-1, 1]) {
      const {x,z,deck,axis} = door;
      const p = {x,z,deck};
      p[axis] += side * .25;
      assert.equal(doors.nearest(p), door);
      door.locked = true;
      const approach = () => doors.step(p, axis === "x" ? -side : 0, axis === "z" ? -side : 0, .2);
      approach();
      assert.equal(door.open, 0, door.name);
      assert.ok(doors.blocks(x,z,.2,deck));
      door.locked = false;
      approach();
      assert.equal(door.open, 1);
      assert.ok(!doors.blocks(x,z,.2,deck));
      door.locked = true;
      doors.step({x,z,deck},0,0,1);
      assert.equal(door.open, 1);
      doors.step({x:0,z:0,deck:1},0,0,1);
      assert.equal(door.open, 0);
    }
  }
});
