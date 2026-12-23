import { CabDoors } from "../src/doors.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { approach, navigation } from "../src/zombieNavigation.ts";
import { ladderFoot, ladderTop } from "../src/exterior.ts";
import { Structure, fitsFloor, homeship } from "../src/ship.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());

// Wandering has some chance in it. Give each test the same luck every time.
const random = Math.random;
test.beforeEach(() => {
  let seed = 7;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
});
test.after(() => { Math.random = random; });

test("flocking separates close pairs, attracts distant neighbors and follows headings", () => {
  const nav = navigation(structure);
  function steer(dx, yaw) {
    const a = approach(0, 12),
      b = approach(dx, 12);
    b.yaw = yaw;
    nav.begin([a, b]);
    nav.advance(a, 0.1, 0, true, false);
    assert.ok(a.z < 12);
    return a.x;
  }
  assert.ok(steer(0.5, Math.PI) < 0);
  assert.ok(steer(2, Math.PI) > 0);
  assert.ok(steer(2, -Math.PI / 2) < 0);
  assert.equal(steer(6, Math.PI / 2), 0);
});

test("walkers and crawlers stop to strike along the truck perimeter", () => {
  const nav = navigation(structure);
  for (const crawling of [false, true]) {
    const a = approach(12, 0);
    for (let i = 0; i < 100; i++) nav.advance(a, 0.1, 0, true, crawling);
    assert.ok(a.attacking);
    assert.equal(a.x, 6);
  }
});

test("only one upright visitor climbs the lowered front steps at a time", (t) => {
  t.mock.method(Math, "random", () => 0.1);
  const nav = navigation(structure);
  const visitor = () => approach(ladderFoot.x, ladderFoot.z - 1);
  const a = visitor(),
    b = visitor();
  nav.advance(a, 0.1, 0, false, false);
  assert.ok(!a.climbing);
  nav.advance(a, 0.1, 0, true, true);
  assert.ok(!a.climbing);
  for (let i = 0; i < 40; i++) nav.advance(a, 0.1, 0, true, false);
  assert.ok(a.climbing);
  nav.advance(b, 0.1, 0, true, false);
  assert.ok(!b.climbing);
  for (let i = 0; i < 60 && a.climbing; i++)
    nav.advance(a, 0.1, 0, true, false);
  assert.ok(a.aboard && !a.climbing && !a.attacking);
  assert.deepEqual([a.x, a.y, a.z], [ladderTop.x, 0, ladderTop.z]);
  nav.begin([a, b]);
  nav.advance(b, 0.1, 0, true, false);
  assert.ok(!b.climbing);
  for (let i = 0; i < 12; i++) nav.advance(a, 0.1, 0, true, false);
  nav.advance(b, 0.1, 0, true, false);
  assert.ok(b.climbing);
});

test("crowded walkers settle at the truck without reversing every tick", () => {
  const nav = navigation(structure);
  const crowd = Array.from({ length: 16 }, (_, i) => approach(6 + i * 0.8, 0));
  let travel = 0;
  for (let tick = 0; tick < 900; tick++) {
    nav.begin(crowd);
    for (const a of crowd) {
      const { x, z, yaw } = a;
      nav.advance(a, 2 / 60, 0, false, false);
      assert.ok(Math.cos(yaw - a.yaw) > 0.98);
      if (tick >= 780) travel += Math.hypot(a.x - x, a.z - z);
    }
  }
  assert.ok(crowd[0].attacking);
  assert.ok(travel < 1, `unsettled crowd traveled ${travel}`);
});

test("neighbors on opposite sides of the detection radius react independently", () => {
  const nav = navigation(structure);
  const near = approach(13, 0, Math.PI / 2);
  const far = approach(15, 0, Math.PI / 2);
  nav.begin([near, far]);
  for (const a of [near, far]) nav.advance(a, 0.03, 0, false, false);
  assert.ok(near.x < 13 && far.x > 15);
});

test("roaming resumes when a passing truck or a player leaves range", () => {
  const nav = navigation(structure);
  const a = approach(0, 13, 0);
  nav.advance(a, 0.1, 0, false, false);
  assert.ok(a.driftZ < 0);
  nav.advance(a, 0.1, 5, false, false);
  assert.ok(a.driftZ > 0);
  nav.advance(a, 0.1, 0, false, false, 1 / 60, { x: 0, z: 10 });
  assert.ok(a.driftZ < 0);
  nav.advance(a, 0.1, 0, false, false, 1 / 60, { x: 60, z: 30 });
  assert.ok(a.driftZ > 0 && !a.attacking);
});

test("hearing scales with speed in both gears and gunfire carries farther", async () => {
  const { hearingRange, nearbyTarget } = await import("../src/roaming.ts");
  const hears = (speed, age = Infinity) =>
    nearbyTarget(50, 0, undefined, hearingRange(speed, age));
  assert.equal(hears(0), undefined);
  assert.ok(hears(5) && hears(-5));
  assert.ok(hearingRange(5, Infinity) > hearingRange(1, Infinity));
  assert.ok(hearingRange(0, 0) > hearingRange(5, Infinity));
  assert.ok(hears(0, 12));
  assert.equal(hears(0, 20), undefined);
});

test("boarders cross the patio, open cab doors and follow a moving player while driving", () => {
  const nav = navigation(structure),
    doors = new CabDoors(structure);
  const a = approach(ladderTop.x, ladderTop.z);
  a.aboard = true;
  a.y = 0;
  const player = { deck: 0, x: 0, z: -5 };
  const tick = () => {
    nav.begin([a]);
    nav.advance(
      a,
      0.04,
      0.12,
      false,
      false,
      1 / 60,
      undefined,
      70,
      player,
      doors,
    );
    assert.equal(a.y, 0);
    assert.ok(!doors.blocks(a.x, a.z, 0.2));
    stepDoors(doors, player, 0, 0, 1 / 60);
  };
  for (let i = 0; i < 300; i++) tick();
  assert.ok(a.attacking && Math.hypot(a.x, a.z + 5) < 0.86);
  player.z = 0;
  for (let i = 0; i < 200; i++) tick();
  assert.ok(a.attacking && Math.hypot(a.x, a.z) < 0.86);
});

// Boarders on the main deck, stepped together the way the horde does it.
function boarded(spots, prey) {
  const nav = navigation(structure), doors = new CabDoors(structure);
  const crowd = spots.map(([x, z]) => Object.assign(approach(x, z), {
    y: 0, deck: 0, aboard: true, waypoint: { deck: 0, x: Math.round(x), z: Math.round(z) },
  }));
  function run(seconds, each) {
    for (let t = 0; t < seconds; t += 1 / 60) {
      nav.begin(crowd);
      for (const a of crowd) nav.advance(a, 1 / 60, 0, false, false, 1 / 60, undefined, 70, prey, doors);
      stepDoors(doors, prey ?? { deck: 2, x: 0, z: 0 }, 0, 0, 1 / 60);
      for (const a of crowd) assert.ok(a.deck !== 0 || fitsFloor({ deck: 0, x: a.x, z: a.z }, structure.plan));
      each?.();
    }
  }
  return { crowd, run, doors };
}

test("boarders crossing at a right angle never wait for each other", () => {
  for (const offset of [0, 0.2, 0.4]) {
    const { crowd: [a, b], run } = boarded([[1.6, -9], [2, -8.6 + offset]], { deck: 0, x: 0, z: -5 });
    run(12);
    assert.ok(a.attacking && b.attacking);
  }
});

test("boarders surround someone in the open instead of queuing behind the first", () => {
  const prey = { deck: 0, x: 2, z: -9 };
  const { crowd, run } = boarded(Array.from({ length: 6 }, (_, i) => [2 + 0.1 * (i % 2), -10.9 + i * 0.05]), prey);
  run(20);
  const fighting = crowd.filter((a) => a.attacking);
  assert.ok(fighting.length >= 4, "" + fighting.length);
  assert.ok(fighting.some((a) => a.z > prey.z) && fighting.some((a) => a.z < prey.z));
  crowd.forEach((a, i) => crowd.slice(0, i).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.3)));
});

test("a crowd gets through the cab door and nobody is left outside for good", () => {
  const { crowd, run } = boarded([[2, -9], [2, -8], [1, -9], [1, -8], [3, -9], [3, -8], [2, -10], [0, -8]], { deck: 0, x: 0, z: 0 });
  run(35);
  assert.ok(crowd.every((a) => a.z > -5), crowd.map((a) => a.z.toFixed(1)).join());
});

test("with nobody to go after, the ones at the back prowl instead of standing still", () => {
  const { crowd, run } = boarded([[2, -9], [2, -8], [1, -9], [1, -8], [3, -9], [3, -8]]);
  run(8);
  const far = crowd.map(() => 0), from = crowd.map((a) => [a.x, a.z]);
  run(30, () => crowd.forEach((a, i) => { far[i] = Math.max(far[i], Math.hypot(a.x - from[i][0], a.z - from[i][1])); }));
  assert.ok(far.filter((d) => d > 0.8).length >= 3, far.map((d) => d.toFixed(1)).join());
});

test("a locked door holds a crowd that keeps moving, and it comes in once the door opens", () => {
  const { crowd, run, doors } = boarded([[2, -9], [2, -8], [1, -9], [1, -8], [3, -9], [3, -8]], { deck: 0, x: 0, z: -4 });
  doors.lockdown();
  run(8);
  const far = crowd.map(() => 0), from = crowd.map((a) => [a.x, a.z]);
  run(20, () => crowd.forEach((a, i) => {
    assert.ok(!a.attacking);
    far[i] = Math.max(far[i], Math.hypot(a.x - from[i][0], a.z - from[i][1]));
  }));
  assert.ok(far.filter((d) => d > 0.8).length >= 3, far.map((d) => d.toFixed(1)).join());
  doors.setAuto(true);
  run(25);
  assert.ok(crowd.filter((a) => a.attacking).length >= 3);
});
