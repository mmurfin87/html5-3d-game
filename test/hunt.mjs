import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Pack, validPack } from "../src/dogs.ts";
import { Crew } from "../src/crew.ts";
import { Hunt } from "../src/hunt.ts";
import { horde } from "../src/horde.ts";
import { underside } from "../src/skitter.ts";
import { elevation } from "../src/model.ts";
import { living, loseBird, newFlock, stepFlock, validFlock } from "../src/chickens.ts";
import { validCrew } from "../src/crew.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { pens } from "../src/pen.ts";

const structure = new Structure(homeship());

globalThis.document ??= { getElementById: () => ({ closest: () => null }) };
const { coop } = await import("../src/coop.ts");
const away = { x: 0, z: -13, deck: -2, name: "p1" };

function fixture({ birds = false } = {}) {
  const pack = new Pack(new CabDoors(structure)), h = horde(new T.Scene(), structure, []), flock = coop(new T.Group(), structure);
  const log = [];
  let only;
  const hunt = new Hunt(() => (birds ? flock.prey : pack.prey).filter((a) => !only || a.name === only));
  hunt.onKill = (a) => log.push("killed " + a.name);
  hunt.onFree = (a, by, helper) => log.push("freed " + a.name + " " + helper);
  function put(name, x, z, deck = 0) {
    const i = pack.dogs.findIndex((d) => d.name === name), id = (deck ? deck + ":" : "") + x + "," + z;
    assert.ok(pack.map.cells.has(id));
    Object.assign(pack.dogs[i], { x, z, deck, anchor: id, transit: "" });
    Object.assign(pack.tasks[i], { waypoint: null, goal: null, target: "", shelter: null });
    only = name;
    return i;
  }
  function skitter(x, z, deck = 0) {
    h.spawnGroup({ x: 0, z: 0, count: 1, heading: 0, skitter: true });
    return Object.assign(h.voices.at(-1), {
      x, z, deck, aboard: true, waypoint: { deck, x: Math.round(x), z: Math.round(z) }, cycle: 0,
      surface: Math.PI, tuck: 1, y: underside(deck, x),
    });
  }
  // The pack stands still unless asked, so nobody rescues or runs.
  function run(seconds, each, animals = false) {
    for (let i = 0; i < seconds * 60; i++) {
      h.step(1 / 60, 0, false, undefined, undefined, undefined, undefined, 0, undefined, pack.doors,
        undefined, undefined, undefined, hunt.prey);
      hunt.step(1 / 60, pack.doors, h);
      flock.step(1 / 60, false);
      if (animals) pack.step(1 / 60, away, 1, h);
      if (each?.()) return true;
    }
  }
  return { pack, h, flock, hunt, log, put, skitter, run, target: (name) => { only = name; } };
}

for (const name of ["Biscuit", "Soot"])
  test("A skitter pounces on " + name + ", kills and eats them, and returns to the ceiling", () => {
    const f = fixture(), i = f.put(name, 0, 0), a = f.skitter(0, -2);
    assert.ok(f.run(6, () => f.hunt.holds[0]?.latched));
    assert.ok(!f.pack.able(i) && !f.pack.canPet({ deck: 0, x: 0, z: 1 }, i));
    f.run(0.3);
    assert.equal(a.clasp.wrap, 1);
    // It lies along the animal's back, clear of the floor.
    const body = new T.Vector3(0, 0.6, 0.36).applyMatrix4(a.clasp.frame);
    assert.ok(Math.hypot(body.x, body.z) < 0.5 && body.y > elevation(0) + 0.25 && body.y < elevation(0) + 1);
    f.pack.dogs[i].health = 0.3;
    assert.ok(f.run(12, () => f.pack.dogs[i].dead));
    assert.deepEqual(f.log, ["killed " + name]);
    assert.ok(a.grabbed && f.pack.tasks[i].held, "still feeding");
    f.run(5.2);
    assert.ok(!a.grabbed && !f.pack.tasks[i].held && !a.grounded);
    f.target("nobody");
    f.run(2);
    assert.equal(a.surface, Math.PI);
    assert.ok(!f.hunt.prey.length);
    // Life goes on for the others, and the loss is permanent.
    f.h.setEnemies(false);
    f.run(20, undefined, true);
    assert.ok(f.pack.dogs.some((d) => d.journal.recent.some((e) => e.kind === "Lost" && e.other === name)));
    const save = f.pack.save();
    assert.ok(validPack(save));
    f.pack.reset(save);
    assert.ok(f.pack.dogs[i].dead);
    assert.ok(f.pack.dogs.every((d, j) => j === i || !d.dead));
  });

test("Pulling a skitter off in time saves a pet", () => {
  const f = fixture(), i = f.put("Miso", 0, 0);
  f.skitter(0, -2);
  f.run(6, () => f.hunt.holds[0]?.latched);
  f.run(1);
  for (let k = 0; k < 5; k++) f.hunt.holds[0].loosen(0.2, "p1");
  f.run(0.1);
  assert.deepEqual(f.log, ["freed Miso p1"]);
  assert.ok(f.pack.able(i) && f.pack.dogs[i].health < 1);
  assert.ok(f.pack.dogs[i].bonds.p1.affection > 0.5);
  assert.ok(!f.hunt.prey.length, "a moment's grace");
});

test("A brave dog can shake one off alone, and a cat in a tree is safe", () => {
  const f = fixture(), i = f.put("Willow", 0, 0);
  f.skitter(0, -2);
  f.run(6, () => f.hunt.holds[0]);
  f.run(14, () => !f.hunt.holds.length);
  assert.deepEqual(f.log, ["freed Willow undefined"]);
  assert.ok(!f.pack.dogs[i].dead);
  const c = f.put("Miso", 0, 0);
  assert.equal(f.hunt.prey.length, 1);
  f.pack.tasks[c].shelter = { kind: "tree" };
  assert.equal(f.hunt.prey.length, 0);
});

test("Crew and dogs come to a pet's rescue", () => {
  const f = fixture();
  const crew = new Crew(f.pack);
  crew.hunt = f.hunt;
  f.put("Biscuit", 0, 0);
  f.pack.dogs.forEach((d, j) => { if (d.name !== "Biscuit") f.pack.dogs[j].dead = true; });
  crew.members.forEach((m, i) => { if (m.name !== "Mara") m.down = 1e9;
    else Object.assign(m, { x: 0, z: 5, deck: 0, anchor: "0,5" }), Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null }); });
  f.skitter(0, -2);
  f.run(6, () => f.hunt.holds[0]?.latched);
  assert.ok(f.run(12, () => { crew.step(1 / 60, { hour: 12, jobs: () => [], defense: f.h }); return !f.hunt.holds.length; }));
  assert.deepEqual(f.log, ["freed Biscuit Mara"]);
  assert.ok(validCrew(crew.save()));
});

test("Skitters raid the chicken pen", () => {
  const f = fixture({ birds: true });
  const { pen } = f.flock;
  for (const name of ["Poppy", "Rusty"]) {
    f.target(name);
    const bird = f.flock.prey.find((p) => p.name === name);
    const a = f.skitter(Math.round(bird.x), Math.round(bird.z), pen.deck);
    assert.ok(f.run(10, () => f.log.includes("killed " + name)), name);
    f.run(5.2);
    assert.ok(!f.hunt.holds.length && !bird.exposed());
    a.delay = 0.1;
  }
  const save = f.flock.save();
  assert.ok(save.birds[0].dead && save.rooster.dead);
  assert.equal(living(save).length, 2);
  assert.ok(validFlock(save));
  f.flock.restore(save);
  assert.equal(f.flock.prey.filter((p) => p.exposed()).length, 2);
});

test("A surviving hen can rebuild the flock, but an empty pen stays empty", () => {
  const f = newFlock();
  loseBird(f, 0, "Skitter");
  loseBird(f, 2, "Skitter");
  const run = pens(structure.plan)[0];
  for (let i = 0; i < 60 * 400; i++) stepFlock(f, 1 / 30, false, run);
  assert.ok(living(f).length >= 3);
  assert.ok(!f.birds[0].dead && f.birds[0].mother >= 0);
  assert.ok(validFlock(f));
  for (const b of f.birds) loseBird(f, b.id, "Skitter");
  const coopRun = pens(structure.plan)[0];
  for (let i = 0; i < 60 * 60; i++) stepFlock(f, 1 / 30, false, coopRun);
  assert.equal(living(f).length, 0);
  assert.ok(validFlock(f));
});

test("Older saves keep every animal alive and well", () => {
  const { pack, flock } = fixture();
  const p = pack.save(), b = flock.save();
  for (const d of p.dogs) { delete d.health; delete d.dead; }
  for (const d of b.birds) { delete d.health; delete d.dead; }
  delete b.rooster;
  assert.ok(validPack(p) && validFlock(b));
  pack.reset(p);
  flock.restore(b);
  assert.ok(pack.dogs.every((d) => d.health === 1 && !d.dead));
  assert.equal(flock.prey.filter((a) => a.exposed()).length, 4);
});

test("A zombie can seize and kill a pet too", () => {
  const f = fixture(), i = f.put("Biscuit", 0, 0);
  f.h.spawnGroup({ x: 0, z: 0, count: 1, heading: 0 });
  Object.assign(f.h.voices.at(-1), { x: 0, z: -2, deck: 0, y: elevation(0), aboard: true, waypoint: { deck: 0, x: 0, z: -2 } });
  assert.ok(f.run(10, () => f.hunt.holds[0]));
  assert.ok(!f.hunt.holds[0].attacker.skitter);
  f.pack.dogs[i].health = 0.05;
  assert.ok(f.run(12, () => f.pack.dogs[i].dead));
  f.run(5.2);
  assert.ok(!f.hunt.holds.length && !f.pack.tasks[i].held);
});

test("Skitters take whoever is nearest, crew or animal", () => {
  for (const [petZ, crewZ, expected] of [[0, 5, "pet"], [5, 0, "crew"]]) {
    const f = fixture(), crew = new Crew(f.pack);
    f.put("Biscuit", 0, petZ);
    const m = crew.members[0];
    Object.assign(m, { x: 0, z: crewZ, deck: 0, anchor: "0," + crewZ });
    Object.assign(crew.tasks[0], { waypoint: null, goal: null });
    f.skitter(0, -3);
    const [a] = f.h.voices.slice(-1);
    let first;
    for (let k = 0; k < 480 && !first; k++) {
      f.h.step(1 / 60, 0, false, undefined, undefined, undefined, undefined, 0, undefined, f.pack.doors,
        undefined, undefined, undefined, [m, ...f.hunt.prey]);
      if (a.attacking && a.prey) first = a.prey === m ? "crew" : "pet";
    }
    assert.equal(first, expected);
  }
});

test("An animal on the stairs is off the menu and never breaks the chase", async () => {
  const { navigation } = await import("../src/zombieNavigation.ts");
  const f = fixture();
  f.put("Soot", 0, 0);
  const d = f.pack.dogs.find((d) => d.name === "Soot");
  const a = f.skitter(0, -5);
  f.run(0.2);
  d.deck = 7 / 3;
  f.pack.tasks[4].waypoint = { x: d.x, z: d.z, deck: 7 / 3 };
  assert.equal(f.hunt.prey.length, 0);
  // Even a target between decks only leaves the skitter waiting.
  const nav = navigation(structure), from = { deck: 0, x: 0, z: -5 };
  assert.equal(nav.ceilingRoute(from, d), undefined);
  assert.equal(nav.ceilingRoute.steps(from, d), Infinity);
  for (let i = 0; i < 120; i++)
    f.h.step(1 / 60, 0, false, undefined, undefined, undefined, undefined, 0, undefined, f.pack.doors, undefined, undefined, undefined, [d]);
  assert.ok(!a.delay);
});

for (const [who, name] of [["Theo", "Willow"], ["Imogen", "Soot"], ["Mara", "Poppy"]])
  test(who + " saves " + name + " from a skitter", () => {
    const birds = name === "Poppy", f = fixture({ birds }), crew = new Crew(f.pack), i = crew.members.findIndex((m) => m.name === who);
    crew.hunt = f.hunt;
    const cues = [];
    crew.cue = (k, key) => cues.push(crew.members[k].name + " " + key);
    if (!birds) f.put(name, 0, 0);
    f.target(name);
    const pet = birds ? f.flock.prey.find((a) => a.name === name) : f.pack.dogs.find((d) => d.name === name);
    const at = { x: Math.round(pet.x), z: Math.round(pet.z), deck: pet.deck };
    const from = f.pack.map.nodes.filter((n) => n.deck === at.deck)
      .sort((a, b) => Math.abs(Math.hypot(a.x - at.x, a.z - at.z) - 4) - Math.abs(Math.hypot(b.x - at.x, b.z - at.z) - 4))[0];
    crew.members.forEach((m, k) => { if (k !== i) m.down = 1e9; });
    Object.assign(crew.members[i], { ...from, anchor: (from.deck ? from.deck + ":" : "") + from.x + "," + from.z, transit: "" });
    Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null, arrived: 0, paused: 0 });
    f.skitter(at.x, at.z + 0.5, at.deck);
    f.run(12, () => { crew.step(1 / 60, { hour: 14, jobs: () => [], defense: f.h }); return f.log.length; });
    assert.deepEqual(f.log, ["freed " + name + " " + who]);
    assert.ok(cues.includes(who + " petGrabbed:" + { Willow: "dog", Soot: "cat", Poppy: "hen" }[name]));
  });
