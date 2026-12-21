import { tools, validateLayout } from "../src/layout.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { pillows, pillowAt, nearbySofa } from "../src/lounge.ts";
import { fitsFloor, tile, setLayout } from "../src/ship.ts";
import { Pack } from "../src/dogs.ts";
import { key } from "../src/dogRoutes.ts";

test("Each pillow leaves both sofa seats accessible", () => {
  assert.deepEqual(
    pillows.map((p) => p.deck),
    [0, 1, 2],
  );
  for (const pad of pillows) {
    assert.equal(pillowAt(pad), pad);
    const seat = nearbySofa(pad);
    assert.equal(seat.pitch > 0.8, pad.deck === 2);
    for (const x of [seat.x - 0.5, seat.x + 0.5]) {
      const front = { ...pad, x };
      assert.ok(fitsFloor(front));
      assert.equal(tile(pad.deck, x, seat.z), "sofa");
      assert.deepEqual(nearbySofa(front), seat);
    }
  }
});
test("Tired dogs can choose each pillow for rest", () => {
  for (const pad of pillows) {
    const pack = new Pack();
    assert.equal(pack.map.beds.size, 3);
    Object.assign(pack.dogs[0], pad, {
      anchor: key(pad),
      energy: 0,
      social: 0,
      explore: 0,
    });
    for (let i = 0; i < 30; i++) pack.step(1 / 60, { deck: 1, x: 0, z: 0 }, 1);
    assert.equal(pack.tasks[0].action, "Rest");
    assert.equal(pack.tasks[0].target, key(pad));
  }
});
test("Building over a pillow removes the resting spot", (t) => {
  t.after(() => setLayout({}));
  setLayout({ "0,-2,6": "locker" });
  assert.equal(pillowAt(pillows[0]), undefined);
  assert.equal(new Pack().map.beds.size, 2);
});

test("Editor dog beds are walkable and replaceable on the same deck", (t) => {
  t.after(() => setLayout({}));
  assert.equal(tools.pillow, "Dog bed");
  const plan = { "0,-2,6": "floor", "1,-1,0": "pillow", "1,1,0": "pillow" };
  validateLayout(plan);
  setLayout(JSON.parse(JSON.stringify(plan)));
  const pack = new Pack();
  assert.equal(pillowAt(pillows[0]), undefined);
  for (const x of [-1, 1]) {
    const pad = { deck: 1, x, z: 0 };
    assert.ok(fitsFloor(pad));
    assert.deepEqual(pillowAt(pad), pad);
    assert.ok(pack.map.beds.has(pack.map.cells.get(key(pad))));
  }
  assert.equal(pack.map.beds.size, 4);
});
