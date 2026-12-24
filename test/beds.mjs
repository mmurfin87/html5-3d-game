import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { bedOf, bedSeat, isBed, nearbyBed } from "../src/beds.ts";
import { Eagle } from "../src/birds.ts";
import { elevation } from "../src/model.ts";
import { Obstacles } from "../src/obstacles.ts";
import { record, restore } from "../src/records.ts";
import { decode } from "../src/saves.ts";
import { camperVan, homeship, Structure, tile, Walker } from "../src/ship.ts";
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
    const { me, crew, craft } = aboard(), { deck, x, z } = bedOf(me.bed);
    assert.equal(tile(deck, x, z, craft.structure.plan), "bed");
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
