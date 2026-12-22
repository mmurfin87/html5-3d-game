import { test } from "node:test";
import assert from "node:assert/strict";
import { CabDoors } from "../src/doors.ts";
import { placement, positionText } from "../src/doorPlan.ts";
import { Structure, homeship } from "../src/ship.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());

test("deck callouts stay on paper and clear of other labels", () => {
  const {leaves} = new CabDoors(structure);
  for (const door of leaves) {
    const {x,y,left,top} = placement(door);
    assert.ok(x > 0 && x < 600 && y > 0 && y < 540);
    assert.ok(left >= 90 && left <= 510 && top >= 30 && top <= 510);
    for (const other of leaves) {
      if (door === other || door.deck !== other.deck) continue;
      const b = placement(other);
      assert.ok(Math.abs(left-b.left) >= 180 || Math.abs(top-b.top) >= 60);
    }
  }
});

test("schematic reports physical travel independently of commanded mode", () => {
  const system = new CabDoors(structure);
  const door = system.leaves[0];
  const step = dt => stepDoors(system, {x:0,z:0,deck:1},0,0,dt);
  door.setMode("Manual");
  door.press();
  assert.equal(positionText(door),"Closed");
  step(.1);
  assert.equal(positionText(door),"Opening");
  step(1);
  system.lockdown();
  assert.equal(positionText(door),"Open");
  step(.1);
  assert.equal(positionText(door),"Closing");
  step(1);
  assert.equal(positionText(door),"Closed");
});
