import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Pack } from "../src/dogs.ts";
import { Crew } from "../src/crew.ts";
import { gunJobs } from "../src/crewJobs.ts";
import { Eagle } from "../src/birds.ts";
import { exposed } from "../src/exposure.ts";
import { horde } from "../src/horde.ts";
import { mounts } from "../src/mounts.ts";
import { truckGuns, withinReach } from "../src/gunSites.ts";
import { elevation } from "../src/model.ts";
import { hullOf } from "../src/hull.ts";
import { homeship, Structure, Walker } from "../src/ship.ts";
import { canPounce, underside } from "../src/skitter.ts";
import { Struggle, stepStruggles } from "../src/struggle.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { hands } from "./support/hands.mjs";
import { people } from "./support/people.mjs";

globalThis.document = Object.assign(new EventTarget(), {
  getElementById: () => ({ style: {}, addEventListener() {}, classList: { toggle() {}, add() {}, remove() {} } }),
  body: { classList: { add() {}, remove() {}, toggle() {} } }, pointerLockElement: null,
});
globalThis.window ??= new EventTarget();
globalThis.matchMedia ??= () => ({ matches: false });

const structure = new Structure(homeship());
const names = truckGuns.map((p, i) => `${i} (deck ${p.deck}, ${p.x}, ${p.z})`);

// Mara at one gun, with everyone else out of the way.
function fixture(index) {
  const walker = new Walker({ x: 4, z: -10, deck: 0 }, new Vehicle(structure)), pack = new Pack(new CabDoors(structure)), crew = new Crew(pack);
  const h = horde(new T.Scene(), structure, []);
  const { me, send } = hands(walker);
  const guns = mounts(new T.Group(), Array.from({ length: 5 }, () => new T.Group()), walker, me, send, new EventTarget(), new Set(), h);
  const jobs = gunJobs(crew, guns), site = truckGuns[index];
  const at = crew.map.nodes.find((n) => withinReach(n, site));
  const i = crew.members.findIndex((m) => m.name === "Mara"), mara = crew.members[i];
  crew.members.forEach((m) => { if (m !== mara) m.down = 1e9; });
  const key = (at.deck ? at.deck + ":" : "") + at.x + "," + at.z;
  Object.assign(mara, { x: at.x, z: at.z, deck: at.deck, anchor: key, transit: "", energy: 1 });
  const job = jobs().find((j) => j.id === "gun:" + index);
  Object.assign(crew.tasks[i], { job: { ...job, kind: "Gun", critical: true, seconds: Infinity }, goal: at, waypoint: null, arrived: 0.01 });
  job.start(i);
  const gunner = () => guns.posts(0).find((p) => p.index === index)?.gunner;
  assert.equal(gunner()?.name, "Mara");
  return { crew, h, mara, i, at, pack, gunner };
}
function step(f, dt = 1 / 60, world = {}) {
  f.h.step(dt, 0, false, undefined, undefined, undefined, undefined, 0, f.pack.doors, undefined, undefined, undefined, f.crew.prey);
  // Keep her at her post. Only the job's own end can take her off the gun.
  const { tick } = f.crew;
  f.crew.tick = -1;
  f.crew.step(dt, { hour: 14, jobs: () => [], defense: f.h, ...world });
  f.crew.tick = tick;
  stepDoors(f.pack.doors, { x: 0, z: -13, deck: -2 }, 0, 0, dt);
}
function boarder(f, skitter, spot) {
  f.h.spawnGroup({ x: 0, z: 0, count: 1, heading: 0, skitter });
  return Object.assign(f.h.voices.at(-1), { aboard: true, cycle: 0, ...spot });
}
// Clinging to the hull close by, or to the ceiling inside a turret's room.
function perch(at) {
  if (!exposed(at)) return { x: at.x - Math.sign(at.x), z: at.z, deck: at.deck, y: underside(at.deck, at.x),
    surface: Math.PI, tuck: 1, waypoint: { deck: at.deck, x: at.x - Math.sign(at.x), z: at.z } };
  const hull = hullOf(structure.plan), panel = hull.nearest({ x: at.x, y: elevation(at.deck) + 0.6, z: at.z });
  return { ...panel.at, deck: at.deck, climbing: true, surface: Math.PI / 2, waypoint: { ...at } };
}

test("A skitter drags a crew gunner off any gun", () => {
  truckGuns.forEach((_, index) => {
    const f = fixture(index);
    boarder(f, true, perch(f.at));
    for (let n = 0; n < 600 && !f.crew.held(f.i); n++) step(f);
    assert.equal(f.crew.held(f.i)?.kind, "skitter", names[index]);
    assert.equal(f.gunner(), undefined, names[index]);
    assert.ok(!f.crew.tasks[f.i].job);
    const { health } = f.mara;
    for (let n = 0; n < 120; n++) step(f);
    assert.ok(f.mara.health < health, names[index]);
  });
});

test("A zombie walks up to the guns on the cockpit deck and drags the gunner off", () => {
  truckGuns.forEach((p, index) => {
    if (p.deck) return;
    const f = fixture(index);
    boarder(f, false, { x: 3, z: -9, deck: 0, y: elevation(0), waypoint: { deck: 0, x: 3, z: -9 } });
    for (let n = 0; n < 3600 && !f.crew.held(f.i); n++) step(f);
    assert.equal(f.crew.held(f.i)?.kind, "zombie", names[index]);
    assert.equal(f.gunner(), undefined, names[index]);
  });
});

test("Blows wound a gunner, who keeps the gun until they are knocked out", () => {
  const f = fixture(0), defense = { voices: [], blows: [{ attacker: {}, victim: f.mara }], bite() {}, gnaw() {} };
  step(f, 1 / 60, { defense });
  assert.ok(f.mara.health < 0.9);
  assert.equal(f.gunner()?.name, "Mara");
  for (let n = 0; n < 10; n++) step(f, 1 / 60, { defense });
  assert.ok(f.mara.down > 0);
  assert.equal(f.gunner(), undefined);
});

test("An eagle plucks a crew gunner from any gun in the open", () => {
  let open = 0;
  truckGuns.forEach((_, index) => {
    const f = fixture(index);
    if (!exposed(f.at)) return;
    open++;
    const e = new Eagle(0);
    e.catch = { victim: f.mara, kind: "person", feet: new T.Vector3(f.mara.x, elevation(f.mara.deck), f.mara.z) };
    e.phase = "grip";
    assert.ok(e.clutching);
    step(f, 1 / 60, { eagles: [e] });
    assert.equal(f.crew.held(f.i)?.kind, "eagle", names[index]);
    assert.equal(f.gunner(), undefined, names[index]);
  });
  assert.ok(open >= 6, String(open));
});

test("The player can be caught at any gun", () => {
  truckGuns.forEach((site, index) => {
    const f = fixture(index), player = { ...f.at }, struggle = new Struggle();
    f.mara.down = 1e9;
    boarder(f, true, perch(f.at));
    for (let n = 0; n < 600 && !struggle.active; n++) {
      f.h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, player), 0, f.pack.doors);
      struggle.step(1 / 60, f.h.voices, true, player, f.pack.doors);
    }
    assert.ok(struggle.active, names[index]);
  });
});

const turrets = truckGuns.flatMap((p, index) => p.deck === 1 ? [index] : []);
test("Nothing outside can leap through a turret's enclosure", () => {
  const { plan } = structure, hull = hullOf(plan);
  for (const index of turrets) {
    const site = truckGuns[index], side = Math.sign(site.x);
    let near = 0;
    // Everywhere a gunner can stand, and everywhere within a leap of it.
    for (const x of [3.7, 4, 4.3]) for (const z of [-7.2, -7, -6.6]) {
      const target = { deck: 1, x: side * x, z };
      assert.ok(!exposed(target));
      const spots = hull.panels.map((p) => ({ ...p.at, search: {} }));
      for (let dx = -2.4; dx <= 2.4; dx += 0.2) for (let dz = -2.4; dz <= 2.4; dz += 0.2) for (let y = 0; y < 7; y += 0.4)
        spots.push({ x: target.x + dx, y, z: z + dz });
      for (const a of spots) {
        if (!a.search && !exposed({ deck: 1, x: a.x, z: a.z })) continue;
        if (Math.hypot(a.x - target.x, a.z - target.z) < 2.3) near++;
        // With no doors given, every door counts as open.
        assert.ok(!canPounce(a, target, plan), names[index] + JSON.stringify([a.x, a.y, a.z]));
      }
    }
    assert.ok(near > 1000);
  }
});

test("Skitters on the hull cannot take a turret gunner while the ship is shut", () => {
  for (const index of turrets) for (const player of [false, true]) {
    const f = fixture(index), struggle = new Struggle(), at = { ...f.at };
    f.pack.doors.lockdown();
    assert.ok(f.pack.doors.leaves.every((d) => !d.open));
    if (player) f.mara.down = 1e9;
    const hull = hullOf(structure.plan);
    const close = hull.panels.filter((p) => Math.hypot(p.at.x - at.x, p.at.y - elevation(1) - 0.6, p.at.z - at.z) < 3);
    assert.ok(close.length > 2, String(close.length));
    const pack = close.slice(0, 8).map((p) => boarder(f, true,
      { ...p.at, deck: 1, climbing: true, surface: Math.PI / 2, waypoint: { ...at } }));
    let clinging = 0;
    for (let n = 0; n < 1800; n++) {
      f.h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, player ? at : undefined), 0, f.pack.doors, undefined, undefined, undefined, f.crew.prey);
      f.crew.tick = -1;
      f.crew.step(1 / 60, { hour: 14, jobs: () => [], defense: f.h });
      if (player) struggle.step(1 / 60, f.h.voices, true, at, f.pack.doors);
      clinging += pack.some((a) => a.climbing);
      assert.ok(!f.crew.held(f.i) && !struggle.active, names[index]);
      assert.ok(pack.every((a) => !a.pounce), names[index]);
    }
    assert.ok(clinging > 1000);
    if (!player) assert.equal(f.gunner()?.name, "Mara");
  }
});

test("a player who shakes a skitter off at any gun can be caught there again", () => {
  truckGuns.forEach((site, index) => {
    const f = fixture(index), struggle = new Struggle(), at = { ...f.at };
    f.mara.down = 1e9;
    const skitter = boarder(f, true, perch(f.at));
    const run = (seconds, done) => {
      for (let n = 0; n < seconds * 60 && !done(); n++) {
        f.h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, { ...at, guarded: struggle.active || struggle.cooldown > 0 }), 0, f.pack.doors);
        stepStruggles(1 / 60, f.h.voices, [{ id: "p1", struggle, at, available: true, doors: f.pack.doors }]);
        assert.ok([skitter.x, skitter.y, skitter.z].every(Number.isFinite), names[index]);
        if (struggle.active) struggle.press();
      }
      assert.ok(done(), names[index]);
    };
    run(10, () => struggle.active);
    run(5, () => !struggle.active);
    run(60, () => struggle.active);
  });
});
