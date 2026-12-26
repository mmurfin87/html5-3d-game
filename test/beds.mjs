import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Vector3 } from "three";
import { bedAt, bedCells, bedOf, bedsBeside, bedSeat, footOf, headingOf, isBed, nearbyBed } from "../src/beds.ts";
import { Eagle } from "../src/birds.ts";
import { floor, key } from "../src/dogRoutes.ts";
import { layBed, paintCell, tools, validateLayout } from "../src/layout.ts";
import { elevation, person } from "../src/model.ts";
import { longBeds } from "../src/oldBeds.ts";
import { lieInBed } from "../src/passing.ts";
import { Obstacles } from "../src/obstacles.ts";
import { record, restore } from "../src/records.ts";
import { decode } from "../src/saves.ts";
import { bareChassis, camperVan, fitsFloor, homeship, open, semiLayout, Structure, tile, Walker } from "../src/ship.ts";
import { directions } from "../src/staircase.ts";
import { eyes } from "../src/stance.ts";
import { deadSeconds } from "../src/struggle.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { hands } from "./support/hands.mjs";

const tick = 1 / 60, surroundings = { mapped: false, obstacles: new Obstacles() };
function aboard(at = { x: 0, z: -7, deck: 0 }, plan = homeship()) {
  const world = new World(), craft = new Vehicle(new Structure(plan)), voyage = world.launch(craft, surroundings);
  const walker = new Walker({ ...at }, craft);
  const player = hands(walker, world, "Ann", voyage.household.company, voyage.journey);
  voyage.setOff();
  const rider = voyage.board(player.me, walker);
  const run = (seconds) => Array.from({ length: Math.round(seconds * 60) }, () => world.step(tick)).flat();
  return { world, craft, voyage, walker, rider, run, crew: voyage.household.crew, ...player };
}
// Something has them, and they do nothing about it.
const zombie = (p) => ({ skitter: false, attacking: true, surface: 0, delay: 0, grabbed: false, grounded: true, stun: 0, deck: p.deck,
  x: p.x, y: elevation(p.deck), z: p.z, tuck: 0, strike: 0, aboard: true, climbing: false, missing: 0, size: 1, face: 0, maul: 0 });
function maul({ me: { struggle }, walker }) {
  struggle.step(tick, [zombie(walker.p)], true, walker.p);
  assert.ok(struggle.active);
}

test("everyone aboard has a bed from the start, picked at random from those the crew leave free", () => {
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const { me, crew, craft } = aboard(), { deck, x, z, heading } = bedOf(me.bed, craft.structure.plan);
    assert.equal(headingOf(tile(deck, x, z, craft.structure.plan)), heading);
    assert.ok(!crew.members.some((m) => { const b = crew.beds.find((b) => b.id === m.bed); return bedSeat(b) === me.bed; }));
    seen.add(me.bed);
  }
  assert.ok(seen.size > 1);
  // With none to spare, any will do.
  assert.ok(isBed(aboard(undefined, camperVan()).me.bed));
});

test("a player sleeps in the bed beside them, and wakes there from then on", () => {
  const f = aboard(), { me, craft: { seats, structure }, crew, walker, send } = f;
  const bed = crew.beds.find((b) => bedSeat(b) !== me.bed && f.voyage.household.company.vacant(b));
  send({ do: "sit", seat: bedSeat(bed) });
  assert.equal(seats.seat(me.id), undefined, "too far away");
  const { deck, x, z } = bed.entry;
  Object.assign(walker.p, { deck, x, z });
  // In an aisle between two, whichever they lean toward. Either is within reach.
  assert.ok(bedsBeside(walker.p, structure.plan).some((b) => bedSeat(b) === bedSeat(bed)));
  Object.assign(walker.p, { x: x + .1 * Math.sign(bed.x - x), z: z + .1 * Math.sign(bed.z - z) });
  assert.equal(bedSeat(nearbyBed(walker.p, structure.plan)), bedSeat({ deck, x: bed.x, z: bed.z }));
  send({ do: "sit", seat: bedSeat(bed) });
  assert.equal(seats.seat(me.id), bedSeat(bed));
  assert.equal(me.bed, bedSeat(bed));
  assert.ok(eyes(walker, me.id).y < elevation(deck) + 1);
  assert.equal(eyes(walker, me.id).x, bed.x);
  f.run(1);
  assert.equal(seats.seat(me.id), bedSeat(bed));
  send({ do: "stand" });
  assert.equal(seats.seat(me.id), undefined);
  assert.equal(me.bed, bedSeat(bed));
});

test("nobody climbs into a bed one of the crew is asleep in, and crew leave a player's alone", () => {
  const { crew, send, walker, me, craft: { seats }, run } = aboard();
  const i = crew.members.findIndex((_, k) => crew.asleep(k)), bed = crew.bed(i), { deck, x, z } = bed.entry;
  Object.assign(walker.p, { deck, x, z });
  send({ do: "sit", seat: bedSeat(bed) });
  assert.equal(seats.seat(me.id), undefined);
  // Once its owner is up, it is free until they next need it.
  Object.assign(crew.tasks[i], { job: undefined, goal: null, arrived: 0 });
  send({ do: "sit", seat: bedSeat(bed) });
  assert.equal(seats.seat(me.id), bedSeat(bed));
  crew.members[i].energy = .05;
  run(20);
  assert.ok(!crew.asleep(i));
  send({ do: "stand" });
  run(60);
  assert.ok(crew.asleep(i));
});

test("someone a zombie gets the better of is dead for five seconds, then wakes in their last bed", () => {
  const f = aboard({ x: 0, z: 0, deck: 0 }), { me, walker, craft: { seats }, crew, send, run } = f, { struggle } = me, { bed } = me;
  maul(f);
  me.loadout.drawn = "rifle";
  const lost = run(4.3).filter((e) => e.is === "lost");
  assert.deepEqual(lost, [{ is: "lost", who: me.id, by: "zombie" }]);
  const { x, z } = walker.p;
  send({ do: "move", x: 1, z: 0, held: false, run: false, effort: 1, dig: false });
  send({ do: "sit", seat: "driver" });
  run(deadSeconds - 1);
  assert.ok(struggle.lost && !crew.players.length);
  assert.deepEqual([walker.p.x, walker.p.z, seats.seat(me.id)], [x, z, undefined]);
  run(1);
  assert.ok(!struggle.helpless && struggle.cooldown > 0);
  assert.equal(me.bed, bed);
  assert.equal(seats.seat(me.id), bed);
  const { entry } = crew.beds.find((b) => bedSeat(b) === bed);
  assert.deepEqual({ ...walker.p }, { deck: entry.deck, x: entry.x, z: entry.z });
  assert.equal(me.loadout.drawn, undefined);
});

test("an eagle flies off with whoever does not get loose", () => {
  const f = aboard({ x: 5, z: 2, deck: 0 }), { me, walker, voyage, run } = f, eagle = new Eagle();
  const feet = new Vector3(5, elevation(0), 2);
  Object.assign(eagle, { phase: "grip", time: 0, catch: { victim: walker.p, kind: "player", feet } });
  eagle.p.copy(feet).setY(feet.y + 2.35);
  eagle.goal.copy(eagle.p);
  eagle.v.set(0, 0, 1);
  voyage.outdoors.flock.eagles.members.push(eagle);
  run(4.4);
  const { lost } = me.struggle;
  assert.equal(lost?.by, "eagle");
  run(4);
  assert.ok(lost.flight.offset.x > 15 && lost.flight.offset.y > 8, "far out over the side");
  run(1.2);
  assert.ok(!me.struggle.lost && !eagle.catch);
  assert.equal(f.craft.seats.seat(me.id), me.bed);
});

test("a bed that is taken or gone gives way to another", () => {
  const f = aboard({ x: 0, z: 0, deck: 0 }), { me, world, voyage, craft: { seats, structure }, run } = f, { bed } = me;
  const bo = world.join("Bo");
  voyage.board(bo, new Walker(voyage.berth, f.craft));
  assert.ok(isBed(bo.bed) && bo.bed !== bed);
  seats.take(bed, bo.id);
  maul(f);
  run(4.3 + deadSeconds);
  assert.ok(isBed(seats.seat(me.id)) && seats.seat(me.id) !== bed);
  // Take out every bed. There is nowhere to wake but the cab.
  const plan = { ...structure.plan };
  for (const { deck, x, z } of f.crew.beds) plan[[deck, x, z].join()] = "floor";
  seats.clear();
  voyage.install(plan);
  assert.equal(me.bed, undefined);
  me.struggle.cooldown = 0;
  Object.assign(f.walker.p, { x: 0, z: 0, deck: 0 });
  maul(f);
  run(4.3 + deadSeconds);
  assert.ok(!me.struggle.lost);
  assert.deepEqual({ ...f.walker.p }, voyage.berth);
});

test("the last bed is saved, and a save without one picks another", () => {
  const { world, me } = aboard(), raw = JSON.parse(JSON.stringify(record(world))), { bed } = me;
  me.bed = undefined;
  restore(world, decode(JSON.stringify(raw)), surroundings);
  assert.equal(me.bed, bed);
  delete raw.players[0].bed;
  restore(world, decode(JSON.stringify(raw)), surroundings);
  assert.ok(isBed(me.bed));
  raw.players[0].bed = "bed:9,9,9";
  assert.throws(() => decode(JSON.stringify(raw)));
});

const allBeds = (plan) => [0, 1, 2].flatMap((deck) => Array.from({ length: 135 }, (_, i) => ({ deck, x: i % 9 - 4, z: Math.floor(i / 9) - 7 })))
  .flatMap((p) => headingOf(tile(p.deck, p.x, p.z, plan)) ? [bedAt(p, plan)] : []);
const sidesOf = (bed) => [bed, footOf(bed)].flatMap(({ deck, x, z }) => [-1, 1].map((s) =>
  ({ deck, x: x + s * directions[bed.heading].z, z: z + s * directions[bed.heading].x })));

test("every vehicle's beds are two cells long, solid at both ends, and open along one side", () => {
  for (const [plan, count] of [[homeship(), 7], [camperVan(), 2], [semiLayout(), 2]]) {
    validateLayout(plan);
    const beds = allBeds(plan), { nodes } = floor(new Vehicle(new Structure(plan)).doors);
    assert.equal(beds.length, count);
    for (const bed of beds) {
      const foot = footOf(bed);
      assert.equal(Math.hypot(bed.x - foot.x, bed.z - foot.z), 1);
      assert.deepEqual(bedAt(foot, plan), bed);
      for (const { deck, x, z } of [bed, foot]) assert.ok(!open(deck, x, z, plan) && !fitsFloor({ deck, x, z }, plan));
      assert.ok(sidesOf(bed).some((p) => nodes.some((n) => key(n) === key(p))), key(bed));
    }
  }
  // The way down the middle of the Habitat is clear up to the beds along the stern.
  for (let z = -6; z <= 5; z++) assert.ok(open(1, 0, z, homeship()));
});

test("a sleeper lies along the bed, wholly on it, with their head on the pillow", () => {
  for (const [heading, { x: dx, z: dz }] of Object.entries(directions)) {
    const { actor, limbs, shadow } = person(), bed = { deck: 1, x: 1, z: 2, heading };
    lieInBed({ actor, limbs, shadow }, bed);
    actor.updateMatrixWorld(true);
    const size = new Box3();
    for (const part of actor.children) if (part.visible) size.expandByObject(part, true);
    const ends = [size.min, size.max].map((p) => (p.x - 1) * dx + (p.z - 2) * dz).sort((a, b) => a - b);
    assert.ok(ends[0] > -1.5 && ends[1] < .5, heading + " " + ends);
    assert.ok(ends[1] - ends[0] > 1.7, "at full length, not " + (ends[1] - ends[0]));
    for (const p of [size.min, size.max]) assert.ok(Math.abs((p.x - 1) * dz + (p.z - 2) * dx) < .5);
    const crown = actor.localToWorld(new Vector3(0, 1, 0));
    assert.ok(Math.abs((crown.x - 1) * dx + (crown.z - 2) * dz - .31) < .2, "their head is on the pillow");
  }
});

test("a player in bed looks along it from the pillow", () => {
  const { walker, me, craft: { seats, structure } } = aboard();
  for (const bed of allBeds(structure.plan)) {
    seats.take(bedSeat(bed), me.id);
    const { yaw } = bedOf(bedSeat(bed), structure.plan), foot = footOf(bed), at = eyes(walker, me.id);
    assert.deepEqual([at.x, at.z], [bed.x, bed.z]);
    assert.ok(Math.abs(-Math.sin(yaw) - (foot.x - bed.x)) < 1e-9 && Math.abs(-Math.cos(yaw) - (foot.z - bed.z)) < 1e-9);
  }
});

test("the editor lays a bed on two free cells, turns it and takes it all away", () => {
  const laid = layBed({}, 1, -1, 0, "S");
  assert.deepEqual(laid, { plan: { "1,-1,0": "bedS", "1,-1,-1": "foot" }, bed: { deck: 1, x: -1, z: 0, heading: "S" } });
  validateLayout(laid.plan);
  // Tap either end to turn it about its pillow. The spawn is to starboard, so nothing
  // goes there.
  let { plan } = laid;
  const seen = [];
  for (const end of ["foot", "head", "foot"]) {
    const bed = bedAt({ deck: 1, x: -1, z: 0 }, plan), at = end === "foot" ? footOf(bed) : bed;
    ({ plan } = layBed(plan, 1, at.x, at.z));
    validateLayout(plan);
    assert.equal(allBeds(plan).length, 8);
    seen.push(bedAt({ deck: 1, x: -1, z: 0 }, plan).heading);
  }
  assert.deepEqual(seen, ["N", "E", "S"]);
  // It goes the next way that fits if something is in the way of the one asked for.
  assert.equal(layBed({ "1,-1,1": "locker" }, 1, -1, 0, "N").bed.heading, "E");
  // Neither end may be on anything else.
  assert.throws(() => layBed({}, 1, -3, 1), /tree/);
  assert.throws(() => layBed({ "1,-1,1": "locker", "1,-1,-1": "locker", "1,-2,0": "locker" }, 1, -1, 0), /Clear locker/);
  // Painting over either end removes both, and leaves nothing behind in the layout.
  ({ plan } = laid);
  assert.deepEqual(paintCell(plan, 1, -1, 0, "floor"), {});
  assert.deepEqual(paintCell(plan, 1, -1, -1, "floor"), {});
  assert.deepEqual(paintCell(plan, 1, -1, -1, "table"), { "1,-1,-1": "table" });
  const gone = paintCell({}, 1, 0, 6, "floor");
  validateLayout(gone);
  assert.deepEqual(gone, { "1,0,7": "floor", "1,0,6": "floor" });
  assert.deepEqual(layBed(gone, 1, 0, 7, "S").plan, {});
});

test("a bed cannot cut a vehicle in two, except one that is still being built", () => {
  const narrow = Object.fromEntries([-2, -1, 1, 2, 4].map((x) => [`1,${x},3`, "wall"]));
  validateLayout(narrow);
  assert.throws(() => layBed(narrow, 1, 0, 3), /unreachable/);
  const bare = { ...bareChassis(), levels: "1", "0,2,2": "floor", "0,2,3": "floor" };
  assert.throws(() => validateLayout(bare));
  assert.deepEqual(layBed(bare, 0, 2, 2).plan, { ...bare, "0,2,2": "bedN", "0,2,3": "foot" });
  assert.throws(() => layBed(bare, 0, 2, 4), /needs floor/);
  assert.deepEqual(paintCell(layBed(bare, 0, 2, 2).plan, 0, 2, 3, "void"), { ...bareChassis(), levels: "1", "0,2,2": "floor" });
});

// A save as it was when a bed was one cell long: no word of how long beds are.
function oldSave(layout, change = () => {}) {
  const save = JSON.parse(JSON.stringify(record(aboard().world)));
  delete save.world.bed;
  save.vehicles[0].layout = layout;
  change(save.vehicles[0], save.players[0]);
  return JSON.stringify(save);
}

test("a save of the factory truck with short beds gets the new plan, and everyone keeps their bed", () => {
  const was = [["1:-2,7", "1:-4,7"], ["1:1,7", "1:2,7"], ["1:2,7", "1:4,7"], ["1:2,4", "1:3,4"]];
  const raw = oldSave({}, (ship, player) => {
    ship.crew.members.forEach((m, i) => { m.bed = was[i][0]; });
    ship.journey.lights.bunks = ["-1,7", "0,7"];
    // They were getting out of the middle bed, at what is now its foot.
    Object.assign(player, { bed: "bed:1,-2,4", at: { deck: 1, x: 0.1, z: 6.2 } });
  });
  const save = decode(raw), { vehicles: [ship], players: [player] } = save;
  assert.deepEqual(ship.layout, {});
  assert.equal(save.world.bed, bedCells);
  assert.deepEqual(ship.crew.members.map((m) => m.bed), was.map(([, now]) => now));
  assert.deepEqual(ship.journey.lights.bunks, ["-2,7", "0,7"]);
  assert.equal(player.bed, "bed:1,-3,4");
  assert.ok(fitsFloor(player.at, {}) && Math.hypot(player.at.x - .1, player.at.z - 6.2) < 1.3, JSON.stringify(player.at));
  // Reading it again changes nothing.
  assert.deepEqual(decode(JSON.stringify(save)), save);
  const { world, voyage, crew, walker, me, run } = aboard();
  restore(world, save, surroundings);
  assert.deepEqual(crew.members.map((m) => m.bed), was.map(([, now]) => now));
  assert.equal(me.bed, "bed:1,-3,4");
  run(5);
  assert.ok(fitsFloor(walker.p, voyage.craft.structure.plan));
});

test("whoever was asleep when an old save was made wakes somewhere they can stand", () => {
  const save = decode(oldSave({}, (ship, player) => {
    // Beside the old beds, which is where everyone in one was.
    ship.crew.members.forEach((m, i) => Object.assign(m, { bed: `1:${i - 2},7`, x: i - 2, z: 6, deck: 1, anchor: `1:${i - 2},6`, transit: "", energy: .1 }));
    Object.assign(player, { away: true, at: { deck: 1, x: 2, z: 6 } });
  }));
  assert.ok(fitsFloor(save.players[0].at, {}));
  const f = aboard();
  restore(f.world, save, surroundings);
  f.run(20);
  for (const [i, m] of f.crew.members.entries()) {
    assert.ok(Number.isInteger(m.deck) ? fitsFloor(m, {}) : true, m.name + " " + JSON.stringify([m.x, m.z]));
    assert.ok(f.crew.bed(i));
  }
});

test("the van and the semi keep both their beds from an old save", () => {
  for (const plan of [camperVan(), semiLayout()]) {
    const old = { ...plan, "0,-3,-3": "bed", "0,-3,-2": "bed" };
    delete old["0,-3,-4"];
    delete old["0,-2,-2"];
    assert.deepEqual(longBeds(old).plan, plan);
  }
});

test("each old bed in a custom layout gets a foot where it is least in the way, or is taken out", () => {
  // Placed by the player in the lounge, where the middle of the deck stays clear.
  const { plan, moved } = longBeds({ "1,-2,-1": "bed" });
  validateLayout(plan);
  assert.equal(allBeds(plan).length, 8);
  const bed = bedAt({ deck: 1, x: -2, z: -1 }, plan), foot = footOf(bed);
  assert.deepEqual([bed.x, bed.z], [-2, -1], "it stays under the pillow");
  assert.notEqual(foot.x, 0);
  assert.ok(moved.some(([from, to]) => from.x === -2 && from.z === -1 && to.x === -2 && to.z === -1));
  // Something else stands where the factory has beds now, so those stay where they were.
  const kept = longBeds({ "1,-4,6": "plant", "wall,1,4,7,x": "desk,window,shelf" }).plan;
  validateLayout(kept);
  assert.equal(kept["1,-4,6"], "plant");
  assert.equal(kept["wall,1,4,7,x"], "desk,window,shelf");
  assert.equal(allBeds(kept).length, 7);
  // A bed taken out before stays out.
  const six = longBeds({ "1,-1,7": "floor" }).plan;
  validateLayout(six);
  assert.equal(allBeds(six).length, 6);
  // Shut in on every side, there is no room for a foot, nor for anyone to stand.
  const shut = { "1,4,0": "bed", "1,3,0": "plant", "1,4,-1": "plant", "1,4,1": "plant", "wall,1,4,0,x": "solid,shelf,shelf" };
  const lost = longBeds(shut);
  validateLayout(lost.plan);
  assert.equal(allBeds(lost.plan).length, 7);
  assert.equal(lost.plan["1,4,0"], "plant");
  assert.deepEqual(lost.moved.at(-1), [{ deck: 1, x: 4, z: 0 }, undefined]);
  // With only the spawn beside it, which has to stay clear, it becomes floor.
  const nook = longBeds({ "1,1,0": "bed", "1,2,0": "table", "1,1,1": "table", "1,2,1": "table", "1,1,-1": "table", "1,2,-1": "table" }).plan;
  validateLayout(nook);
  assert.equal(tile(1, 1, 0, nook), "floor");
  // A plan with long beds is left alone.
  assert.equal(longBeds(kept).plan, kept);
});

test("no old layout with beds in it is lost, whatever they are beside", () => {
  let seed = 5;
  const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
  let tried = 0, short = 0;
  while (tried < 150) {
    const old = {};
    for (let i = 0; i < 12; i++) old[[random(3), random(9) - 4, random(15) - 7].join()] = ["bed", "bed", "bed", "locker", "plant", "wall", "floor"][random(7)];
    // Only plans that would have loaded: a one-cell bed blocked the way like a plant does.
    const factory = Object.fromEntries([-2, -1, 0, 1, 2].map((x) => [`1,${x},7`, "plant"]).concat([["1,-2,4", "plant"], ["1,2,4", "plant"]],
      [-4, -2, 0, 2, 4].map((x) => [`1,${x},6`, "floor"]), [-4, 4].map((x) => [`1,${x},7`, "floor"]), [-3, 3].map((x) => [`1,${x},4`, "floor"])));
    const solid = { ...factory, ...Object.fromEntries(Object.entries(old).map(([k, v]) => [k, v === "bed" ? "plant" : v])) };
    try { validateLayout(solid); } catch { continue; }
    tried++;
    const { plan, moved } = longBeds(old);
    validateLayout(plan);
    const kept = moved.filter(([, to]) => to).length;
    assert.equal(allBeds(plan).length, kept);
    short += moved.length - kept;
  }
  assert.ok(short < 150, short + " beds lost");
});
