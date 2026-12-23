import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Pack } from "../src/dogs.ts";
import { Crew, hurt, validCrew } from "../src/crew.ts";
import { horde } from "../src/horde.ts";
import { Struggle } from "../src/struggle.ts";
import { underside } from "../src/skitter.ts";
import { elevation } from "../src/model.ts";
import { fitsFloor, Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());

const away = { x: 0, z: -13, deck: -2, name: "p1" };
// The crew, a horde and nobody else, stepped in the same order as the game.
function fixture({ keep = ["Theo"], player, freeze = true } = {}) {
  const pack = new Pack(new CabDoors(structure)), crew = new Crew(pack), h = horde(new T.Scene(), structure, []);
  const who = (name) => crew.members.findIndex((m) => m.name === name);
  // Too scared to run, unless told otherwise.
  const frozen = new Map();
  function put(name, x, z, deck = 0) {
    const i = who(name), key = (deck ? deck + ":" : "") + x + "," + z;
    assert.ok(crew.map.cells.has(key), key);
    Object.assign(crew.members[i], { x, z, deck, anchor: key, transit: "" });
    Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null, arrived: 0, paused: 1e9 });
    if (freeze) frozen.set(i, { x, z, deck, anchor: key, transit: "" });
    return crew.members[i];
  }
  // Everyone else starts out of the way, too battered to help or be hunted.
  crew.members.forEach((m) => { if (!keep.includes(m.name)) m.down = 1e9; });
  function boarder(skitter, x, z, deck = 0) {
    h.spawnGroup({ x: 0, z: 0, count: 1, heading: 0, skitter });
    return Object.assign(h.voices.at(-1), {
      x, z, deck, aboard: true, waypoint: { deck, x: Math.round(x), z: Math.round(z) }, cycle: 0,
      ...(skitter ? { surface: Math.PI, tuck: 1, y: underside(deck, x) } : { y: elevation(deck) }),
    });
  }
  function run(seconds, each) {
    for (let i = 0; i < seconds * 60; i++) {
      h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, player), 0, pack.doors, undefined, undefined, undefined, crew.prey);
      for (const [i, at] of frozen) {
        if (crew.held(i) || crew.members[i].down) frozen.delete(i);
        else Object.assign(crew.members[i], at);
      }
      crew.step(1 / 60, { hour: 14, jobs: () => [], defense: h });
      stepDoors(pack.doors, player ?? away, 0, 0, 1 / 60);
      if (each?.()) return true;
    }
  }
  return { pack, crew, h, who, put, boarder, run, free: (name) => frozen.delete(who(name)) };
}

test("Boarders go for whoever is nearest, player or crew", () => {
  const player = { deck: 0, x: 3, z: 5 };
  const f = fixture({ player });
  const theo = f.put("Theo", 0, 0);
  const zombie = f.boarder(false, 0, -4), skitter = f.boarder(true, 3, 3);
  f.h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, player), 0, f.pack.doors, undefined, undefined, undefined, f.crew.prey);
  assert.equal(zombie.prey, theo);
  assert.equal(skitter.prey, undefined);
  // With nobody else about, everything is after the player.
  f.h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, player), 0, f.pack.doors);
  assert.equal(zombie.prey, undefined);
});

test("A skitter pounces from the ceiling, wraps up its victim and gnaws at their head", () => {
  const f = fixture(), theo = f.put("Theo", 0, 0), i = f.who("Theo");
  const a = f.boarder(true, 0, -2);
  assert.ok(f.run(6, () => f.crew.held(i)));
  const hold = f.crew.held(i), start = new T.Vector3().setFromMatrixPosition(a.clasp.frame);
  assert.ok(a.grabbed && !hold.latched);
  // It has them as soon as it touches, still in the air.
  assert.ok(Math.hypot(a.x - theo.x, a.z - theo.z) < 0.5 && a.y > elevation(0) + 0.5);
  const heights = [];
  const body = () => new T.Vector3(0, 0.6, 0.36).applyMatrix4(a.clasp.frame);
  assert.ok(body().y > elevation(0) + 0.9);
  const at = { x: theo.x, z: theo.z };
  assert.ok(f.run(2, () => { heights.push(body().y); return hold.latched; }));
  assert.ok(heights.at(-1) < elevation(0) + 0.9 && start.y > 0);
  f.run(0.3);
  assert.equal(a.clasp.wrap, 1);
  // The head sits over the victim's crown and the legs meet across the chest.
  assert.ok(a.centers[1].distanceTo(new T.Vector3(theo.x, elevation(0) + 1.2, theo.z)) < 0.4);
  const health = theo.health;
  f.run(2);
  assert.ok(theo.health < health && hold.bites >= 1);
  assert.deepEqual({ x: theo.x, z: theo.z }, at);
  assert.ok(!f.crew.canTalk(theo, i));
});

test("Someone running clear makes a skitter miss, and it tries again", () => {
  const f = fixture(), theo = f.put("Theo", 0, 0), i = f.who("Theo");
  const a = f.boarder(true, 0, -2);
  assert.ok(f.run(2, () => a.pounce));
  f.free("Theo");
  assert.ok(f.run(2, () => a.stun > 0));
  assert.ok(!f.crew.held(i) && theo.health === 1);
  assert.equal(a.y, elevation(0));
  f.run(1);
  Object.assign(theo, { x: 0, z: 0, deck: 0, anchor: "0,0", transit: "" });
  f.put("Theo", 0, 0);
  assert.ok(f.run(6, () => f.crew.held(i)));
});

test("Someone alone can fight free, hurt, and leaves the skitter on the floor", () => {
  const f = fixture({ keep: ["Mara"] }), mara = f.put("Mara", 0, 0), i = f.who("Mara");
  const a = f.boarder(true, 0, -2);
  assert.ok(f.run(6, () => f.crew.held(i)));
  assert.ok(f.run(20, () => !f.crew.held(i)));
  assert.ok(mara.health > 0.2 && mara.health < 0.8, String(mara.health));
  assert.ok(!a.grabbed && !a.clasp && a.grounded && a.stun > 0 && !a.delay);
  assert.ok(!f.crew.prey.includes(mara));
  assert.ok(mara.journal.recent.some((e) => e.kind === "Escaped"));
});

test("The player and crewmates can both pull a skitter off", () => {
  const f = fixture(), theo = f.put("Theo", 0, 0), i = f.who("Theo");
  f.boarder(true, 0, -2);
  f.run(6, () => f.crew.held(i)?.latched);
  assert.ok(!f.crew.canRescue({ deck: 1, x: 0, z: 1 }, i));
  for (let k = 0; k < 5; k++) f.crew.rescue({ deck: 0, x: 0, z: 1, name: "p1" }, i);
  f.run(0.1);
  assert.ok(!f.crew.held(i));
  assert.ok(theo.bonds.p1.affection > 0.5 && theo.health > 0.8);

  const g = fixture({ keep: ["Theo", "Mara"] }), j = g.who("Theo");
  g.put("Theo", 0, 0);
  g.boarder(true, 0, -2);
  g.run(6, () => g.crew.held(j)?.latched);
  g.put("Mara", 0, 5);
  g.free("Mara");
  g.crew.tasks[g.who("Mara")].paused = 0;
  assert.ok(g.run(12, () => !g.crew.held(j)));
  assert.ok(g.crew.members[j].bonds.Mara.affection > 0.5);
  assert.ok(g.crew.members[g.who("Mara")].journal.recent.some((e) => e.kind === "Rescued"));
});

test("Bites wait for the landing, then tear it loose a leg at a time", () => {
  const f = fixture(), i = f.who("Theo");
  f.put("Theo", 0, 0);
  const a = f.boarder(true, 0, -2);
  f.run(6, () => f.crew.held(i));
  f.h.bite(a);
  assert.ok(!a.wounded);
  f.run(3, () => a.clasp?.wrap === 1);
  for (let k = 0; k < 6; k++) f.h.bite(a);
  f.run(0.1);
  assert.ok(!f.crew.held(i) && !a.delay && a.missing);
});

test("Shooting the attacker frees its victim", () => {
  const f = fixture(), i = f.who("Theo");
  f.put("Theo", 0, 0);
  const a = f.boarder(true, 0, -2);
  f.run(6, () => f.crew.held(i)?.latched);
  f.run(0.3);
  const end = a.centers[1].clone(), start = end.clone().add(new T.Vector3(0, 0.6, 0));
  assert.ok(f.h.hit(start, end.add(new T.Vector3(0, -0.3, 0))));
  assert.ok(a.delay > 0);
  f.run(0.1);
  assert.ok(!f.crew.held(i) && !a.clasp);
});

test("Zombies grab crew too", () => {
  const f = fixture(), theo = f.put("Theo", 0, 0), i = f.who("Theo");
  theo.fear = 1;
  f.crew.tasks[i].paused = 1e9;
  const a = f.boarder(false, 0, 0.8);
  a.waypoint = { deck: 0, x: 0, z: 0 };
  assert.ok(f.run(8, () => f.crew.held(i)));
  assert.equal(f.crew.held(i).attacker, a);
  f.run(4);
  assert.ok(theo.health < 1);
});

test("Losing a struggle knocks someone out, and they recover in their bunk", () => {
  const f = fixture(), theo = f.put("Theo", 0, 0), i = f.who("Theo");
  const a = f.boarder(true, 0, -2);
  f.run(6, () => f.crew.held(i)?.latched);
  theo.health = 0.05;
  f.run(3, () => theo.down);
  assert.ok(theo.down && !theo.health && !a.grabbed);
  assert.ok(!f.crew.prey.length);
  f.h.setEnemies(false);
  f.run(15);
  assert.ok(!theo.down && theo.health > 0 && theo.health < hurt);
  assert.ok(f.run(60, () => f.crew.asleep(i)));
  assert.ok(theo.health < hurt);
  f.run(110);
  assert.ok(theo.health > 0.85, String(theo.health));
  assert.equal(f.crew.members.length, 4);
});

test("Holds never strand anyone off the floor", () => {
  const f = fixture({ keep: ["Theo", "Dez", "Imogen", "Mara"] });
  f.crew.members.forEach((m) => { m.down = 0; });
  for (const [x, z] of [[0, -4], [2, 2], [-3, 5]]) f.boarder(true, x, z);
  let grabs = 0, last = 0;
  f.run(150, () => {
    if (f.crew.holds.length > last) grabs++;
    last = f.crew.holds.length;
    f.crew.members.forEach((m, k) => {
      const w = f.crew.tasks[k].waypoint;
      if (!w || w.deck === m.deck) assert.ok(fitsFloor(m, structure.plan), m.name);
      assert.ok(m.health >= 0 && m.health <= 1);
    });
    // Zombies may have climbed aboard by now, and they hold people without a clasp.
    for (const a of f.h.voices) if (a.skitter) assert.equal(!!a.clasp, f.crew.holds.some((h) => h.attacker === a));
  });
  assert.ok(grabs > 0);
});

test("A skitter after the crew never seizes the player", () => {
  const f = fixture(), grip = new Struggle();
  f.put("Theo", 0, 0);
  f.boarder(true, 0, -2);
  f.run(4, () => { grip.step(1 / 60, f.h.voices, true); assert.ok(!grip.active); });
});

test("Saves keep injuries, and older saves arrive healthy", () => {
  const { crew } = fixture();
  crew.members[1].health = 0.3;
  crew.members[1].down = 0;
  const save = crew.save();
  assert.ok(validCrew(save));
  crew.reset(save);
  assert.equal(crew.members[1].health, 0.3);
  assert.ok(!validCrew({ ...save, members: save.members.map((m) => ({ ...m, health: 2 })) }));
  const old = crew.save();
  for (const m of old.members) { delete m.health; delete m.down; }
  assert.ok(validCrew(old));
  crew.reset(old);
  assert.ok(crew.members.every((m) => m.health === 1 && m.down === 0));
});
