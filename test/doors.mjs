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
      door.setMode("Locked");
      const approach = () => doors.step(p, axis === "x" ? -side : 0, axis === "z" ? -side : 0, .2);
      approach();
      assert.equal(door.open, 0, door.name);
      assert.ok(doors.blocks(x,z,.2,deck));
      door.setMode("Auto");
      approach();
      assert.equal(door.open, 1);
      assert.ok(!doors.blocks(x,z,.2,deck));
      door.setMode("Locked");
      doors.step({x,z,deck},0,0,1);
      assert.equal(door.open, 1);
      doors.step({x:0,z:0,deck:1},0,0,1);
      assert.equal(door.open, 0);
    }
  }
});

test("the latest individual or group command wins, including after manual operation", () => {
  const doors = new CabDoors();
  const p = {deck: 0, x: -3.2, z: -8};
  const door = doors.nearest(p);
  doors.setAll("Locked");
  door.setMode("Manual");
  doors.step(p, -1, 0, 1);
  assert.equal(door.open, 0);
  assert.ok(doors.leaves.every(d => d === door || d.mode === "Locked"));
  door.toggleManual();
  doors.step(p, 0, 0, 1);
  doors.step(p, 0, 0, 1);
  assert.equal(door.open, 1);
  door.toggleManual();
  doors.step({...p,x:door.x},0,0,1);
  assert.equal(door.open, 1);
  doors.step(p, -1, 0, 1);
  assert.equal(door.open, 0);
  door.toggleManual();
  doors.setAll("Locked");
  door.toggleManual();
  doors.step(p,-1,0,1);
  assert.equal(door.open, 0);
  doors.setAll("Auto");
  doors.step(p,-1,0,1);
  assert.equal(door.open, 1);
  doors.setAll("Manual");
  doors.step(p,-1,0,1);
  assert.equal(door.open, 0);
});
