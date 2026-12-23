import { test } from "node:test";
import assert from "node:assert/strict";
import { WalkControls } from "../src/walkControls.ts";
import { Structure, Walker, homeship } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";

const structure = new Structure(homeship());
const near = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-9, JSON.stringify([a, b]));
// Walk in vehicle directions, as a server would, with no camera anywhere.
const walk = (w, x, z, ticks) => {
  for (let i = 0; i < ticks; i++) {
    w.approach(x, z);
    w.doors.advance(1 / 60);
    w.step(x, z, 1 / 60);
  }
};

test("the outside camera turns the controls on each walkway", () => {
  for (const side of [-1, 1]) {
    near(new WalkControls().follow(0, 1, side), { x: side, z: 0 });
    near(new WalkControls().follow(1, 0, side), { x: 0, z: -side });
  }
  near(new WalkControls().follow(1, 0, 0), { x: 1, z: 0 });
});
test("a held key keeps its direction through a camera turn until a new press", () => {
  const s = new WalkControls();
  s.follow(1, 0, 0);
  const kept = s.follow(1, 0, 1);
  near(kept, { x: 1, z: 0 });
  assert.ok(kept.held);
  assert.ok(!s.follow(0, 0, 1).held);
  const pressed = s.follow(1, 0, 1);
  near(pressed, { x: 0, z: -1 });
  assert.ok(!pressed.held);
});
test("first person walks where the player looks, even with a key held from outside", () => {
  const s = new WalkControls();
  s.follow(0, -1, 0);
  s.follow(0, -1, 1);
  const { x, z, held } = s.look(0, -1, 0);
  near({ x, z }, { x: 0, z: -1 });
  assert.ok(!held);
  near(s.look(0, -1, Math.PI / 2), { x: -1, z: 0 });
  // Leaving first person adopts the outside camera again.
  near(s.follow(0, -1, 1), { x: -1, z: 0 });
});
for (const side of [-1, 1])
  test("vehicle directions climb the wheel stairs on side " + side, () => {
    const w = new Walker({ deck: 0, x: 5 * side, z: -3 }, new Vehicle(structure));
    // A direction held through the camera turn stays on the walkway.
    w.held = true;
    walk(w, side, 0, 60);
    assert.deepEqual(w.p, { deck: 0, x: 5 * side, z: -3 });
    w.held = false;
    walk(w, side, 0, 55);
    assert.deepEqual([w.p.deck, w.p.x], [-1, 7 * side]);
    walk(w, 0, 1, 20);
    assert.ok(w.p.z > -2.5);
    walk(w, 0, -1, 20);
    walk(w, -side, 0, 60);
    assert.equal(w.p.deck, 0);
  });
