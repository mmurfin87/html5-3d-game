import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { CabDoors } from "../src/doors.ts";
import { enemyDefaults } from "../src/enemySettings.ts";
import { ladderTop, roadHeight } from "../src/exterior.ts";
import { elevation } from "../src/model.ts";
import { bearing, down, foes } from "../src/gunner.ts";
import { horde } from "../src/horde.ts";
import { bow, layer, port, span, starboard, stern } from "../src/pile.ts";
import { Structure, camperVan, homeship } from "../src/ship.ts";
import { Weapon } from "../src/weapons.ts";
import { stepDoors } from "./support/walk.mjs";
import { people } from "./support/people.mjs";

const random = Math.random, dt = 1 / 60;
test.beforeEach(() => {
  let seed = 7;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
});
test.after(() => { Math.random = random; });

function fixture(count, { x = 0, z = -17, plan = homeship() } = {}) {
  const structure = new Structure(plan), settings = enemyDefaults();
  const h = horde(new Scene(), structure, [{ x, z, heading: 0, count }], undefined, undefined, settings);
  settings.zombies.enabled = settings.skitters.enabled = false;
  const doors = new CabDoors(structure), crowd = h.voices;
  function run(seconds, { until, scroll = 0, lowered = false, player, prey = { deck: 0, x: 0, z: -5 } } = {}) {
    for (let i = 0; i < seconds / dt; i++) {
      h.step(dt, scroll, lowered, undefined, undefined, undefined, people(player, prey), undefined, doors);
      stepDoors(doors, { deck: 2, x: 0, z: 0 }, 0, 0, dt);
      for (const a of crowd) assert.ok(Number.isFinite(a.x + a.y + a.z));
      if (until?.()) return true;
    }
    return false;
  }
  return { h, crowd, run, high: () => Math.max(...crowd.filter((a) => !a.aboard && !a.climbing).map((a) => a.y - roadHeight)) };
}
const perched = (crowd) => crowd.filter((a) => a.under && !a.mount);

test("a horde heaps up at the raised steps and boards over the landing", () => {
  const { crowd, run } = fixture(15);
  let hauling = 0;
  assert.ok(run(45, { until: () => {
    hauling = Math.max(hauling, crowd.filter((a) => a.climbing).length);
    for (const a of perched(crowd)) {
      assert.ok(a.y > roadHeight + 0.2 && !a.under.mount);
      assert.equal(crowd.filter((b) => b.under === a.under).length, 1);
    }
    return crowd.some((a) => a.aboard);
  } }));
  const a = crowd.find((a) => a.aboard);
  assert.deepEqual([a.x, a.y, a.z], [ladderTop.x, 0, ladderTop.z]);
  assert.equal(hauling, 1);
});

test("a few zombies are not enough", () => {
  const { crowd, run } = fixture(5);
  run(60);
  assert.ok(crowd.length === 5 && !crowd.some((a) => a.aboard || a.climbing));
});

test("one right against the hull claws at it before going round to the bow", () => {
  const { crowd: [a], run } = fixture(1, { x: 3, z: -10.7 });
  assert.ok(run(4, { until: () => a.attacking }) && !a.gather);
  assert.ok(run(40, { until: () => a.gather === bow && span(a) < 1 }));
});

for (const [side, x, at] of [["starboard", 12, starboard], ["port", -12, port]])
  test("the " + side + " catwalk is a way in, up the wheel stairs", () => {
    const { crowd, run } = fixture(14, { x, z: 1 });
    assert.ok(run(45, { until: () => crowd.some((a) => a.aboard) }));
    const a = crowd.find((a) => a.aboard);
    assert.deepEqual([a.deck, a.x, a.z], [-1, at.landing.x, 0]);
    assert.ok(crowd.every((b) => !b.under || Math.abs(b.under.x) > 7.6));
    let last = a.y, climbed = false;
    assert.ok(run(40, { until: () => {
      assert.ok(Math.abs(a.y - last) < 0.1);
      last = a.y;
      climbed ||= a.y > -1.5 && a.y < -0.5 && Math.abs(a.z) === 3;
      return a.attacking;
    } }));
    assert.ok(climbed && a.deck === 0 && a.y === 0);
  });

test("a shotgun blast knocks climbers off the wheel stairs, away from the hull", () => {
  const { h, crowd: [a], run } = fixture(1);
  Object.assign(a, { x: 5.2, z: 3, y: 0, aboard: true, waypoint: { deck: -1, x: 7, z: 3 } });
  run(0.1, { prey: { deck: -1, x: 7, z: 0 } });
  assert.ok(a.x > 5.2 && a.x < 7);
  // Fired from outboard, which would drive it into the hull.
  h.shove(a.centers[0].clone().add(new Vector3(1, 0, 0)), new Vector3(-1, 0, 0), 2);
  assert.ok(!a.aboard && a.vx > 0);
  run(1.5);
  assert.ok(a.x > 6 && Math.abs(a.y - roadHeight) < 1e-6);
});

test("sprinters throw themselves over far faster than the rest climb", () => {
  function trial(sprinting) {
    const { crowd, run } = fixture(12, { x: 14, z: 0 });
    if (sprinting) for (const a of crowd) a.sprint = { heading: -Math.PI / 2, age: 0 };
    let time = 0, leaps = 0;
    const seen = new Set();
    run(20, { until: () => {
      for (const a of crowd) {
        if (a.aboard) seen.add(a);
        if (a.mount?.leap > 1.2) leaps++;
      }
      if (!seen.size) time += dt;
    } });
    return { time, leaps, aboard: seen.size };
  }
  const walk = trial(false), sprint = trial(true);
  assert.ok(sprint.time < 6 && sprint.time < 0.6 * walk.time, sprint.time + " " + walk.time);
  assert.ok(sprint.leaps && !walk.leaps && sprint.aboard > 2 * walk.aboard);
});

test("killing one underneath brings down everyone above it, and its body stays", () => {
  const { h, crowd, run } = fixture(14);
  assert.ok(run(40, { until: () => perched(crowd).some((a) => a.under.under?.riders && !a.under.under.under) }));
  const top = perched(crowd).find((a) => a.under.under && !a.under.under.under);
  const middle = top.under, base = middle.under;
  h.hit(base.centers[1].clone().add(new Vector3(0, 0, -0.4)), base.centers[1].clone());
  // Someone else may have been in the way.
  if (!base.delay) h.strikeVictim(Object.assign(base, { grabbed: true }));
  run(dt);
  assert.ok(base.delay > 8);
  assert.ok(top.sprawl && middle.sprawl && !top.under && !middle.under);
  run(1);
  assert.ok(Math.abs(top.y - roadHeight) < 1e-6 && top.fall > 0.9 && !top.delay);
  run(4);
  assert.ok(!top.sprawl && (top.fall === 0 || top.under));
});

test("driving off topples the heap and leaves nobody in the air", () => {
  const { crowd, run, high } = fixture(14);
  assert.ok(run(30, { until: () => high() > 2 * layer - 0.1 }));
  run(dt, { scroll: 0.05 });
  assert.ok(crowd.every((a) => !a.under && !a.gather));
  run(1.5, { scroll: 0.05 });
  assert.ok(high() < 0.05);
});

test("someone on the road is worth climbing down for", () => {
  const { crowd, run, high } = fixture(12);
  assert.ok(run(30, { until: () => high() > layer - 0.05 }));
  run(6, { player: { deck: -2, x: 0, z: -24 } });
  assert.ok(high() < 0.05 && crowd.some((a) => a.z < -17));
});

test("the crippled hold others up but do not climb", () => {
  const { crowd, run } = fixture(12);
  for (const a of crowd) a.missing = 12;
  run(30);
  assert.ok(crowd.every((a) => !a.under && !a.aboard));
  for (const a of crowd.slice(4)) a.missing = 0;
  assert.ok(run(30, { until: () => perched(crowd).some((a) => a.under.missing) }));
});

test("the open motor catwalk is a way in at the stern, and from there to the cab", () => {
  const { crowd, run } = fixture(15, { z: 13 });
  assert.ok(run(45, { until: () => crowd.some((a) => a.aboard) }));
  const a = crowd.find((a) => a.aboard);
  assert.deepEqual([a.deck, a.x, a.z], [-1, 0, stern.landing.z]);
  assert.ok(crowd.every((b) => !b.gather || b.gather === stern));
  let last = a.y;
  assert.ok(run(60, { until: () => {
    assert.ok(Math.abs(a.y - last) < 0.1);
    last = a.y;
    return a.attacking;
  } }));
  assert.ok(a.deck === 0 && a.y === 0 && Math.hypot(a.x, a.z + 5) < 1);
});

test("boarders from the bow follow people down to the motor catwalk", () => {
  const { crowd, run } = fixture(1), [a] = crowd, prey = { deck: -1, x: 0, z: 3 };
  Object.assign(a, { x: ladderTop.x, z: ladderTop.z, y: 0, aboard: true, waypoint: ladderTop });
  assert.ok(run(30, { prey, until: () => a.attacking }));
  assert.ok(a.deck === -1 && Math.abs(a.y - elevation(-1)) < 1e-9 && Math.hypot(a.x, a.z - 3) < 1);
  // Someone straight overhead is out of reach.
  run(0.1, { prey: { deck: 0, x: a.x, z: a.z } });
  assert.ok(!a.attacking);
});

test("the camper van has no landing to climb", () => {
  const { crowd, run } = fixture(12, { plan: camperVan() });
  run(20);
  assert.ok(crowd.every((a) => !a.under && !a.gather));
});

test("the patio mount reaches the foot of the heap and takes the base first", () => {
  const post = { origin: new Vector3(4, 1.08, -10.46), yaw: 0, weapon: new Weapon(false, undefined, true), down: -1.05 };
  const body = (y, riders) => ({ delay: 0, aboard: false, grabbed: false, riders, centers: [new Vector3(bow.x, y, bow.z)] });
  const base = body(-3.95, 1), top = body(-2.6, 0);
  assert.equal(foes(post, [top, base])[0].foe, base);
  assert.equal(bearing({ ...post, down }, base.centers[0]), undefined);
});
