import test from "node:test";
import assert from "node:assert/strict";
import {horde} from "../src/horde.ts";
import {canPounce, underside} from "../src/skitter.ts";
import {CabDoors} from "../src/doors.ts";
import {Crew} from "../src/crew.ts";
import {Pack} from "../src/dogs.ts";
import {Struggle, requiredPresses} from "../src/struggle.ts";
import {roadHeight} from "../src/exterior.ts";
import {elevation} from "../src/model.ts";
import {Structure, homeship} from "../src/ship.ts";
import { stepDoors } from "./support/walk.mjs";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());

// Crawling has some chance in it. Give each test the same luck every time.
const random = Math.random;
test.beforeEach(() => {
  let seed = 7;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
});
test.after(() => { Math.random = random; });

function fixture(pose, player, road = false) {
  const doors = new CabDoors(structure), grip = new Struggle();
  const h = horde(structure, [{x: 6, z: -5, heading: 0, count: 1, skitter: true}]);
  const a = h.voices[0];
  Object.assign(a, pose);
  // Someone keeps hold of the other end of every door.
  function run(seconds, each) {
    for (let i = 0; i < seconds * 60; i++) {
      stepDoors(doors, {deck: -2, x: 0, z: -13}, 0, 0, 1 / 60);
      h.step(1 / 60, 0, false, undefined, undefined, undefined, people(road ? player : undefined, road ? undefined : player), 0, doors);
      grip.step(1 / 60, h.voices, !player.guarded);
      if (each?.(i) || grip.active) return true;
    }
  }
  return {a, h, doors, grip, run, door: name => doors.leaves.find(d => d.name === name)};
}
const floor = (x, z) => ({x, z, y: 0, deck: 0, aboard: true, grounded: true, surface: 0, waypoint: {deck: 0, x, z}});
const ceiling = (x, z) => ({x, z, y: underside(0, x), deck: 0, aboard: true, surface: Math.PI, tuck: 1, waypoint: {deck: 0, x, z}});
const hull = (x, z) => ({x, z, y: 1.24, aboard: true, climbing: true, surface: Math.PI / 2, tuck: 1, yaw: -Math.PI / 2});
const road = (x, z) => ({x, z, y: roadHeight});

for (const [name, pose, player, onRoad] of [
  ["the floor", floor(0, 0), {deck: 0, x: 0, z: 2}],
  ["the ceiling", ceiling(0, 0), {deck: 0, x: 0, z: 2}],
  ["the hull, at the gangway", hull(4.72, 1), {deck: 0, x: 5, z: 2.5}],
  ["the hull, at the lower gangway", hull(4.72, 1), {deck: -1, x: 7, z: 1}],
  ["the hull, at the patio", hull(3.4, -7.72), {deck: 0, x: 2, z: -9}],
  ["the road", road(12, 0), {deck: -2, x: 13.8, z: 0}, true],
]) test("a Skitter leaps from " + name, () => {
  const f = fixture(pose, player, onRoad);
  let leapt = false;
  assert.ok(f.run(3, () => {
    leapt ||= !!f.a.pounce;
  }));
  const height = f.a.y - elevation(player.deck);
  assert.ok(leapt && height > .5 && height < 1.5, "it catches hold at the face, not the feet: " + height);
  assert.ok(f.a.deck === player.deck && Math.hypot(f.a.x - player.x, f.a.z - player.z) < .55);
  // The view of the grab carries on from there.
  assert.deepEqual(f.grip.from, {x: f.a.x, y: f.a.y, z: f.a.z});
});

test("stepping aside during the leap makes it miss", () => {
  const player = {deck: 0, x: 0, z: 1}, f = fixture(floor(0, -1), player);
  f.run(1, () => {
    if (f.a.pounce?.elapsed > .45) player.x = 1.5;
    return f.a.stun > 0;
  });
  assert.ok(f.a.stun > 0 && !f.grip.active);
  assert.ok(f.run(4), "and it tries again");
});

// Someone on the move is only caught where the leap crosses their path.
for (const [name, from, dx, dz, caught] of [
  ["walking away", floor(0, -1), 0, 2.9, false],
  ["walking across", floor(0, -1), 2.9, 0, false],
  ["walking into it", floor(0, -1), 0, -2.9, true],
  ["walking out from under it", ceiling(0, 1), 0, 2.9, false],
  ["barely moving", floor(0, -1), .8, 0, true],
]) test("a leap at someone " + name + (caught ? " catches them" : " misses"), () => {
  const player = {deck: 0, x: 0, z: 1}, f = fixture(from, player);
  f.run(2, () => {
    if (f.a.pounce?.elapsed >= .4) {
      player.x += dx / 60;
      player.z += dz / 60;
    }
    return f.a.stun > 0;
  });
  assert.equal(f.grip.active, caught);
  assert.equal(f.a.stun > 0, !caught);
});

test("nobody is grabbed without a leap to see coming, however close", () => {
  for (const pose of [floor(0, .6), ceiling(0, 1)]) {
    const f = fixture(pose, {deck: 0, x: 0, z: 1});
    let i = 0;
    assert.ok(f.run(2, () => (i++, f.grip.active)));
    assert.ok(i > 24 && i < 60, String(i));
  }
});

// One on the roof, with a player beside it and a pet in the greenhouse below.
function rooftop(player) {
  const h = horde(structure, [{x: 6, z: -5, heading: 0, count: 1, skitter: true}]), a = h.voices[0];
  const pet = {deck: 2, x: 2, z: 0}, doors = new CabDoors(structure);
  doors.setAuto(false);
  Object.assign(a, {x: 0, y: elevation(3), z: 1.5, aboard: true, climbing: true, surface: Math.PI / 2, tuck: 1});
  const step = () => h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, player), 0, doors, undefined, undefined, [pet]);
  return {a, pet, doors, step};
}
test("it stays fixated on its prey for a while, then takes whoever is nearest", () => {
  const player = {deck: 3, x: 0, z: 0, guarded: true}, {a, pet, doors, step} = rooftop(player);
  step();
  assert.ok(a.prey === pet && a.fixation >= 10 && a.fixation <= 16, "it cannot have the player yet, so it wants the pet");
  player.guarded = false;
  a.watches = true; // So that it stays on the roof.
  const seconds = a.fixation;
  let time = 0, near = false;
  for (; !a.pounce && time < 30; time += 1 / 60) {
    // Always right beside it.
    Object.assign(player, {x: a.x, z: a.z + 1});
    near ||= canPounce(a, player, structure.plan, doors);
    step();
  }
  assert.ok(near, "it could have had them sooner");
  assert.ok(Math.abs(time - seconds) < .1, time + " of " + seconds);
  assert.ok(a.pounce.to.deck === 3 && !a.prey);
});

test("it gives up on a player who is out of reach for now", () => {
  const player = {deck: 3, x: 0, z: 4}, {a, pet, step} = rooftop(player);
  step();
  assert.ok(!a.prey && a.mark === "p1" && a.fixation);
  player.guarded = true;
  step();
  assert.equal(a.prey, pet);
});

test("a watcher lies still on the glass above its prey", () => {
  const {a, pet, step} = rooftop({deck: 0, x: 0, z: 0, guarded: true});
  step();
  assert.equal(a.prey, pet);
  Object.assign(a, {watches: true, fixation: 60});
  for (let i = 0; i < 600; i++) step();
  const above = () => a.y > elevation(2) + 1.5 && Math.hypot(a.x - pet.x, a.z - pet.z) < 1.6;
  assert.ok(above());
  const {x, y, z} = a;
  for (let i = 0; i < 300; i++) step();
  assert.deepEqual([a.x, a.y, a.z], [x, y, z]);
  // It follows them along.
  pet.z = -4;
  for (let i = 0; i < 600; i++) step();
  assert.ok(above());
});

test("it leaves a guarded player alone", () => {
  const f = fixture(floor(0, 0), {deck: 0, x: 0, z: 2, guarded: true});
  assert.ok(!f.run(5, () => f.a.pounce || f.a.attacking));
});

test("an open door is a way through, and walls and shut doors are not", () => {
  const f = fixture(hull(4.72, 0), {deck: 0, x: 3, z: 0});
  const mid = f.door("Starboard mid"), inside = {deck: 0, x: 3, z: 0};
  mid.setMode("Manual");
  assert.ok(!canPounce(f.a, inside, structure.plan, f.doors));
  mid.press();
  mid.open = 1;
  assert.ok(canPounce(f.a, inside, structure.plan, f.doors));
  f.a.z = 1.2;
  assert.ok(!canPounce(f.a, inside, structure.plan, f.doors));
  // And back out again.
  assert.ok(canPounce({x: 4, y: 1.68, z: 0}, {deck: 0, x: 5, z: .3}, structure.plan, f.doors));
  assert.ok(!canPounce({x: 4, y: 1.68, z: 2}, {deck: 0, x: 5, z: 2}, structure.plan, f.doors));
  // Never through a floor.
  assert.ok(!canPounce({x: 0, y: 1.68, z: 0}, {deck: 1, x: 0, z: 0}, structure.plan, f.doors));
  assert.ok(!canPounce({x: 5, y: -3, z: 0}, {deck: 0, x: 5, z: 0}, structure.plan, f.doors));
});

for (const from of [1.5, 3.5]) test("on the hull it takes the nearest open door, whichever way round - " + from, () => {
  const f = fixture(hull(4.72, from), {deck: 0, x: 0, z: 1, guarded: true});
  f.doors.setAuto(false);
  for (const name of ["Starboard mid", "Starboard aft"]) f.door(name).press();
  stepDoors(f.doors, {deck: -2, x: 0, z: -13}, 0, 0, 1);
  let far = 0;
  assert.ok(f.run(8, () => {
    if (f.a.climbing) far = Math.max(far, Math.abs(f.a.z - from));
    return !f.a.climbing;
  }));
  assert.ok(far <= 1.6, String(far));
});

test("it walks up to an automatic door, which opens, and only then goes in", () => {
  const f = fixture(hull(4.72, 2.4), {deck: 0, x: 0, z: 5, guarded: true}), aft = f.door("Starboard aft");
  let opened;
  assert.ok(f.run(8, () => {
    if (!opened && aft.open) opened = f.a.z;
    assert.ok(!f.a.search?.entering || aft.open);
    return !f.a.climbing;
  }));
  assert.ok(opened > 4.2 && f.a.z === 5, String(opened));
});

test("it passes a locked door, and takes one the crew locked while a press holds it open", () => {
  for (const pressed of [false, true]) {
    const f = fixture(hull(4.72, -2), {deck: 0, x: 0, z: 1, guarded: true});
    f.doors.setAuto(false);
    const mid = f.door("Starboard mid");
    mid.secured = "Auto";
    const entered = f.run(5, () => {
      if (pressed && f.a.z > -1.2 && !mid.open) mid.press();
      return !f.a.climbing;
    });
    assert.equal(!!entered, pressed);
    if (!pressed) assert.ok(f.a.search.checked.has("Starboard mid"));
  }
});

test("it doubles back when a door opens behind it", () => {
  const f = fixture(hull(4.72, .2), {deck: 0, x: 0, z: 1, guarded: true});
  f.doors.setAuto(false);
  f.run(1.5, () => f.a.z > 2);
  assert.ok(f.a.climbing && f.a.z > .5);
  f.door("Starboard mid").press();
  assert.ok(f.run(6, () => !f.a.climbing));
  assert.ok(Math.abs(f.a.z) < .01);
});

test("it goes out through a door after someone on the gangway", () => {
  const f = fixture(ceiling(2, 0), {deck: 0, x: 5, z: 2.5});
  assert.ok(f.run(12));
  assert.ok(f.a.x > 4.5);
  for (let i = 0; i < requiredPresses; i++) f.grip.press();
  // Thrown off outside, it goes back to the hull.
  f.grip.cooldown = 0;
  let clung = false;
  for (let i = 0; i < 400 && !clung; i++) {
    f.h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, {deck: 0, x: 0, z: 0, guarded: true}), 0, f.doors);
    f.grip.step(1 / 60, f.h.voices, true);
    clung = f.a.climbing && f.a.y > .5;
  }
  assert.ok(clung && !f.a.grounded && f.a.x < 5);
});

test("crew are grabbed from the floor and from the hull", () => {
  for (const [pose, x, z] of [[floor(0, -2), 0, 0], [hull(4.72, 1), 5, 2]]) {
    const pack = new Pack(new CabDoors(structure)), crew = new Crew(pack);
    const h = horde(structure, [{x: 6, z: -5, heading: 0, count: 1, skitter: true}]), a = h.voices[0];
    Object.assign(a, pose);
    crew.members.forEach((m, i) => {
      if (m.name !== "Theo") return void (m.down = 1e9);
      const anchor = x + "," + z;
      assert.ok(crew.map.cells.has(anchor));
      Object.assign(m, {x, z, deck: 0, anchor, transit: ""});
      Object.assign(crew.tasks[i], {job: undefined, goal: null, waypoint: null, paused: 1e9});
    });
    const theo = crew.members.find(m => m.name === "Theo");
    let height;
    for (let i = 0; i < 180 && !crew.holds[0]?.latched; i++) {
      h.step(1 / 60, 0, false, undefined, undefined, undefined, undefined, 0, pack.doors, undefined, undefined, crew.prey);
      crew.step(1 / 60, {hour: 14, jobs: () => [], defense: h});
      if (crew.holds[0]) height ??= a.y;
      else Object.assign(theo, {x, z, anchor: x + "," + z, transit: ""}); // Rooted to the spot.
    }
    assert.ok(crew.holds[0]?.latched);
    assert.ok(height > .5 && height < 1.5, "it carries on from mid-leap: " + height);
  }
});
