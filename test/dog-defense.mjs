import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { Pack } from "../src/dogs.ts";
import { horde } from "../src/horde.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());

function fixture(count = 1) {
  const h = horde(new Scene(), structure, [{ x: 0, z: -6, count, heading: 0 }]);
  const pack = new Pack(new CabDoors(structure));
  for (const z of h.voices)
    Object.assign(z, { x: 0, z: -6, y: 0, climbing: false, aboard: false });
  const alerts = [];
  pack.alert = (i, deck) => alerts.push([i, deck]);
  const player = { x: 0, z: 4, deck: 1, name: "p1" };
  function advance(seconds) {
    for (let i = 0; i < 60 * seconds; i++) {
      pack.step(1 / 60, player, 1, h);
      stepDoors(pack.doors, player, 0, 0, 1 / 60);
    }
  }
  return { h, pack, alerts, advance, a: h.voices[0] };
}
test("Dogs alert once per boarding wave, ignore road and dead enemies, and return to routine", () => {
  const { h, pack, alerts, advance, a } = fixture(3);
  advance(0.5);
  assert.deepEqual(alerts, []);
  for (const z of h.voices) Object.assign(z, { aboard: true, x: 0, z: -6 });
  advance(0.25);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0][1], 0);
  assert.equal(pack.tasks[0].action, "Attack");
  assert.equal(pack.tasks[1].action, "Retreat");
  assert.equal(pack.tasks[2].action, "Retreat");
  advance(0.75);
  assert.ok(pack.dogs[1].x > 2 || Math.abs(pack.dogs[1].z + 6) > 0);
  for (const z of h.voices) z.delay = 2;
  advance(6);
  assert.equal(alerts.length, 1);
  assert.ok(pack.tasks.every((t) => !t.defending));
  a.delay = 0;
  advance(0.25);
  assert.equal(alerts.length, 2);
});
test("A dog pursues a lone intruder, wounds it, then finishes it once", () => {
  const { a, pack, advance, h } = fixture();
  a.aboard = true;
  advance(0.25);
  assert.equal(pack.tasks[2].action, "Attack");
  assert.equal(a.wounded, false);
  advance(0.5);
  assert.equal(a.wounded, true);
  assert.equal(a.delay, 0);
  advance(3);
  assert.ok(a.delay > 0);
  assert.match(h.status, /KILLS 1/);
  assert.ok(pack.tasks.every((t) => !t.defending));
});
test("Fear can change Scout’s decision about the same boarder", () => {
  const { a, pack, advance } = fixture();
  a.aboard = true;
  pack.dogs[2].fear = 1;
  advance(0.25);
  assert.equal(pack.tasks[2].action, "Retreat");
  pack.dogs[2].fear = 0;
  advance(0.25);
  assert.equal(pack.tasks[2].action, "Attack");
});
test("Skitter on the hull is ignored, ceiling triggers alarm, only grounded Skitter takes bites", () => {
  const { a, advance, alerts } = fixture();
  Object.assign(a, { skitter: true, aboard: true, climbing: true });
  advance(0.5);
  assert.equal(alerts.length, 0);
  a.climbing = false;
  a.surface = Math.PI;
  advance(3);
  assert.equal(alerts.length, 1);
  assert.equal(a.wounded, false);
  a.grounded = true;
  a.surface = 0;
  advance(10);
  assert.ok(a.delay > 0);
});
test("Defenders route across decks and cannot bite through closed greenhouse door", () => {
  const { a, pack, advance } = fixture();
  Object.assign(a, { aboard: true, deck: 2, x: 0, z: 8 });
  const door = pack.doors.leaves.find((d) => d.name === "Greenhouse");
  door.setMode("Manual");
  advance(12);
  assert.equal(a.wounded, false);
  door.setMode("Auto");
  advance(24);
  assert.ok(a.delay > 0);
});
test("A moving zombie reaches the top of the front steps, triggers the alarm and can be intercepted", () => {
  const { a, h, pack, alerts } = fixture();
  Object.assign(a, { x: -2, z: -11, climbing: true, atFoot: true, speed: 2 });
  const player = { x: 0, z: 0, deck: 0, name: "p1" };
  for (let i = 0; i < 540 && !a.delay; i++) {
    h.step(
      1 / 60,
      0,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      0,
      player,
      pack.doors,
    );
    pack.step(1 / 60, player, 1, h);
    stepDoors(pack.doors, player, 0, 0, 1 / 60);
    if (!a.aboard) assert.equal(alerts.length, 0);
  }
  assert.equal(alerts.length, 1);
  assert.match(h.status, /KILLS 1/);
});
