import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Pack } from "../src/dogs.ts";
import { Crew } from "../src/crew.ts";
import { gunJobs } from "../src/crewJobs.ts";
import { Eagle } from "../src/birds.ts";
import { exposed } from "../src/exposure.ts";
import { horde } from "../src/horde.ts";
import { mounts, placements, withinReach } from "../src/mounts.ts";
import { elevation } from "../src/model.ts";
import { hullOf } from "../src/hull.ts";
import { homeship, Structure, Walker } from "../src/ship.ts";
import { underside } from "../src/skitter.ts";
import { Struggle } from "../src/struggle.ts";
import { CabDoors } from "../src/doors.ts";

globalThis.document = Object.assign(new EventTarget(), {
  getElementById: () => ({ style: {}, addEventListener() {}, classList: { toggle() {}, add() {}, remove() {} } }),
  body: { classList: { add() {}, remove() {} } }, pointerLockElement: null,
});
globalThis.window ??= new EventTarget();
globalThis.matchMedia ??= () => ({ matches: false });

const structure = new Structure(homeship());
const names = placements.map((p, i) => `${i} (deck ${p.deck}, ${p.x}, ${p.z})`);

// Mara at one gun, with everyone else out of the way.
function fixture(index) {
  const walker = new Walker({ x: 4, z: -10, deck: 0 }, structure), pack = new Pack(new CabDoors(structure)), crew = new Crew(pack);
  const h = horde(new T.Scene(), structure, []);
  const guns = mounts(new T.Group(), Array.from({ length: 5 }, () => new T.Group()), walker, new EventTarget(), new Set(), h);
  const jobs = gunJobs(crew, guns), site = placements[index];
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
  f.h.step(dt, 0, false, undefined, undefined, undefined, undefined, 0, undefined, f.pack.doors, undefined, undefined, undefined, f.crew.prey);
  // Keep her at her post. Only the job's own end can take her off the gun.
  const { tick } = f.crew;
  f.crew.tick = -1;
  f.crew.step(dt, { hour: 14, jobs: () => [], defense: f.h, ...world });
  f.crew.tick = tick;
  f.pack.doors.step({ x: 0, z: -13, deck: -2 }, 0, 0, dt);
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
  placements.forEach((_, index) => {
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
  placements.forEach((p, index) => {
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
  placements.forEach((_, index) => {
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
  placements.forEach((site, index) => {
    const f = fixture(index), player = { ...f.at }, struggle = new Struggle();
    f.mara.down = 1e9;
    boarder(f, true, perch(f.at));
    for (let n = 0; n < 600 && !struggle.active; n++) {
      f.h.step(1 / 60, 0, false, undefined, undefined, undefined, undefined, 0, player, f.pack.doors);
      struggle.step(1 / 60, f.h.voices, true, player, f.pack.doors);
    }
    assert.ok(struggle.active, names[index]);
  });
});
