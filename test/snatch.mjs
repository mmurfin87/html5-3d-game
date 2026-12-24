import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { Eagle } from "../src/birds.ts";
import { Pack, validPack } from "../src/dogs.ts";
import { Crew, validCrew } from "../src/crew.ts";
import { Hunt } from "../src/hunt.ts";
import { Struggle, requiredPresses } from "../src/struggle.ts";
import { Snatch } from "../src/snatch.ts";
import { elevation } from "../src/model.ts";
import { exposed } from "../src/exposure.ts";
import { CabDoors } from "../src/doors.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship()), dt = 1 / 60;
const defense = { voices: [], blows: [], bite() { assert.fail("an eagle is not a boarder"); }, gnaw() {} };

// One eagle already gripping someone out on an open deck.
function fixture(pet) {
  const pack = new Pack(new CabDoors(structure)), crew = new Crew(pack), hunt = new Hunt(() => pack.prey), eagle = new Eagle();
  crew.hunt = hunt;
  const deck = pack.map.nodes.filter((n) => Number.isInteger(n.deck) && exposed(n));
  const at = deck[Math.floor(deck.length / 2)], notes = [];
  crew.notice = (s) => notes.push(s);
  hunt.onTaken = (a) => notes.push("taken " + a.name);
  hunt.onHome = (a) => notes.push("home " + a.name);
  hunt.onFree = (a, by, helper) => notes.push("free " + a.name + " " + helper);
  const anchor = (at.deck ? at.deck + ":" : "") + at.x + "," + at.z;
  crew.members.forEach((m) => { m.down = 1e9; });
  const i = pet ? pack.dogs.findIndex((d) => d.name === pet) : 0;
  const body = pet ? pack.dogs[i] : crew.members[0];
  Object.assign(body, { x: at.x, z: at.z, deck: at.deck, anchor, transit: "", down: 0 });
  Object.assign((pet ? pack : crew).tasks[i], { waypoint: null, goal: null, shelter: null, job: undefined });
  const victim = pet ? pack.prey[i] : body;
  const feet = new Vector3(at.x, elevation(at.deck), at.z);
  function grip() {
    Object.assign(eagle, { phase: "grip", time: 0, catch: { victim, kind: pet ? "animal" : "person", feet } });
    eagle.p.copy(feet).setY(feet.y + 2);
    eagle.goal.copy(eagle.p);
    eagle.v.set(0, 0, 1);
  }
  function run(seconds, each) {
    for (let k = 0; k < seconds * 60; k++) {
      eagle.step(dt);
      hunt.step(dt, pack.doors, defense, [eagle]);
      crew.step(dt, { hour: 14, jobs: () => [], defense, eagles: [eagle] });
      if (each?.()) return true;
    }
  }
  return { pack, crew, hunt, eagle, at, body, i, notes, grip, run, neighbour: () => deck.filter((n) => n !== at && n.deck === at.deck)
    .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0] };
}
// Decide whether they get loose on their own.
function fate(t, value) { t.mock.method(Math, "random", () => value); }

test("an eagle carries off one of the crew, who turns up in their bunk a minute later", (t) => {
  fate(t, 0.999);
  const f = fixture();
  f.grip();
  f.run(3);
  const [s] = f.crew.snatches;
  assert.ok(s.latched && f.crew.helpless(0) && !f.crew.prey.length);
  assert.ok(f.run(20, () => s.phase === "lift" && s.offset.y > 3));
  assert.ok(!f.crew.canRescue(f.at, 0));
  assert.ok(f.run(20, () => s.phase === "gone"));
  f.run(1);
  assert.ok(f.crew.helpless(0) && !f.pack.people.includes(f.body));
  assert.ok(validCrew(f.crew.save()));
  f.run(50);
  assert.ok(f.crew.held(0));
  f.run(15);
  const { entry } = f.crew.bed(0);
  assert.ok(!f.crew.helpless(0));
  assert.deepEqual([f.body.x, f.body.z, f.body.deck], [entry.x, entry.z, entry.deck]);
  assert.ok(f.crew.asleep(0) && f.body.health > 0.9);
  assert.deepEqual(f.notes, ["An eagle has Mara!", "An eagle carried Mara off!", "Mara is back in their bunk"]);
});

test("the crew can shake an eagle off before it lifts", (t) => {
  fate(t, 0);
  const f = fixture();
  f.grip();
  assert.ok(f.run(3.4, () => f.notes.includes("Mara is free of the eagle")));
  assert.ok(!f.eagle.catch && !f.crew.helpless(0) && !f.crew.prey.length, "a moment's grace");
});

test("the player can pull an eagle off in time", (t) => {
  fate(t, 0.999);
  const f = fixture();
  f.grip();
  f.run(0.5);
  for (let k = 0; k < 4; k++) f.crew.rescue({ ...f.at, name: "p1" }, 0);
  f.run(0.1);
  assert.ok(f.notes.includes("p1 got the eagle off Mara"));
  assert.ok(f.eagle.phase === "climb" && !f.crew.held(0));
});

test("a crew member standing by comes to help", (t) => {
  fate(t, 0.999);
  const f = fixture(), k = f.crew.members.findIndex((m) => m.name === "Dez"), n = f.neighbour(), d = f.crew.members[k];
  Object.assign(d, { x: n.x, z: n.z, deck: n.deck, anchor: (n.deck ? n.deck + ":" : "") + n.x + "," + n.z, transit: "", down: 0, fear: 0 });
  Object.assign(f.crew.tasks[k], { waypoint: null, goal: null, job: undefined });
  f.grip();
  f.run(3.4, () => !f.crew.held(0));
  assert.ok(f.notes.includes("Dez got the eagle off Mara"), f.notes.join());
});

for (const pet of ["Biscuit", "Miso"]) test("an eagle carries " + pet + " off in about a second and they come home alive", (t) => {
  fate(t, 0.999);
  const f = fixture(pet);
  f.grip();
  f.run(0.9);
  const [s] = f.hunt.snatches;
  assert.ok(s.latched && !f.pack.able(f.i));
  f.run(0.2);
  assert.equal(s.phase, "lift");
  assert.ok(f.run(20, () => s.phase === "gone"));
  assert.ok(!exposed(f.body) && validPack(f.pack.save()));
  f.run(61);
  assert.ok(f.pack.able(f.i) && !f.body.dead);
  assert.deepEqual(f.notes.slice(-2), ["taken " + pet, "home " + pet]);
});

test("shooting an eagle frees its victim, and one shot down in flight drops them", (t) => {
  fate(t, 0.999);
  const f = fixture();
  f.grip();
  f.run(1);
  f.eagle.damage(1);
  f.run(0.1);
  assert.ok(!f.crew.held(0));
  f.run(6);
  const { x, z, deck } = f.body;
  f.grip();
  assert.ok(f.run(10, () => f.crew.snatches[0]?.offset.y > 4));
  f.eagle.damage(1);
  f.run(0.2);
  assert.ok(f.eagle.catch, "a wound is not enough once it is flying");
  f.eagle.damage(20);
  f.run(3);
  assert.ok(!f.crew.held(0) && f.body.down > 0 && f.body.health > 0);
  assert.deepEqual([f.body.x, f.body.z, f.body.deck], [x, z, deck]);
});

test("rebuilding the ship lets everyone go", () => {
  const f = fixture("Soot");
  f.grip();
  f.run(0.1);
  assert.equal(f.hunt.snatches.length, 1);
  f.hunt.clear();
  assert.ok(!f.eagle.catch && f.pack.able(f.i));
});

test("the player is held until they break free, the eagle is hurt or they run out of time", () => {
  const eagle = new Eagle(), grip = new Struggle();
  const seize = () => {
    Object.assign(eagle, { phase: "grip", catch: { victim: {}, kind: "player", feet: new Vector3() } });
    grip.seize(eagle);
  };
  const run = (seconds, available = true) => { for (let k = 0; k < seconds * 60; k++) { eagle.step(dt); grip.step(dt, [], available); } };
  seize();
  run(3.5);
  assert.ok(grip.active && eagle.clutching);
  for (let k = 0; k < requiredPresses; k++) grip.press();
  run(0.5);
  assert.ok(!grip.active && !eagle.catch && grip.cooldown > 0);
  seize();
  assert.ok(!grip.active && !eagle.catch, "not again straight away");
  run(5);
  seize();
  run(1);
  for (let k = 0; k < 3; k++) grip.pry("Mara");
  run(0.5);
  assert.ok(!grip.active && !eagle.catch);
  run(5);
  seize();
  run(1);
  eagle.damage(1);
  run(0.1);
  assert.ok(!grip.active && !grip.lost);
  run(5);
  seize();
  run(4.5);
  assert.ok(grip.lost?.by === "eagle" && eagle.phase === "carry" && eagle.catch);
});

test("how often a victim gets loose alone follows their chance", () => {
  const eagle = Object.assign(new Eagle(), { catch: { victim: {}, kind: "person", feet: new Vector3() } });
  const loose = (chance, random) => {
    const s = new Snatch(eagle, { x: 0, z: 0, deck: 0 }, chance, () => random);
    return s.slip * eagle.liftDelay > 1;
  };
  assert.ok(loose(0.4, 0.3) && !loose(0.4, 0.5));
});
