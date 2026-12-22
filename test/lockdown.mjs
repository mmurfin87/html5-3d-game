import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Pack } from "../src/dogs.ts";
import { Crew } from "../src/crew.ts";
import { lockdownJobs } from "../src/crewJobs.ts";
import { horde } from "../src/horde.ts";
import { CabDoors } from "../src/doors.ts";
import { Structure, homeship } from "../src/ship.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());

const away = { x: 0, z: -13, deck: -2 };
function fixture() {
  const pack = new Pack(new CabDoors(structure)), crew = new Crew(pack), h = horde(new T.Scene(), structure, []), jobs = lockdownJobs(crew);
  const { doors } = pack;
  let still = true;
  function spawn(n, x, z) {
    for (let i = 0; i < n; i++) h.spawnGroup({ x, z: z + i, count: 1, heading: 0, skitter: true });
    return h.voices.slice(-n);
  }
  function put(name, x, z, deck = 0) {
    const i = crew.members.findIndex((m) => m.name === name), id = (deck ? deck + ":" : "") + x + "," + z;
    assert.ok(crew.map.cells.has(id), id);
    Object.assign(crew.members[i], { x, z, deck, anchor: id, transit: "" });
    Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null, arrived: 0 });
    return i;
  }
  // Without a horde step the raiders hold their ground.
  function run(seconds, each) {
    for (let i = 0; i < seconds * 60; i++) {
      if (!still) h.step(1 / 60, 0, false, undefined, undefined, undefined, undefined, 0, undefined, doors,
        undefined, undefined, undefined, crew.prey);
      crew.step(1 / 60, { hour: 14, jobs, defense: h });
      stepDoors(doors, away, 0, 0, 1 / 60);
      if (each?.()) return true;
    }
  }
  const door = (name) => doors.leaves.find((d) => d.name === name);
  return { pack, crew, h, doors, door, spawn, put, run, clear: () => { h.voices.length = 0; }, attack: () => { still = false; } };
}

test("Someone locks every way in, then the doors go back to how they were", () => {
  const f = fixture();
  f.door("Port aft").setMode("Manual");
  f.door("Patio").setMode("Manual");
  f.door("Patio").press();
  f.spawn(3, 35, 0);
  assert.ok(f.run(20, () => f.crew.lockdown.sealed));
  f.run(1);
  for (const d of f.doors.leaves) {
    if (d.name === "Cockpit") assert.equal(d.mode, "Auto");
    else assert.ok(d.mode === "Manual" && !d.manualOpen && !d.open, d.name);
  }
  f.clear();
  f.run(7);
  assert.ok(f.crew.lockdown.alarm, "waits before standing down");
  f.run(2);
  assert.ok(!f.crew.lockdown.alarm);
  assert.equal(f.door("Port mid").mode, "Auto");
  assert.ok(f.door("Port aft").mode === "Manual" && !f.door("Port aft").manualOpen);
  assert.ok(f.door("Patio").mode === "Manual" && f.door("Patio").manualOpen);
});

test("A lone skitter far off is ignored, but a swarm raises the alarm sooner", () => {
  const f = fixture();
  f.spawn(1, 40, 0);
  f.run(1);
  assert.ok(!f.crew.lockdown.alarm);
  f.spawn(2, 40, 3);
  f.run(1);
  assert.ok(f.crew.lockdown.alarm && !f.crew.lockdown.danger);
});

test("The player can pass a locked door, and the auto switch overrides the crew", () => {
  const f = fixture(), d = f.door("Port mid");
  f.spawn(3, 35, 0);
  f.run(20, () => f.crew.lockdown.sealed);
  f.run(1);
  d.press();
  f.run(1);
  assert.equal(d.open, 1);
  f.run(4);
  assert.ok(!d.open && d.secured);
  f.doors.setAuto(false);
  d.press();
  f.run(3);
  assert.ok(d.manualOpen);
  f.clear();
  f.run(10);
  assert.ok(d.mode === "Manual" && d.manualOpen);
});

test("One press of Auto lifts a lockdown for good, even during an alarm", () => {
  for (const pressed of ["first", "after", "never"]) {
    const f = fixture();
    // Doors the player shut first were never the crew's to give back.
    if (pressed === "first") f.doors.lockdown();
    f.spawn(3, 35, 0);
    f.run(20, () => f.crew.lockdown.sealed);
    f.crew.lockdown.seal();
    if (pressed === "after") f.doors.lockdown();
    f.run(1);
    assert.ok(f.doors.locked);
    f.doors.setAuto(true);
    f.run(5);
    assert.ok(f.crew.lockdown.alarm);
    assert.ok(!f.doors.locked && f.doors.leaves.every((d) => d.mode === "Auto"));
    // The crew take over again at the next alarm.
    f.clear();
    f.run(10);
    assert.ok(!f.crew.lockdown.alarm);
    f.spawn(3, 35, 0);
    assert.ok(f.run(20, () => f.doors.locked));
  }
});

test("Crew work doors by hand when automatic opening is off", () => {
  const f = fixture(), i = f.put("Dez", -5, 3);
  f.doors.setAuto(false);
  f.door("Patio").press();
  const d = f.door("Port mid"), from = f.crew.map.cells.get("-4,0"), to = f.crew.map.cells.get("-5,0");
  assert.ok(f.crew.map.routes(from, false, undefined, true).has(to));
  assert.ok(i >= 0);
  f.crew.lockdown.admit(d);
  f.run(0.3);
  assert.ok(d.open > 0);
  f.run(2);
  assert.ok(!d.open && !d.manualOpen, "shuts behind them");
  f.crew.lockdown.admit(f.door("Patio"));
  f.run(2);
  assert.ok(f.door("Patio").manualOpen, "leaves the player's open door alone");
});

test("Crew caught outside let themselves in and lock up behind them", () => {
  const f = fixture(), i = f.put("Dez", -5, 3);
  f.crew.lockdown.seal();
  f.spawn(3, 13, 0);
  const from = () => f.crew.map.cells.get(f.crew.members[i].anchor);
  f.run(0.5);
  f.crew.lockdown.seal();
  assert.ok(f.crew.lockdown.outside(from()));
  assert.ok(f.run(12, () => !f.crew.lockdown.outside(from())));
  f.run(2);
  assert.ok(f.doors.leaves.every((d) => !d.secured || !d.manualOpen));
  // And they stay in.
  f.run(20, () => { assert.ok(!f.crew.lockdown.outside(from())); });
});

test("Keys do not work with a skitter at the door", () => {
  const f = fixture(), d = f.door("Port mid"), [a] = f.spawn(1, -5, 0);
  f.crew.lockdown.seal();
  f.run(0.1);
  f.crew.lockdown.admit(d);
  assert.ok(!d.manualOpen);
  a.x = -20;
  f.run(0.1);
  f.crew.lockdown.admit(d);
  assert.ok(d.manualOpen);
});

test("Skitters locked out give up on the hull, and back off, which ends the siege", () => {
  const f = fixture(), [a] = f.spawn(1, 9, 0);
  f.crew.lockdown.seal();
  f.attack();
  assert.ok(f.run(12, () => a.climbing));
  assert.ok(f.run(100, () => !a.aboard));
  assert.ok(f.run(8, () => Math.abs(a.x) > 11), "far enough for the guns to bear");
  assert.ok(!f.crew.holds.length);
  // Nothing draws it back to a quiet, parked ship. Leave out passing strangers.
  f.run(90, () => {
    f.h.voices.splice(0, f.h.voices.length, ...f.h.voices.filter((v) => v === a));
    return !f.crew.lockdown.alarm;
  });
  assert.ok(!f.crew.lockdown.alarm && f.door("Port mid").mode === "Auto");
});

test("Touching a door by hand always clears the crew's claim", () => {
  const doors = new CabDoors(structure), d = doors.leaves[0];
  d.mode = "Manual";
  d.secured = "Auto";
  doors.lockdown();
  assert.ok(!d.secured && d.mode === "Manual" && !d.manualOpen);
});
