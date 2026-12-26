import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Pack } from "../src/dogs.ts";
import { Crew, bunks, onShift, roster, validCrew } from "../src/crew.ts";
import { animalJobs, breakerJobs, gunJobs } from "../src/crewJobs.ts";
import { Gunner, bearing, foes } from "../src/gunner.ts";
import { Weapon } from "../src/weapons.ts";
import { horde } from "../src/horde.ts";
import { mounts } from "./support/staged.mjs";
import { Journey } from "../src/power.ts";
import { newSnow } from "../src/snow.ts";
import { Walker, camperVan, bareChassis, fitsFloor, Structure, tile, homeship } from "../src/ship.ts";
import { headingOf } from "../src/beds.ts";
import { directions } from "../src/staircase.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";
import { hands } from "./support/hands.mjs";

const structure = new Structure(homeship());

const away = { x: 0, z: -13, deck: -2, name: "p1" };
function fixture({ hour = 14, jobs = () => [], ...world } = {}) {
  const pack = new Pack(new CabDoors(structure)), crew = new Crew(pack);
  if (hour !== 14) crew.reset(undefined, hour);
  const clock = { hour };
  function advance(seconds, each) {
    for (let i = 0; i < seconds * 60; i++) {
      clock.hour = (clock.hour + 1 / 600) % 24;
      pack.step(1 / 60, [away], 1, world.defense);
      crew.step(1 / 60, { hour: clock.hour, jobs, ...world });
      stepDoors(pack.doors, away, 0, 0, 1 / 60);
      each?.();
    }
  }
  const who = (name) => crew.members.findIndex((m) => m.name === name);
  return { pack, crew, advance, clock, who };
}
function gunnery(crowd) {
  const elements = {};
  globalThis.document = Object.assign(new EventTarget(), {
    getElementById: (id) => elements[id] ??= Object.assign(new EventTarget(), { style: {} }),
    body: { classList: { add() {}, remove() {}, toggle() {} } },
  });
  globalThis.window = new EventTarget();
  const vehicle = new T.Group(), walker = new Walker({ x: 4, z: -10, deck: 0 }, new Vehicle(structure));
  const { me, send } = hands(walker);
  return { walker, guns: mounts(vehicle, Array.from({ length: 4 }, () => new T.Group()), walker, me, send, new EventTarget(), new Set(), crowd) };
}

test("Every crew member claims a separate reachable bunk", () => {
  const { crew } = fixture();
  assert.deepEqual(crew.members.map((m) => m.name), roster.map((r) => r.name));
  assert.equal(new Set(crew.members.map((m) => m.bed)).size, 4);
  crew.members.forEach((m, i) => {
    const bed = crew.bed(i);
    assert.equal(headingOf(tile(bed.deck, bed.x, bed.z, structure.plan)), bed.heading);
    assert.ok(fitsFloor(bed.entry, structure.plan));
    // They get in from the side, and not where anyone else does.
    const { x, z } = directions[bed.heading];
    assert.equal(Math.abs(z * (bed.x - bed.entry.x) + x * (bed.z - bed.entry.z)), 1);
    assert.equal(crew.beds.filter((b) => b.entry === bed.entry).length, 1);
  });
});
test("Shifts always leave someone awake, and sleepers recover through their off hours", () => {
  for (let h = 0; h < 24; h++) assert.ok(roster.some((_, i) => onShift(i, h)));
  const { crew, advance, who } = fixture();
  const night = who("Imogen"), day = who("Mara");
  assert.ok(crew.asleep(night));
  assert.ok(!crew.asleep(day));
  crew.members[day].energy = 0.35;
  advance(110); // 01:00
  assert.ok(crew.asleep(day));
  assert.ok(!crew.asleep(night));
  const { bed } = crew.members[day];
  advance(10);
  assert.ok(crew.members[day].energy > 0.7);
  assert.equal(crew.members[day].bed, bed);
});
test("Bunks decide who is aboard, and removed crew return with their memories", () => {
  try {
    const { pack, crew, who } = fixture();
    crew.members[who("Dez")].skills.gunnery = 0.77;
    structure.install(camperVan());
    pack.reset(pack.save());
    crew.reset(crew.save());
    assert.equal(bunks(pack.map).length, 2);
    assert.equal(crew.members.length, 2);
    assert.deepEqual(crew.absent.map((r) => r.name), ["Imogen", "Dez"]);
    structure.install(bareChassis());
    pack.reset(pack.save());
    crew.reset(crew.save());
    assert.equal(crew.members.length, 0);
    crew.step(0.25, { hour: 12, jobs: () => [] });
    structure.install({});
    pack.reset(pack.save());
    crew.reset(crew.save());
    assert.equal(crew.members.length, 4);
    assert.equal(crew.members[who("Dez")].skills.gunnery, 0.77);
  } finally {
    structure.install({});
  }
});
test("Crew stay on walkable floors and vary their day by personality", () => {
  let hour = 14;
  const f = fixture();
  const animals = animalJobs(f.crew, f.pack, { pen: undefined, tend() {} }, () => hour > 20);
  const pack = f.pack, crew = f.crew;
  const seen = crew.members.map(() => ({}));
  for (let i = 0; i < 60 * 240; i++) {
    hour = (hour + 1 / 600) % 24;
    pack.step(1 / 60, [away], 1);
    crew.step(1 / 60, { hour, jobs: animals });
    stepDoors(pack.doors, away, 0, 0, 1 / 60);
    crew.members.forEach((m, k) => {
      const t = crew.tasks[k];
      if (!t.waypoint || t.waypoint.deck === m.deck) assert.ok(fitsFloor(m, structure.plan), m.name);
      if (t.arrived) seen[k][t.job.kind] = (seen[k][t.job.kind] ?? 0) + 1;
    });
  }
  for (const s of seen) for (const kind of ["Sleep", "Stroll", "Play"]) assert.ok(s[kind], kind);
  assert.ok(seen[f.who("Theo")].Play > seen[f.who("Mara")].Play);
  assert.ok(crew.members[f.who("Theo")].skills.animals > 0.86);
  // The friendship is mutual.
  assert.ok(pack.dogs.some((d) => (d.bonds.Theo?.affection ?? 0) > 0.55));
  assert.ok(Object.values(crew.members[f.who("Theo")].bonds).some((b) => b.affection > 0.55));
});
test("The best handler comforts a frightened pet", () => {
  const { pack, crew, advance, who } = fixture({ jobs: () => jobs() });
  const jobs = animalJobs(crew, pack, { pen: undefined, tend() {} }, () => false);
  let helper = -1;
  for (let k = 0; k < 40 && !pack.dogs[1].bonds.Theo; k++) {
    pack.dogs[1].fear = 0.6;
    advance(0.5);
    helper = crew.tasks.findIndex((t) => t.job?.id === "pet:Biscuit");
    if (helper >= 0) assert.equal(helper, who("Theo"));
  }
  for (let k = 0; k < 60 && !pack.dogs[1].journal.recent.some((e) => e.kind === "Comforted"); k++) {
    pack.dogs[1].fear = Math.max(0.4, pack.dogs[1].fear);
    advance(0.5);
  }
  assert.ok(pack.dogs[1].journal.recent.some((e) => e.kind === "Comforted" && e.other === "Theo"));
});

const post = { origin: new T.Vector3(5.46, 1.08, 5), yaw: -Math.PI / 2, weapon: new Weapon(false) };
const zombie = (x, z) => ({ delay: 0, aboard: false, grabbed: false, centers: [new T.Vector3(x, -3.3, z), new T.Vector3(x, -2.6, z)] });
test("Gunners respect the gun's arc, the ship and anyone already aboard", () => {
  assert.ok(Math.abs(bearing(post, new T.Vector3(20, 1.08, 5)).yaw) < 1e-9);
  assert.equal(foes(post, [zombie(20, 5)]).length, 1);
  assert.equal(foes(post, [zombie(-20, 5)]).length, 0);
  assert.equal(foes(post, [zombie(60, 5)]).length, 0);
  assert.equal(foes(post, [zombie(6, 5)]).length, 0);
  assert.equal(foes(post, [{ ...zombie(20, 5), aboard: true }]).length, 0);
  const sky = { ...post, weapon: new Weapon(false, "quad") };
  const eagle = { hp: 6, phase: "circle", p: new T.Vector3(18, 13, 5) };
  assert.equal(foes(sky, [], [eagle]).length, 0);
  assert.equal(foes(sky, [], [{ ...eagle, phase: "dive" }, eagle]).length, 1);
  const crow = { ...eagle, hp: 1, phase: "escort" };
  assert.equal(foes(sky, [], [crow, { ...crow, phase: "attack" }]).length, 1);
});
test("Skill makes a gunner quicker and steadier, and hold fire keeps the gun silent", () => {
  function trial(skill, hold = false) {
    const gunner = new Gunner("Test", skill), aim = new T.Euler(0, 0, 0, "YXZ");
    gunner.hold = hold;
    const crowd = [zombie(22, -4)];
    let first = Infinity, error = 0, shots = 0;
    for (let i = 0; i < 600; i++) {
      if (gunner.step(1 / 60, post, aim, crowd)) {
        first = Math.min(first, i);
        const b = bearing(post, crowd[0].centers[0]);
        error += Math.hypot(b.yaw - aim.y, b.pitch - aim.x);
        shots++;
      }
    }
    return { first, error: error / shots, shots };
  }
  const expert = trial(0.9), novice = trial(0.3);
  assert.ok(expert.first < novice.first);
  assert.ok(expert.error < novice.error);
  assert.equal(trial(0.9, true).shots, 0);
});
test("Crew man guns against a real horde, and the player can relieve them", () => {
  const oldRandom = Math.random;
  Math.random = () => 0.5;
  try {
    const h = horde(structure, [{ x: 15, z: 4, count: 8, heading: 0 }]);
    const { guns, walker } = gunnery(h);
    const { crew, advance, who } = fixture({ hour: 12, jobs: () => jobs(), defense: h });
    const jobs = gunJobs(crew, guns.battery);
    crew.holdFire = true;
    advance(3, () => { guns.step(1 / 60, 0, 0); h.step(1 / 60, 0); });
    assert.ok(crew.tasks.every((t) => t.job?.kind !== "Gun"));
    crew.holdFire = false;
    const manned = new Set();
    advance(30, () => {
      guns.step(1 / 60, 0, 0);
      h.step(1 / 60, 0);
      crew.tasks.forEach((t, i) => t.job?.kind === "Gun" && t.arrived && manned.add(crew.members[i].name));
    });
    assert.ok(manned.has("Mara"));
    assert.ok(!manned.has("Theo"));
    assert.ok(Number(h.status.split(" ")[1]) > 0, h.status);
    assert.ok(crew.members[who("Mara")].skills.gunnery > 0.82);
    // Put someone on the patio gun, then take it over.
    const patio = new Gunner("Mara", 0.8);
    guns.battery.crew(0, patio);
    assert.equal(guns.battery.posts().find((p) => p.index === 0).gunner, patio);
    assert.ok(guns.use());
    assert.equal(walker.p.z, -10);
    assert.ok(!guns.battery.posts().some((p) => p.index === 0));
    guns.leave();
    assert.equal(guns.battery.posts().find((p) => p.index === 0).gunner, undefined);
  } finally {
    Math.random = oldRandom;
  }
});
test("The electrician resets a trip but leaves an isolated circuit alone", () => {
  const journey = new Journey(structure, new Clock());
  const { crew, advance, who } = fixture({ hour: 18, jobs: () => jobs() });
  const jobs = breakerJobs(crew, journey);
  journey.toggleBreaker("radio");
  journey.trips.radar = "surge";
  const notices = [];
  crew.notice = (message) => notices.push(message);
  for (let i = 0; i < 60 && journey.trips.radar; i++) advance(1);
  assert.equal(journey.trips.radar, "");
  assert.equal(journey.circuits.radio, false);
  assert.deepEqual(notices, ["Imogen reset Weather radar"]);
  assert.ok(crew.members[who("Imogen")].journal.recent.some((e) => e.kind === "Breaker"));
  // A fault that returns at once is left to cool off.
  journey.trips.radar = "surge";
  assert.equal(jobs().length, 0);
});
test("Main power is worth waking the electrician", () => {
  const journey = new Journey(structure, new Clock());
  const { crew, advance, who } = fixture({ hour: 12, jobs: () => jobs() });
  const jobs = breakerJobs(crew, journey);
  assert.ok(crew.asleep(who("Imogen")));
  journey.trips.main = "overload";
  advance(45);
  assert.equal(journey.trips.main, "");
});
test("Brave crew fight a boarder while cautious crew get clear", () => {
  const h = horde(structure, [{ x: 0, z: 0, count: 1, heading: 0 }]);
  const { crew, pack, advance, who } = fixture({ hour: 12, defense: h });
  pack.dogs.length = 0; // Leave this one to the crew.
  const a = h.voices[0];
  const at = crew.map.cells.get("1:0,5");
  for (const m of crew.members) Object.assign(m, at, { anchor: "1:0,5", transit: "" });
  crew.tasks.forEach((t) => Object.assign(t, { job: undefined, goal: null, waypoint: null, arrived: 0 }));
  Object.assign(a, { x: 0, z: 3, deck: 1, aboard: true, climbing: false });
  crew.step(0.25, { hour: 12, jobs: () => [], defense: h });
  assert.equal(crew.tasks[who("Mara")].job.kind, "Defend");
  assert.equal(crew.tasks[who("Theo")].job.kind, "Shelter");
  for (let i = 0; i < 600 && !a.delay; i++) crew.step(1 / 60, { hour: 12, jobs: () => [], defense: h });
  assert.ok(a.delay > 0);
  crew.step(0.25, { hour: 12, jobs: () => [], defense: h });
  assert.ok(crew.tasks.every((t) => t.job?.kind !== "Defend"));
});
test("Talking builds a bond, and sleepers are left alone", () => {
  const { crew, who } = fixture();
  const lines = [];
  crew.onGreet = (i) => lines.push([crew.members[i].name]);
  const mara = who("Mara");
  crew.talk({ ...crew.members[mara], name: "p1" }, mara);
  crew.talk({ ...crew.members[who("Imogen")], name: "p1" }, who("Imogen"));
  assert.equal(lines.length, 1);
  assert.equal(lines[0][0], "Mara");
  assert.ok(crew.members[mara].bonds.p1.affection > 0.5);
});
test("Crew skip snowed-in posts and turn back when a walkway closes", () => {
  const snow = newSnow();
  const post = { id: "post", kind: "Watch", label: "Post", critical: true, urgency: 5, seconds: Infinity };
  const { crew, advance } = fixture({ snow, jobs: () => [{ ...post, at: crew.map.cells.get("5,5") }] });
  const bury = (depth) => { for (const d of snow) Object.assign(d, { depth, mass: depth * 150 }); };
  advance(1);
  const i = crew.tasks.findIndex((t) => t.job?.id === "post");
  assert.ok(i >= 0);
  // Start on the open walkway with the storm closing in ahead.
  Object.assign(crew.members[i], { x: 5, z: 3, deck: 0, anchor: "5,3", transit: "" });
  Object.assign(crew.tasks[i], { waypoint: null, arrived: 0 });
  bury(2);
  advance(6);
  assert.ok(crew.tasks.every((t) => t.job?.id !== "post"));
  assert.ok(fitsFloor(crew.members[i], structure.plan));
  bury(0);
  for (let k = 0; k < 40 && !crew.tasks.some((t) => t.job?.id === "post" && t.arrived); k++) advance(1);
  assert.ok(crew.tasks.some((t) => t.job?.id === "post" && t.arrived));
});
test("Crew state survives a save and rejects damage", () => {
  const { crew, advance } = fixture();
  advance(20);
  crew.holdFire = true;
  const save = JSON.parse(JSON.stringify(crew.save()));
  assert.ok(validCrew(save));
  const other = new Crew(new Pack(new CabDoors(structure)));
  other.reset(save);
  assert.deepEqual(other.save().members.map((m) => [m.name, m.bed, m.skills]), save.members.map((m) => [m.name, m.bed, m.skills]));
  assert.equal(other.holdFire, true);
  for (const damage of [
    (s) => { s.members[0].energy = 4; },
    (s) => { s.members[0].name = "Rusty"; },
    (s) => { s.members[1] = s.members[0]; },
    (s) => { delete s.members[2].skills.gunnery; },
    (s) => { s.members[0].bonds = null; },
    (s) => { s.holdFire = "yes"; },
  ]) {
    const bad = structuredClone(save);
    damage(bad);
    assert.ok(!validCrew(bad));
  }
});
