import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { nextScream } from "../src/acoustics.ts";
import { roadHeight } from "../src/exterior.ts";
import { everyEnemy } from "../src/enemySettings.ts";
import { horde, zombieScale } from "../src/horde.ts";
import { Obstacles } from "../src/obstacles.ts";
import { Structure, homeship } from "../src/ship.ts";
import { rallyRange, sprintSpeed } from "../src/sprint.ts";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());
const dt = 1 / 60;
const chest = roadHeight + 1.12 * zombieScale;
// One zombie per position, far from the truck unless a test says otherwise.
function fixture(...places) {
  const settings = everyEnemy();
  const h = horde(structure, places.map(([x, z, skitter]) => ({ x, z, skitter, heading: 0, count: 1 })),
    undefined, undefined, settings);
  // No random encounters after the first group.
  settings.zombies.enabled = settings.skitters.enabled = false;
  const crowd = h.voices;
  const run = (seconds, each, options = {}) => {
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      h.step(dt, 0, true, undefined, undefined, undefined, people(options.player, options.deckPlayer), 0, undefined, undefined, undefined, [], options.obstructed);
      each?.();
    }
  };
  // Shoot the torso from a point relative to the zombie.
  const shoot = (a, dx, dz) => {
    const c = a.centers[0];
    assert.ok(h.hit(new Vector3(c.x + dx, c.y, c.z + dz), new Vector3(c.x - dx, c.y, c.z - dz)));
  };
  return { h, crowd, run, shoot };
}

test("a wounded zombie sprints where the shot came from for 20 seconds, past the shooter", () => {
  const { h, crowd: [a], run, shoot } = fixture([-50, 60]);
  shoot(a, 4, 0);
  assert.equal(h.status, "KILLS 0 · HIT");
  assert.ok(a.scream);
  const speed = sprintSpeed(a);
  assert.ok(speed > 1.5 * a.speed);
  run(19.9);
  assert.ok(a.sprint && a.scream);
  assert.ok(Math.abs(a.x + 50 - 19.9 * speed) < 0.5);
  assert.ok(Math.abs(a.z - 60) < 0.01);
  run(0.2);
  assert.ok(!a.sprint);
  run(1.6);
  assert.ok(!a.scream);
});

test("a second injury turns a sprinter and restarts its clock", () => {
  const { crowd: [a], run, shoot } = fixture([0, 60]);
  shoot(a, 4, 0);
  run(5);
  shoot(a, 0, 4);
  const { x, z } = a;
  run(19);
  assert.ok(a.sprint);
  assert.ok(Math.abs(a.x - x) < 0.01 && a.z > z + 50);
});

test("sprinting spreads zombie to zombie, each for one second, without screams", () => {
  // A chain of neighbors, then a gap wider than the rallying range.
  const row = [0, 2, 4, 6, 8, 10 + rallyRange];
  const { crowd, run, shoot } = fixture(...row.map((x) => [x, 60]));
  for (const a of crowd) a.speed = 0.01;
  shoot(crowd[0], 0, 4);
  run(1);
  assert.ok(crowd[1].sprint, "an adjacent zombie joins within a second");
  run(4);
  assert.deepEqual(crowd.map((a) => !!a.sprint), [true, true, true, true, true, false]);
  assert.ok(crowd.slice(1).every((a) => !a.scream));
  assert.ok(crowd.slice(0, 5).every((a) => Math.abs(a.sprint.heading) < 1e-6));
});

test("sprinters past their first second rouse nobody", () => {
  const { crowd: [a, b], run, shoot } = fixture([0, 60], [20, 60]);
  shoot(a, 0, 4);
  run(1.1);
  b.x = a.x + 1;
  b.z = a.z;
  run(0.5);
  assert.ok(a.sprint && !b.sprint);
});

test("scenery stops a sprint, while the truck or a person nearby redirects it", () => {
  const wall = fixture([0, 60]);
  wall.shoot(wall.crowd[0], 4, 0);
  wall.run(3, () => assert.ok(wall.crowd[0].x < 8), { obstructed: (x) => x > 8 });
  assert.ok(!wall.crowd[0].sprint);

  const truck = fixture([0, 14]), a = truck.crowd[0];
  truck.shoot(a, 0, -4);
  truck.run(3, () => assert.ok(a.z >= 7.9));
  assert.ok(a.sprint && a.attacking, "it batters the hull, still worked up");

  const met = fixture([0, 60]), b = met.crowd[0];
  met.shoot(b, 4, 0);
  met.run(0.5);
  assert.ok(b.x > 2);
  // Someone behind it, off to one side.
  const player = { x: -4, z: 70 }, start = Math.hypot(b.x - player.x, b.z - player.z);
  met.run(1, undefined, { player });
  assert.ok(start - Math.hypot(b.x - player.x, b.z - player.z) > 0.8 * sprintSpeed(b), "it goes for them at a sprint");
  met.run(4, undefined, { player });
  assert.ok(b.sprint && b.attacking);
  // Out of sight again, it carries on the way it was going.
  const heading = b.sprint.heading;
  met.run(1);
  assert.ok(b.sprint && Math.abs(b.sprint.heading - heading) < 0.01);
});

test("a stopped group settles instead of rousing itself forever", () => {
  const { crowd, run, shoot } = fixture(...Array.from({ length: 9 }, (_, i) => [i % 3, 58 + Math.floor(i / 3)]));
  shoot(crowd[4], 4, 0);
  const obstructed = (x) => x > 6;
  run(5, undefined, { obstructed });
  assert.ok(crowd.every((a) => !a.sprint));
  run(20, () => assert.ok(crowd.every((a) => !a.sprint)), { obstructed });
});

test("a zombie with one leg sprints on all fours, and Skitters never join in", () => {
  const { h, crowd, run } = fixture([0, 60], [1, 60, true]);
  const [a, b] = crowd, leg = a.centers[4];
  assert.ok(h.hit(new Vector3(leg.x, leg.y, leg.z + 3), new Vector3(leg.x, leg.y, leg.z - 3)));
  run(1.5, () => assert.ok(!b.sprint));
  assert.ok(a.sprint);
  assert.ok(a.z > 66);
});

test("a bitten boarder runs toward the bite until the deck ends, then hunts again", () => {
  const { h, crowd: [a], run } = fixture([0, 60]);
  Object.assign(a, { x: 0, z: -5, y: 0, aboard: true, waypoint: { deck: 0, x: 0, z: -5 } });
  h.bite(a, "DOG", { x: 0, z: -4 });
  assert.ok(a.sprint);
  run(3);
  assert.ok(!a.sprint && a.aboard);
  assert.ok(a.z > -5 && a.z < 7.5);
  const { x, z } = a;
  run(3, undefined, { deckPlayer: { deck: 0, x: 0, z: -5 } });
  assert.ok(Math.hypot(a.x - x, a.z - z) > 0.5);
});

test("surviving lightning sends a zombie back toward the strike", () => {
  const { h, crowd: [a], run } = fixture([5, 60]);
  h.groundStrike({ target: "Ground", x: 0, y: -60 * 1.8 }, 0);
  assert.ok(a.flight && a.scream);
  run(3, undefined);
  assert.ok(!a.flight && a.sprint && !a.delay);
  assert.ok(Math.sin(a.sprint.heading) < -0.99);
});

test("walls have no gaps on foot, while vehicles still use the footprints", () => {
  const o = new Obstacles();
  o.add(0, 0, 0.35, 1.5, 0);
  assert.ok(o.stops(0.75, 0, 0.05) && !o.stops(0.75, 0.5, 0.05) && !o.stops(2, 0, 0.05));
  const repeated = new Obstacles(160);
  repeated.add(12, 78, 1, 12, 82);
  assert.ok(repeated.stops(12, -78, 0.2) && repeated.stops(12, 80 + 320, 0.2));
  o.span(10, 0, 0, 0.6, 0, 3);
  o.span(20, 0, 0, 4, 3, 3.5);
  assert.ok(o.stops(10.5, 0, 0.1) && !o.stops(20, 0, 0.1), "piers block, bridges overhead do not");
});

test("a pier stops whoever walks into it wherever on the map it stands", () => {
  const o = new Obstacles();
  assert.ok(!o.stops(500.5, -730, .1));
  o.span(500, -730, 0, .6, 0, 3);
  assert.ok(o.stops(500.5, -730, .1) && !o.stops(503, -730, .1), "one put up after someone had asked");
  // The spans are filed in squares 48 across. This one lies over the line between two.
  o.span(528, -730, 0, 4, 0, 3);
  assert.ok(o.stops(525, -730, .1) && o.stops(531, -730, .1) && !o.stops(534, -730, .1));
  assert.ok(o.stops(534, -730, 2.5) && o.stops(510, -730, 9.5) && !o.stops(510, -730, 8), "for something far wider than a zombie");
  o.clearSpans();
  assert.ok(!o.stops(500.5, -730, .1) && !o.stops(525, -730, .1));
});

test("screams go to the nearest sprinter that is not already screaming", () => {
  const ear = { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0 };
  const near = { x: 1, y: 0, z: 0, delay: 0, scream: 1 }, far = { ...near, x: 9 };
  assert.equal(nextScream(ear, [far, near], () => false), near);
  assert.equal(nextScream(ear, [far, near], (a) => a === near), far);
  assert.equal(nextScream(ear, [{ ...near, scream: 0 }, { ...near, delay: 1 }], () => false), undefined);
});
