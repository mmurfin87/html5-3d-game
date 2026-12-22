import { test } from "node:test";
import assert from "node:assert/strict";
import { Walker, roofDeck, Structure, homeship } from "../src/ship.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";

const structure = new Structure(homeship());

function runner(z = 0) {
  return new Walker({ x: 0, z, deck: roofDeck }, new Vehicle(structure));
}
function travel(w, frames, direction, run = true) {
  for (let i = 0; i < frames; i++) stepAlone(w, 0, direction, 1 / 60, true, run);
}

test("running spends stamina only while moving and resumes after recovery", () => {
  const w = runner();
  for (const d of [1, -1, 1, -1]) travel(w, 60, d);
  assert.equal(w.stamina, 0);
  assert.ok(w.exhausted);
  const start = w.p.z;
  travel(w, 60, 1);
  assert.ok(Math.abs(w.p.z - start - 2.9) < 1e-8);
  assert.ok(!w.running && w.stamina > 0);
  travel(w, 100, -1);
  assert.ok(w.running && !w.exhausted);
  travel(w, 420, 0);
  assert.equal(w.stamina, 1);
});

test("Shift increases speed, then walking restores stamina after a delay", () => {
  const w = runner();
  travel(w, 60, 1);
  assert.ok(Math.abs(w.p.z - 2.9 * 1.7) < 1e-8);
  assert.ok(Math.abs(w.stamina - 0.75) < 1e-8);
  const level = w.stamina;
  travel(w, 30, -1, false);
  assert.equal(w.stamina, level);
  travel(w, 60, -1, false);
  assert.ok(w.stamina > level);
});

test("blocked movement, idle time and climbing do not drain stamina", () => {
  const w = runner(-7.29);
  travel(w, 120, -1);
  travel(w, 120, 0);
  assert.equal(w.stamina, 1);
  const stairs = new Walker({ deck: 0, x: -4, z: 4 }, new Vehicle(structure));
  travel(stairs, 20, -1);
  assert.ok(stairs.route && !stairs.running);
  assert.equal(stairs.stamina, 1);
});

test("a running stride can enter the switchback without catching on its edge", () => {
  const w = new Walker({ deck: 2, x: -2, z: 8.24 }, new Vehicle(structure));
  travel(w, 20, 1);
  assert.ok(w.route && w.height > 2);
  assert.equal(w.stamina, 1);
});
