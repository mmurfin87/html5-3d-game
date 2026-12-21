import test from "node:test";
import assert from "node:assert/strict";
import {
  newFlock,
  stepFlock,
  validFlock,
  names,
  penIntact,
} from "../src/chickens.ts";
import { setLayout } from "../src/ship.ts";

function run(f, seconds, night = false) {
  for (let i = 0; i < seconds * 30; i++) stepFlock(f, 1 / 30, night);
}

test("Brooding and growth resume from the same saved frame", () => {
  const f = newFlock();
  run(f, 34);
  assert.equal(f.hen, 0);
  assert.ok(f.brood > 0);
  const copy = JSON.parse(JSON.stringify(f));
  run(copy, 38);
  run(f, 38);
  assert.deepEqual(copy, f);
  assert.equal(f.birds.length, 4);
  assert.equal(f.birds[3].mother, 0);
  assert.ok(f.birds[3].age < 120);
  run(f, 121);
  assert.ok(f.birds[3].age > 120);
});

test("A flock grows through multiple generations, learns company preferences and stays bounded", () => {
  const f = newFlock(),
    actions = new Set();
  for (let i = 0; i < 900; i++) {
    run(f, 1, i % 240 >= 120);
    assert.ok(validFlock(f));
    for (const b of f.birds) actions.add(b.action);
  }
  assert.equal(f.birds.length, names.length);
  assert.ok(f.birds.some((b) => b.mother >= 3));
  assert.ok(f.birds[0].encounters > f.birds[2].encounters);
  assert.ok(f.birds.some((b) => b.affinity.some((v) => v < 0)));
  for (const a of [
    "Sleeping",
    "Roaming",
    "Pecking",
    "Chasing",
    "Fleeing",
    "Brooding",
  ])
    assert.ok(actions.has(a), a);
});

test("Night roosting lasts until daylight and delays laying", () => {
  const f = newFlock();
  run(f, 90, true);
  assert.ok(f.birds.every((b) => b.action === "Sleeping" && b.energy === 1));
  assert.equal(f.hen, -1);
  run(f, 8);
  assert.ok(f.brood > 0);
});

test("Changing the pen footprint suspends the run", (t) => {
  t.after(() => setLayout({}));
  assert.ok(penIntact());
  setLayout({ "2,2,3": "floor" });
  assert.ok(!penIntact());
});
