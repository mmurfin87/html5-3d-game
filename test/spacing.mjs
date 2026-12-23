import test from "node:test";
import assert from "node:assert/strict";
import {Scene} from "three";
import {horde} from "../src/horde.ts";
import {CabDoors} from "../src/doors.ts";
import {Struggle} from "../src/struggle.ts";
import {wallBlocked} from "../src/walls.ts";
import {Structure, homeship, tile} from "../src/ship.ts";
import { stepDoors } from "./support/walk.mjs";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());
const random = Math.random;
test.beforeEach(() => {
  let seed = 5;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
});
test.after(() => { Math.random = random; });

// Twelve start in pairs, each pair on exactly the same spot.
for (const [name, target, auto, seconds, onRoad] of [
  ["on the ceiling, around someone out of reach", {deck: 0, x: 0, z: 0, guarded: true}, true, 40],
  ["on a sealed hull", {deck: 0, x: 0, z: 0, guarded: true}, false, 30],
  ["on the roof", {deck: 3, x: 0, z: 1, guarded: true}, false, 40],
  ["on the road", {deck: -2, x: 13, z: 0, guarded: true}, false, 20, true],
  ["leaping at someone on a gangway", {deck: 0, x: 5, z: 2}, false, 20],
]) test("a swarm keeps its distance " + name, () => {
  const doors = new CabDoors(structure), grip = new Struggle(), free = !target.guarded;
  doors.setAuto(auto);
  const h = horde(new Scene(), structure, [-4, 0, 4].flatMap(z => [-7, 7].map(x => ({x, z, heading: 0, count: 2, skitter: true}))));
  let overlaps = 0, frames = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (free) target.guarded = grip.active || grip.cooldown > 0;
    stepDoors(doors, {deck: -2, x: 0, z: -13}, 0, 0, 1 / 60);
    h.step(1 / 60, 0, false, undefined, undefined, undefined, people(onRoad ? target : undefined, onRoad ? undefined : target), 0, doors);
    if (free) grip.step(1 / 60, h.voices, true);
    if (i < 60) continue;
    frames++;
    const settled = h.voices.filter(a => !a.grabbed && !a.leap && !a.pounce);
    for (const [j, a] of settled.entries()) {
      for (const b of settled.slice(0, j)) if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .5) overlaps++;
      if (!a.aboard || a.climbing || a.transit.length || a.deck < 0) continue;
      // Nobody is shoved into a wall.
      assert.notEqual(tile(a.deck, Math.round(a.x), Math.round(a.z), structure.plan), "wall");
      assert.ok(!wallBlocked(a, 0, structure.plan));
    }
  }
  assert.ok(overlaps / frames < .4, "overlapping pairs: " + (overlaps / frames).toFixed(2));
});
