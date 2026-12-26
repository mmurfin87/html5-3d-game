import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { Pack } from "../src/dogs.ts";
import { Crew } from "../src/crew.ts";
import { CabDoors } from "../src/doors.ts";
import { everyEnemy } from "../src/enemySettings.ts";
import { roadHeight } from "../src/exterior.ts";
import { gaitOf, pace } from "../src/gait.ts";
import { horde, zombieScale } from "../src/horde.ts";
import { Hunt } from "../src/hunt.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Struggle, requiredPresses } from "../src/struggle.ts";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());
const dt = 1 / 60, limbless = 4 | 8 | 16 | 32;
const random = Math.random;
test.beforeEach(() => {
  let seed = 7;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
});
test.after(() => { Math.random = random; });

function fixture(...places) {
  const settings = everyEnemy();
  const h = horde(structure, places.map(([x, z]) => ({ x, z, heading: 0, count: 1 })), undefined, undefined, settings);
  settings.zombies.enabled = settings.skitters.enabled = false;
  const doors = new CabDoors(structure);
  function run(seconds, { each, player, deckPlayer, crew = [] } = {}) {
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      h.step(dt, 0, true, undefined, undefined, undefined, people(player, deckPlayer), 0, doors, undefined, undefined, crew);
      if (each?.()) return true;
    }
  }
  const board = (a, x, z) => Object.assign(a, { x, z, y: 0, aboard: true, waypoint: { deck: 0, x, z } });
  return { h, crowd: h.voices, run, board, doors };
}

test("each set of missing limbs has its own way of moving", () => {
  const gaits = { walk: [0], lopsided: [4, 8], headlong: [12], hound: [16, 32, 20, 40], hop: [28, 44], hands: [48], drag: [52, 56], stump: [60], crawl: [1, 61] };
  for (const [gait, sets] of Object.entries(gaits)) for (const missing of sets) assert.equal(gaitOf(missing), gait);
});

test("every gait sprints, and all fours is the fastest", () => {
  const covered = {};
  for (const missing of [0, 4, 12, 16, 28, 48, 52, 60]) {
    const { crowd: [a], run } = fixture([0, 60]);
    Object.assign(a, { missing, speed: 1, heading: 0 });
    run(3);
    const walked = a.z - 60, from = a.z;
    a.sprint = { heading: 0, age: 0 };
    run(3);
    covered[gaitOf(missing)] = a.z - from;
    assert.ok(a.z - from > 3 * walked && walked > 0, gaitOf(missing));
    assert.ok(a.centers.every((c) => Number.isFinite(c.x + c.y + c.z)));
  }
  assert.ok(covered.hound > covered.walk && covered.walk > covered.hands && covered.hands > covered.drag && covered.drag > covered.stump);
  assert.ok(pace.hound > 1);
});

test("hands and feet stay near the ground whatever is carrying the weight", () => {
  const supports = { 0: [4, 5], 12: [4, 5], 16: [2, 3, 5], 48: [2, 3] };
  for (const [missing, parts] of Object.entries(supports)) {
    const { crowd: [a], run } = fixture([0, 60]);
    a.missing = Number(missing);
    run(1);
    let lowest = Infinity;
    run(2, { each: () => { lowest = Math.min(lowest, ...parts.map((i) => a.centers[i].y - roadHeight)); } });
    lowest /= zombieScale;
    // The middle of a limb is about 0.42 model units from its end.
    assert.ok(lowest > 0.18 && lowest < 0.54, missing + " " + lowest);
  }
});

test("people come before animals, and nearest first among people", () => {
  const { crowd: [a], run, board } = fixture([0, 60]);
  board(a, 0, -4);
  const near = { x: 0, z: 0, deck: 0 }, far = { x: 0, z: 5, deck: 0 }, dog = { x: 0, z: -2, deck: 0, size: 1, spine: 0.3 };
  run(dt, { crew: [dog, far] });
  assert.equal(a.prey, far);
  run(dt, { crew: [dog, far, near] });
  assert.equal(a.prey, far, "it is fixated on them for now");
  a.fixation = 0;
  run(dt, { crew: [dog, far, near] });
  assert.equal(a.prey, near);
  run(dt, { crew: [dog] });
  assert.equal(a.prey, dog);
  // The player counts the same as crew.
  a.fixation = 0;
  run(dt, { crew: [dog, far], deckPlayer: { x: 0, z: -1, deck: 0 } });
  assert.equal(a.prey, undefined);
});

test("someone on foot is worth leaving the truck for", () => {
  const { crowd: [a], run } = fixture([10, 0]);
  run(1, { player: { x: 24, z: 0, deck: -2 } });
  assert.ok(a.x > 10.5);
});

test("a whole zombie fetches a limbless one, carries it at a sprint and drops it when hurt", () => {
  const { h, crowd: [a, b, c], run } = fixture([0, 60], [5, 60], [30, 60]);
  b.missing = limbless;
  c.missing = 4;
  c.speed = 0;
  assert.ok(run(12, { each: () => a.club }));
  assert.equal(b.carrier, a);
  run(1);
  const above = () => b.centers[0].y - a.centers[0].y;
  assert.ok(above() > 0.5, "held overhead");
  // Hurting the one being carried sets off its carrier.
  const p = b.centers[0].clone(), from = a.x;
  assert.ok(h.hit(p.clone().add(new Vector3(3, 3, 0)), p));
  assert.ok(a.sprint && !b.sprint);
  run(2);
  assert.ok(a.x - from > 7 && Math.hypot(a.x - b.x, a.z - b.z) < 1);
  a.missing = 4;
  run(1);
  assert.ok(!a.club && !b.carrier && above() < 0);
  assert.ok(!c.club, "nobody short of a limb picks one up");
});

test("two zombies never carry the same one, and a dead club is dropped", () => {
  const { h, crowd, run } = fixture([0, 60], [2, 60], [1, 62]);
  crowd[2].missing = limbless;
  run(8);
  const holders = crowd.filter((a) => a.club);
  assert.equal(holders.length, 1);
  const head = crowd[2].centers[1];
  assert.ok(h.hit(head.clone().setY(head.y + 3), head));
  run(0.1);
  assert.ok(!holders[0].club);
});

test("a club wounds crew and kills pets, and a clubber never grabs", () => {
  const { h, crowd: [a, b], run, board, doors } = fixture([0, 60], [1, 60]);
  const pack = new Pack(doors), crew = new Crew(pack), hunt = new Hunt(() => pack.prey);
  b.missing = limbless;
  board(b, 0, -3);
  board(a, 0, -4);
  assert.ok(run(5, { each: () => a.club }));
  crew.members.forEach((m) => { if (m.name !== "Theo") m.down = 1e9; });
  const theo = crew.members.find((m) => m.name === "Theo"), i = crew.members.indexOf(theo);
  const stay = () => {
    Object.assign(theo, { x: 0, z: 0, deck: 0, anchor: "0,0", transit: "" });
    Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null, paused: 1e9 });
  };
  stay();
  let blows = 0;
  run(8, { crew: [theo], each: () => {
    blows += h.blows.filter((e) => e.victim === theo).length;
    crew.grapple(dt, { defense: h });
    assert.ok(!crew.held(i));
  } });
  assert.ok(blows >= 3 && theo.health < 0.7);

  const k = pack.dogs.findIndex((d) => d.name === "Biscuit"), dog = pack.dogs[k];
  Object.assign(dog, { x: 0, z: 0, deck: 0, anchor: "0,0", transit: "", health: 0.3 });
  const quarry = pack.prey.filter((p) => p.name === "Biscuit");
  run(20, { crew: quarry, each: () => { hunt.step(dt, doors, h); return dog.dead; } });
  assert.ok(dog.dead && !hunt.holds.length);
});

for (const where of ["on the road", "aboard"]) test("a zombie grabs the player " + where + ", who can break free", () => {
  const { crowd: [a, b], run, board, doors } = fixture([0, 60], [30, 60]);
  const player = where === "aboard" ? { x: 0, z: 0, deck: 0 } : { x: 0, z: 63, deck: -2 };
  b.missing = limbless;
  if (where === "aboard") board(a, 0, -3);
  const grip = new Struggle(), options = where === "aboard" ? { deckPlayer: player } : { player };
  const each = () => { grip.step(dt, [a, b], true, player, doors); return grip.active; };
  assert.ok(run(8, { ...options, each }));
  assert.equal(grip.attacker, a);
  assert.ok(Math.hypot(a.x - player.x, a.z - player.z) <= 1);
  const { x, z } = a;
  run(1, { ...options, each: () => { each(); } });
  assert.ok(a.grabbed && a.x === x && a.z === z);
  for (let i = 0; i < requiredPresses; i++) grip.press();
  run(0.5, { ...options, each: () => { each(); } });
  assert.ok(!grip.active && !a.grabbed && a.stun > 0 && grip.cooldown > 0);
  assert.ok(Math.abs(a.y - (where === "aboard" ? 0 : roadHeight)) < 1e-6, "it stays on its own floor");
  // It comes back for more, but one with no limbs has nothing to hold on with.
  assert.ok(run(8, { ...options, each }));
  const stump = new Struggle();
  Object.assign(b, { x: player.x, z: player.z, attacking: true });
  stump.step(dt, [b], true, player, doors);
  assert.ok(!stump.active);
});

test("zombies bite whoever they hold, and rear up to do it", () => {
  const { h, crowd: [a], run, board, doors } = fixture([0, 60]);
  const pack = new Pack(doors), crew = new Crew(pack);
  a.missing = 16;
  board(a, 0, -2);
  crew.members.forEach((m) => { if (m.name !== "Theo") m.down = 1e9; });
  const theo = crew.members.find((m) => m.name === "Theo"), i = crew.members.indexOf(theo);
  Object.assign(theo, { x: 0, z: 0, deck: 0, anchor: "0,0", transit: "" });
  Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null, paused: 1e9 });
  let bites = 0, deepest = 0;
  crew.bitten = () => bites++;
  const each = () => { crew.grapple(dt, { defense: h }); deepest = Math.max(deepest, a.maul); };
  run(6, { crew: [theo], each: () => { each(); return crew.held(i); } });
  assert.ok(crew.held(i) && a.hunch > 0.8);
  run(3, { crew: [theo], each });
  assert.ok(bites >= 2 && deepest > 0.9 && a.hunch < 0.3 && theo.health < 1);
});
