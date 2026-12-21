import { test } from "node:test";
import assert from "node:assert/strict";
import { Pack } from "../src/dogs.ts";
import { fitsFloor } from "../src/ship.ts";
const player = { x: -1, z: -6, deck: 0 };
const advance = (pack, seconds, p = player) => {
  for (let i = 0; i < seconds * 60; i++) pack.step(1 / 60, p, 1);
};
test("A call gives a reachable destination and petting rewards the nearest dog once", () => {
  const pack = new Pack();
  pack.sound("Call");
  advance(pack, 0.5);
  assert.equal(pack.tasks[0].action, "Investigate");
  assert.equal(pack.pet({ ...player, deck: 1 }), undefined);
  assert.equal(pack.pet(player), "Willow");
  assert.equal(pack.pet(player), undefined);
  const d = pack.dogs[0];
  assert.ok(d.bonds.Player.affection > 0.5);
  advance(pack, 3);
  assert.deepEqual(d.values["Investigate Call"], { reward: 0.625, count: 1 });
  assert.equal(
    pack.dogs[1].history.some((h) => h.action === "Pet"),
    false,
  );
});
test("Gunfire bursts are one experience with individual responses and habituation", () => {
  const p = new Pack();
  for (let j = 0; j < 5; j++) {
    p.sound("Gunfire", 1, player);
    advance(p, 0.1);
  }
  assert.ok(p.dogs[1].fear > p.dogs[0].fear);
  assert.equal(p.tasks[1].action, "Retreat");
  assert.equal(p.tasks[2].action, "Investigate");
  for (let j = 0; j < 25; j++) {
    p.sound("Gunfire", 1, player);
    advance(p, 0.1);
  }
  advance(p, 5);
  for (const dog of p.dogs) {
    assert.equal(dog.sounds.Gunfire.count, 1);
    assert.ok(dog.sounds.Gunfire.danger < 0.95);
  }
  p.sound("Thunder");
  advance(p, 5);
  assert.equal(p.dogs[0].sounds.Thunder.count, 1);
});
test("Dogs stay on accessible Engineering floor, learn and consolidate at midnight", () => {
  const p = new Pack(),
    actions = new Set();
  for (let frame = 0; frame < 18000; frame++) {
    if (frame % 3600 === 0) p.sound("Call");
    p.step(1 / 60, player, 1);
    p.dogs.forEach((d, i) => {
      assert.ok(fitsFloor({ ...d, deck: 0 }));
      actions.add(p.tasks[i].action);
      assert.ok(d.history.length <= 20);
    });
  }
  for (const a of ["Rest", "Wander", "Approach", "Follow"])
    assert.ok(actions.has(a), a);
  assert.ok(
    p.dogs.some((d) => Object.values(d.places).some((l) => l.comfort > 0.5)),
  );
  assert.ok(p.dogs.every((d) => d.confidence === 0));
  p.step(1 / 60, player, 2);
  assert.ok(p.dogs.some((d) => d.confidence > 0 && d.sociability > 0));
  const saved = JSON.parse(JSON.stringify(p.save()));
  p.reset(saved);
  assert.deepEqual(p.save(), saved);
  p.reset();
  assert.equal(p.dogs[0].history.length, 0);
});
test("Calls outside the interior use the entrance and reserve separate destinations", () => {
  const p = new Pack();
  p.sound("Call");
  advance(p, 5, { deck: 0, x: -5, z: -8 });
  assert.equal(new Set(p.tasks.map((t) => t.goal)).size, 3);
  assert.ok(p.dogs.every((d) => d.z >= -6));
});
