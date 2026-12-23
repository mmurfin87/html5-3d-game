import test from "node:test";
import assert from "node:assert/strict";
import { Pack } from "../src/dogs.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";

const structure = new Structure(homeship());
const player = { deck: 1, x: 0, z: 3, name: "p1" };
function run(p, seconds) {
  for (let i = 0; i < seconds * 30; i++) p.step(1 / 30, [player], 1);
}
function nearby(z) {
  const p = new Pack(new CabDoors(structure));
  p.time = 11;
  for (const [i, x] of [
    [2, 0],
    [3, -1],
  ]) {
    const anchor = "1:" + x + "," + z;
    Object.assign(p.dogs[i], p.map.cells.get(anchor), {
      anchor,
      energy: 0.85,
      transit: "",
    });
    Object.assign(p.tasks[i], {
      action: "Wander",
      target: "test",
      waypoint: null,
    });
  }
  return p;
}
for (const [z, action] of [
  [0, "Perch"],
  [-3, "Hide"],
]) {
  test("Cat escapes a chase into " + action, () => {
    const p = nearby(z);
    run(p, 0.3);
    assert.equal(p.tasks[2].action, "Chase");
    assert.equal(p.tasks[3].action, "Escape");
    run(p, 2);
    assert.equal(p.tasks[3].action, action);
    assert.notEqual(p.tasks[2].action, "Chase");
    assert.ok(p.tasks[3].shelter);
    assert.ok(p.stats[3].activitySeconds[action] > 0);
    run(p, 7);
    assert.ok(p.tasks[3].shelter);
    run(p, 6);
    assert.equal(p.tasks[3].shelter, null);
    assert.notEqual(p.tasks[3].action, action);
  });
}
test("No pursuit without a refuge", () => {
  const p = nearby(0);
  p.refuges.clear();
  run(p, 0.3);
  assert.notEqual(p.tasks[2].action, "Chase");
});
test("Calling pets ends pursuit", () => {
  const p = nearby(0);
  run(p, 0.3);
  assert.equal(p.tasks[2].action, "Chase");
  p.sound("Call", 1);
  run(p, 0.3);
  for (const i of [2, 3]) assert.equal(p.tasks[i].target, "Call");
});
