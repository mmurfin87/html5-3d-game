import test from "node:test";
import assert from "node:assert/strict";
import {
  newFlock,
  settle,
  startle,
  stepFlock,
  validFlock,
  names,
  penIntact,
} from "../src/chickens.ts";
import { pens } from "../src/pen.ts";
import { validateLayout } from "../src/layout.ts";
import { fitsFloor, Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

function run(f, seconds, night = false) {
  const run = pens(structure.plan)[0];
  for (let i = 0; i < seconds * 30; i++) stepFlock(f, 1 / 30, night, run);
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

// Without the factory pen, or the two starboard beds along the stern.
const cleared = Object.fromEntries([
  ...[2, 3].flatMap((x) => [2, 3, 4].map((z) => ["2," + x + "," + z, "floor"])),
  ...[2, 4].flatMap((x) => [6, 7].map((z) => ["1," + x + "," + z, "floor"])),
]);

test("Pen tiles merge across edges and clear individually", (t) => {
  t.after(() => structure.install({}));
  assert.equal(pens(structure.plan)[0].cells.length, 6);
  structure.install({ "2,2,3": "floor" });
  assert.equal(pens(structure.plan)[0].cells.length, 5);
  structure.install(cleared);
  assert.ok(!penIntact(structure.plan));
  const single = { ...cleared, "1,3,5": "pen" };
  validateLayout(single);
  structure.install(single);
  assert.equal(pens(structure.plan)[0].deck, 1);
  assert.equal(pens(structure.plan)[0].cells.length, 1);
  assert.equal(fitsFloor({ deck: 1, x: 3, z: 5 }, structure.plan), false);
  structure.install({ ...single, "1,4,6": "pen" });
  assert.equal(pens(structure.plan).length, 2);
  structure.install({ ...single, "1,4,6": "pen", "1,4,5": "pen" });
  assert.equal(pens(structure.plan)[0].cells.length, 3);
});

test("Flock follows a bent pen without crossing a fence, even after a resize", (t) => {
  t.after(() => structure.install({}));
  const f = newFlock();
  for (const plan of [
    {
      ...cleared,
      "1,3,5": "pen",
      "1,4,5": "pen",
      "1,4,6": "pen",
      "1,4,7": "pen",
    },
    { ...cleared, "1,4,6": "pen" },
  ]) {
    validateLayout(plan);
    structure.install(plan);
    const run = pens(structure.plan)[0];
    settle(f, run);
    for (let i = 0; i < 9000; i++) {
      stepFlock(f, 1 / 30, false, run);
      for (const b of f.birds)
        assert.ok(run.inside(b), JSON.stringify([b.x, b.z]));
    }
    assert.ok(validFlock(f));
    assert.ok(f.birds.length > 3);
  }
});

test("Shells crack once per hatch, awake chicks tweet and scuffles trigger squawks", () => {
  const f = newFlock(),
    events = [];
  for (let i = 0; i < 18000; i++)
    stepFlock(f, 1 / 30, false, pens(structure.plan)[0], (kind) => events.push(kind));
  assert.equal(events.filter((e) => e === "crack").length, f.birds.length - 3);
  assert.ok(events.includes("tweet"));
  assert.ok(events.includes("squawk"));
});

test("Nearby shots startle a bird while distant shots leave the pen quiet", () => {
  const f = newFlock(),
    run = pens(structure.plan)[0],
    events = [];
  const sound = (kind) => events.push(kind);
  startle(f, run, { x: -5, z: -7 }, sound);
  assert.deepEqual(events, []);
  startle(f, run, { x: 2, z: 3 }, sound);
  assert.deepEqual(events, ["squawk"]);
  assert.equal(f.birds[0].action, "Fleeing");
});
