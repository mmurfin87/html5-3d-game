import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { horde } from "../src/horde.ts";
import { CabDoors } from "../src/doors.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Struggle, stepStruggles } from "../src/struggle.ts";

const structure = new Structure(homeship());

// Wandering has some chance in it. Give each test the same luck every time.
const random = Math.random;
test.beforeEach(() => {
  let seed = 7;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
});
test.after(() => { Math.random = random; });

// One enemy and any number of players, who stay where they are put.
function chase(pose, players, skitter = false) {
  const doors = new CabDoors(structure);
  const h = horde(new Scene(), structure, [{ x: 6, z: -5, heading: 0, count: 1, skitter }]);
  const a = h.voices[0];
  Object.assign(a, pose);
  const people = players.map((p) => ({ id: p.id, struggle: new Struggle(), at: p, get available() { return !p.guarded; }, doors }));
  const step = () => {
    h.step(1 / 60, 0, false, undefined, undefined, undefined, players, 0, doors);
    stepStruggles(1 / 60, [a], people);
  };
  const run = (seconds, done) => {
    for (let i = 0; i < seconds * 60; i++) {
      step();
      if (done?.()) return true;
    }
  };
  return { h, a, people, run, caught: () => people.findIndex((p) => p.struggle.active) };
}
const person = (n, deck, x, z, more = {}) => ({ id: `p${n}`, deck, x, z, ...more });
const ceiling = { aboard: true, surface: Math.PI, tuck: 1, y: 1.68, waypoint: { deck: 0, x: 0, z: 0 }, deck: 0 };
const standing = { aboard: true, y: 0, deck: 0, waypoint: { deck: 0, x: 0, z: 0 } };

test("a zombie on the road goes for the closest player there", () => {
  for (const [near, far] of [[0, 1], [1, 0]]) {
    const spots = [];
    spots[near] = person(near + 1, -2, 14, 4);
    spots[far] = person(far + 1, -2, 24, -12);
    const f = chase({ x: 18, z: 6 }, spots);
    assert.ok(f.run(20, () => f.caught() >= 0));
    assert.equal(f.caught(), near);
  }
});

test("a zombie aboard goes for the player with the shortest walk", () => {
  for (const [near, far] of [[0, 1], [1, 0]]) {
    const spots = [];
    spots[near] = person(near + 1, 0, 0, 2);
    spots[far] = person(far + 1, 0, 0, -6);
    const f = chase({ ...standing, x: 0, z: 0 }, spots);
    f.run(0.1);
    assert.equal(f.a.mark, `p${near + 1}`);
    assert.ok(f.run(20, () => f.caught() >= 0));
    assert.equal(f.caught(), near);
  }
});

test("a zombie sticks with its choice unless someone else is clearly closer", () => {
  const spots = [person(1, 0, 0, 3), person(2, 0, 0, -4)];
  const f = chase({ ...standing, x: 0, z: 0, speed: 0 }, spots);
  f.run(0.1);
  assert.equal(f.a.mark, "p1");
  spots[1].z = -2; // One step closer is not worth turning around for.
  f.run(0.1);
  assert.equal(f.a.mark, "p1");
  spots[0].z = 6;
  f.run(0.1);
  assert.equal(f.a.mark, "p2");
});

test("enemies prefer a player in the open to a closer one they cannot reach", () => {
  const f = chase({ ...ceiling, x: 0, z: 0 }, [person(1, 0, 0, 1, { guarded: true }), person(2, 0, 0, 4)], true);
  assert.ok(f.run(20, () => f.caught() >= 0));
  assert.equal(f.caught(), 1);
});

test("a skitter that has sprung sees it through, even if another player comes closer", () => {
  const spots = [person(1, 0, 0, 1.2), person(2, 0, 0, -6)];
  const f = chase({ ...ceiling, x: 0, z: 0 }, spots, true);
  assert.ok(f.run(5, () => f.a.pounce));
  assert.equal(f.a.mark, "p1");
  Object.assign(spots[1], { x: 1, z: 0 });
  assert.ok(f.run(3, () => f.caught() >= 0));
  assert.equal(f.caught(), 0);
});

test("a club names the player it lands on", () => {
  const spots = [person(1, 0, 0, 4), person(2, 0, 0, 2)], doors = new CabDoors(structure);
  const h = horde(new Scene(), structure, [-4, -3].map((z) => ({ x: 0, z, heading: 0, count: 1 })));
  const [a, b] = h.voices, hits = [];
  Object.assign(a, standing, { x: 0, z: -4, waypoint: { deck: 0, x: 0, z: -4 } });
  Object.assign(b, standing, { x: 0, z: -3, waypoint: { deck: 0, x: 0, z: -3 }, missing: 4 | 8 | 16 | 32 });
  const run = (seconds, players) => {
    for (let i = 0; i < seconds * 60; i++) {
      h.step(1 / 60, 0, false, undefined, undefined, undefined, players, 0, doors);
      hits.push(...h.blows.map((e) => e.victim).filter(Boolean));
    }
  };
  run(5, []);
  assert.ok(a.club, "picked up the limbless one");
  run(12, spots);
  assert.ok(hits.length && hits.every((id) => id === "p2"), hits.join());
});
