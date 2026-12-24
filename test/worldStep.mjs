import test from "node:test";
import assert from "node:assert/strict";
import { GroundTracks } from "../src/groundTracks.ts";
import { Obstacles } from "../src/obstacles.ts";
import { airtime, conversations } from "../src/radio.ts";
import { Structure, Walker, camperVan, homeship, semiLayout } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { hands } from "./support/hands.mjs";

const tick = 1 / 60;
// A world with someone in it and a vehicle on autopilot.
function setOut(plan = homeship()) {
  const world = new World(), craft = new Vehicle(new Structure(plan));
  const voyage = world.launch(craft, { mapped: false, obstacles: new Obstacles(), tracks: new GroundTracks() });
  const { journey: j } = voyage, walker = new Walker({ x: 0, z: -7, deck: 0 }, craft);
  world.weather.seed = 7;
  world.weather.cells.length = 0;
  Object.assign(j, { stepsRequestedUp: true, stairLift: 1, requested: false, extension: 0, autopilot: true, speed: j.cruise });
  const player = hands(walker, world, "Ann", undefined, j);
  voyage.board(player.me, walker);
  return { world, craft, voyage, j, walker, ...player,
    run(seconds) {
      const events = [];
      for (let i = 0; i < Math.round(seconds * 60); i++) events.push(...world.step(tick));
      return events;
    } };
}

test("one step moves time, weather, power, temperature and the vehicle together", () => {
  const { world, voyage, j, run } = setOut(), { weather, clock, band } = world;
  const before = { hour: clock.hour, climate: weather.climateTime, stored: j.charge, rooms: { ...j.rooms } };
  run(5);
  assert.ok(Math.abs(clock.hour - before.hour - .5) < 1e-6);
  assert.ok(Math.abs(weather.climateTime - before.climate - 5) < 1e-6);
  assert.ok(Math.abs(band.time - 5) < 1e-6);
  assert.ok(j.distance > 5);
  assert.ok(voyage.travel > 0);
  assert.notEqual(j.charge, before.stored);
  assert.notDeepEqual({ ...j.rooms }, before.rooms);
  assert.equal(voyage.receiver.online.scanner, true);
  assert.ok(voyage.receiver.rays.length > 0);
});

test("a stopped world changes nothing", () => {
  const { world, j, me, run } = setOut();
  const state = () => JSON.stringify([world.clock, world.weather, world.band.time, j]);
  run(1);
  const before = state();
  for (const p of world.players) p.controls.attention = "pause";
  assert.deepEqual(run(1), []);
  assert.equal(state(), before);
  for (const p of world.players) p.controls.attention = "ship";
  world.players.splice(world.players.indexOf(me), 1);
  run(1);
  assert.equal(state(), before, "nobody is there");
  world.keepsRunning = true;
  run(1);
  assert.notEqual(state(), before);
});

test("anyone can speed up time for everyone, but the radio keeps real time", () => {
  const { world, j, send, run } = setOut(), { clock, band, weather } = world;
  send({ do: "pace", fast: true });
  assert.equal(world.rate, 8);
  const { hour } = clock, { distance } = j, { climateTime } = weather;
  run(1);
  assert.ok(Math.abs(clock.hour - hour - .8) < 1e-6);
  assert.ok(Math.abs(weather.climateTime - climateTime - 8) < 1e-6);
  assert.ok(j.distance - distance > 6 * j.speed);
  assert.ok(Math.abs(band.time - 1) < 1e-6);
  send({ do: "pace", fast: "yes" });
  assert.equal(world.rate, 1);
});

test("lightning is reported with where the vehicle was, and trips its circuits", () => {
  const { world, j, run } = setOut();
  assert.ok(world.weather.trigger("Thunderstorm", 0, 60));
  world.climateRate = 10;
  const struck = [], original = j.lightning.bind(j);
  j.lightning = (target) => { struck.push(target); original(target); };
  const events = run(40).filter((e) => e.is === "strike");
  assert.ok(events.length, "the storm never struck");
  for (const { strike, distance } of events) {
    assert.ok(strike.time >= 0 && distance > 0 && distance <= j.distance);
  }
  assert.ok(struck.length);
  assert.ok(struck.every((target) => events.some((e) => e.strike.target === target)));
});

test("falling snow settles on the vehicle, and its tires press tracks", () => {
  const { world, craft, voyage, run } = setOut(), start = craft.snow.deposits.at(-1).depth;
  world.weather.trigger("Blizzard", 0, 60);
  world.climateRate = 10;
  run(30);
  assert.ok(craft.snow.deposits.at(-1).depth > start);
  assert.ok(voyage.surroundings.tracks.batches.some((b) => b.count > 0));
});

test("a radar warning sounds the siren until the power goes", () => {
  const { craft: { consoles: { siren } }, voyage, j, run } = setOut(), { receiver } = voyage;
  run(1);
  assert.equal(siren.glow(0, true), 0);
  receiver.rotation = { x: 0, y: 900, difference: 90, time: 1e9 };
  run(tick);
  assert.equal(siren.glow(1, true), 1);
  siren.clear();
  run(tick);
  assert.equal(siren.glow(2, true), 0);
  j.switches.scanner = false;
  run(tick);
  assert.equal(receiver.online.scanner, false);
  assert.equal(receiver.rotation, undefined);
});

test("everyone hears the same conversations, at the same moment", () => {
  const { world: { band }, run } = setOut();
  run(6.1);
  const first = band.event;
  assert.ok(first.start <= band.time && !first.triggered);
  band.call(4, 6);
  assert.deepEqual([band.event.channel, band.event.turns, band.event.triggered], [4, conversations[6], true]);
  const { start } = band.event;
  assert.ok(start > band.time);
  band.step(airtime(conversations[6]));
  assert.equal(band.event.start, start);
  band.step(80);
  assert.ok(!band.event.triggered);
});

test("a semi stops for anyone standing on its trailer", () => {
  const { world, j, voyage, craft, run } = setOut(semiLayout());
  run(1);
  assert.ok(j.speed > 0);
  voyage.board(world.join("Bo"), new Walker({ x: 0, z: 5, deck: -2 }, craft));
  run(3);
  assert.deepEqual([j.autopilot, j.speed], [false, 0]);
});

test("changing the layout straightens the trailer and keeps a van's steps up", () => {
  const { j, voyage, craft, run } = setOut(semiLayout());
  j.trailerAngle = .3;
  voyage.install(semiLayout());
  assert.equal(j.trailerAngle, .3);
  j.stairLift = 0;
  voyage.install(camperVan());
  assert.deepEqual([j.trailerAngle, j.stairLift, j.stepsRequestedUp], [0, 1, true]);
  assert.equal(craft.structure.plan.vehicle, "van");
  run(1);
  assert.ok(Object.values(j.rooms).every(Number.isFinite));
});

test("two vehicles share the time and weather but drive separately", () => {
  const { world, j, run } = setOut();
  const other = world.launch(new Vehicle(new Structure(camperVan())), { mapped: false });
  const { hour } = world.clock;
  run(2);
  assert.ok(Math.abs(world.clock.hour - hour - .2) < 1e-6);
  assert.ok(j.distance > 1);
  assert.equal(other.journey.distance, 0);
  assert.equal(other.travel, 0);
  assert.notEqual(other.receiver, world.voyages[0].receiver);
});
