import test from "node:test";
import assert from "node:assert/strict";
import { perform } from "../src/commands.ts";
import { GroundTracks } from "../src/groundTracks.ts";
import { Obstacles } from "../src/obstacles.ts";
import { record, restore } from "../src/records.ts";
import { decode } from "../src/saves.ts";
import { camperVan, homeship, semiLayout, Structure, Walker } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";

const road = () => ({ mapped: false, obstacles: new Obstacles(), tracks: new GroundTracks() });
const panel = { deck: 0, x: -2, z: -8.5 }; // Within reach of the pilot, on foot.
const helm = { deck: 0, x: -1, z: -8 }, outside = { deck: -2, x: 20, z: 0 };
// Ann at the helm of a homeship that is ready to go, and Bo wherever `at` says. A van is parked nearby.
function party(at, plan = homeship()) {
  const world = new World(), [ship, van] = [plan, camperVan()].map((p) => world.launch(new Vehicle(new Structure(p)), road()));
  world.weather.seed = 7;
  const [ann, bo] = [["Ann", helm], ["Bo", at]].map(([name, p]) => ship.board(world.join(name), new Walker({ ...p }, ship.craft)));
  for (const { journey } of [ship, van]) Object.assign(journey, { stepsRequestedUp: true, stairLift: 1, requested: false, extension: 0 });
  const arms = { train() {}, trigger() {}, launch() {}, reload() {} };
  const send = ({ player, walker }, command, voyage = ship) => perform({ player, walker, arms, journey: voyage.journey, ship: voyage,
    navigator: { go() {}, clear() {} }, yard: { aboard: voyage.aboard, rebuild() {} }, world, company: voyage.household.company }, command);
  const run = (seconds) => Array.from({ length: seconds * 60 }, () => world.step(1 / 60)).flat().filter((e) => e.is === "overboard");
  // Bo leaves for the van.
  const swap = () => {
    ship.riders.splice(ship.riders.indexOf(bo), 1);
    return van.board(bo.player, new Walker({ ...helm }, van.craft));
  };
  return { world, ship, van, ann, bo, send, run, swap };
}
const warning = [{ is: "overboard", vehicle: "v1", missing: ["p2"] }];

test("the pilot will not engage until everyone who lives aboard is back", () => {
  const f = party(outside), { journey } = f.ship;
  assert.deepEqual(f.world.players.map((p) => p.home), ["v1", "v1"]);
  Object.assign(f.ann.walker.p, panel);
  f.send(f.ann, { do: "pilot", on: true });
  assert.equal(journey.autopilot, false);
  assert.deepEqual(f.world.take(), warning);
  assert.equal(f.world.describe("Man overboard: p2", f.ann.player), "Man overboard: Bo");
  f.run(1);
  assert.equal(journey.distance, 0);
  Object.assign(f.bo.walker.p, { deck: 1, x: 0, z: 0 });
  f.send(f.ann, { do: "pilot", on: true });
  assert.deepEqual(f.run(3), []);
  assert.ok(journey.autopilot && journey.distance > 1);
});

test("nor can anyone drive off by hand", () => {
  const f = party(outside), { journey } = f.ship;
  f.send(f.ann, { do: "sit", seat: "driver" });
  f.send(f.ann, { do: "steer", throttle: 1, steering: 0 });
  assert.deepEqual([journey.throttle, f.ann.player.controls.steering, f.world.take()], [0, false, warning]);
  f.send(f.ann, { do: "steer", throttle: 0, steering: 0 });
  assert.deepEqual(f.world.take(), [], "letting go is no attempt");
  Object.assign(f.bo.walker.p, { deck: 1, x: 0, z: 0 });
  f.send(f.ann, { do: "steer", throttle: 1, steering: 0 });
  assert.deepEqual(f.run(2), []);
  assert.ok(journey.distance > 1);
});

test("a moving ship stops, and warns once, when someone who lives there goes over the side", () => {
  const f = party({ deck: 1, x: 0, z: 0 }), { journey } = f.ship;
  Object.assign(journey, { autopilot: true, speed: 4 });
  assert.deepEqual(f.run(1), []);
  Object.assign(f.bo.walker.p, outside);
  const { distance } = journey;
  assert.deepEqual(f.run(2), warning);
  assert.deepEqual([journey.speed, journey.autopilot, journey.distance], [0, false, distance]);
});

test("a pilot already waiting for the steps stays engaged, but does not leave anyone behind", () => {
  const f = party(outside), { journey } = f.ship;
  Object.assign(journey, { autopilot: true, stepsRequestedUp: false, stairLift: 0 });
  assert.deepEqual(f.run(2), []);
  assert.ok(journey.autopilot);
  journey.toggleSteps();
  assert.deepEqual(f.run(3), warning);
  assert.deepEqual([journey.distance, journey.autopilot], [0, false]);
});

test("sitting down to drive another vehicle makes it home, and frees the first", () => {
  const f = party({ deck: 1, x: 0, z: 0 }), there = f.swap(), { player } = there;
  assert.equal(player.home, "v1", "just being aboard changes nothing");
  Object.assign(f.ann.walker.p, panel);
  f.send(f.ann, { do: "pilot", on: true });
  assert.deepEqual([f.ship.journey.autopilot, f.world.take()], [false, warning]);
  f.send(there, { do: "sit", seat: "driver" }, f.van);
  assert.equal(player.home, "v2");
  f.send(f.ann, { do: "pilot", on: true });
  f.send(there, { do: "steer", throttle: 1, steering: 0 }, f.van);
  assert.deepEqual(f.run(3), []);
  assert.ok(f.ship.journey.distance > 1 && f.van.journey.distance > 1);
  // Back in the first driver's seat, that is home again, and the van waits.
  f.van.riders.length = 0;
  const back = f.ship.board(player, new Walker({ ...helm }, f.ship.craft));
  assert.equal(player.home, "v2");
  f.send(back, { do: "sit", seat: "driver" });
  assert.equal(player.home, "v1");
});

test("a seat that is taken or out of reach does not change anyone's home", () => {
  const f = party({ ...helm }), there = f.swap();
  Object.assign(there.walker.p, { deck: 0, x: 0, z: 0 });
  f.send(there, { do: "sit", seat: "driver" }, f.van);
  assert.equal(there.player.home, "v1");
  f.van.craft.seats.take("driver", "p1");
  Object.assign(there.walker.p, helm);
  f.send(there, { do: "sit", seat: "driver" }, f.van);
  assert.equal(there.player.home, "v1");
});

test("the van and semi wait for their people too", () => {
  for (const plan of [camperVan(), semiLayout()]) {
    const f = party(outside, plan);
    f.send(f.ann, { do: "sit", seat: "driver" });
    f.send(f.ann, { do: "steer", throttle: 1, steering: 0 });
    assert.deepEqual(f.world.take(), warning);
    assert.deepEqual([f.run(1), f.ship.journey.distance], [[], 0]);
  }
});

test("a save remembers everyone's home", () => {
  const f = party({ deck: 1, x: 0, z: 0 });
  f.bo.player.home = "v2";
  const save = decode(JSON.stringify(record(f.world))), world = new World();
  restore(world, save, road());
  assert.deepEqual(world.players.map((p) => p.home), ["v1", "v2"]);
  // Saves from before homes belong to the vehicle each player is in.
  for (const p of save.players) delete p.home;
  restore(world, decode(JSON.stringify(save)), road());
  assert.deepEqual(world.players.map((p) => p.home), ["v1", "v1"]);
  for (const bad of [{ home: "v9" }, { home: "v2", driving: true }]) {
    const spoiled = JSON.parse(JSON.stringify(save));
    Object.assign(spoiled.players[0], bad);
    assert.throws(() => decode(JSON.stringify(spoiled)), undefined, JSON.stringify(bad));
  }
});

test("the main menu pauses a world only while everyone there has it open", () => {
  const f = party({ deck: 1, x: 0, z: 0 }), { clock } = f.world;
  const passes = () => { const { hour } = clock; f.run(1); return clock.hour !== hour; };
  f.send(f.ann, { do: "attend", to: "pause" });
  assert.ok(passes());
  f.send(f.bo, { do: "attend", to: "menu" });
  assert.ok(passes(), "a panel is not the main menu");
  f.send(f.bo, { do: "attend", to: "pause" });
  assert.ok(!passes());
  f.send(f.ann, { do: "attend", to: "ship" });
  assert.ok(passes());
});
