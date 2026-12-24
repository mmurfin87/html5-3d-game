import test from "node:test";
import assert from "node:assert/strict";
import { Obstacles } from "../src/obstacles.ts";
import { record, restore } from "../src/records.ts";
import { decode } from "../src/saves.ts";
import { validateLayout } from "../src/layout.ts";
import { camperVan, fitsFloor, homeship, semiLayout, Structure, Walker } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";

const road = () => ({ mapped: false, obstacles: new Obstacles() });
const inside = { deck: 1, x: 0, z: 0 }, outside = { deck: -2, x: 20, z: 0 };
function party(at, plan = homeship()) {
  const world = new World(), ship = world.launch(new Vehicle(new Structure(plan)), road()), van = world.launch(new Vehicle(new Structure(camperVan())), road());
  const [ann, bo] = [["Ann", inside], ["Bo", at]].map(([name, p]) => ship.board(world.join(name), new Walker({ ...p }, ship.craft)));
  ship.setOff();
  return { world, ship, van, ann, bo, run: (seconds) => { for (let i = 0; i < seconds * 60; i++) world.step(1 / 60); } };
}

test("every kind of vehicle has a free spot in its cab", () => {
  for (const plan of [homeship(), homeship({ levels: "0" }), camperVan(), semiLayout()]) {
    const ship = new World().launch(new Vehicle(new Structure(plan)), road());
    assert.ok(fitsFloor(ship.berth, ship.craft.structure.plan));
    validateLayout(ship.craft.structure.plan, ship.berth);
  }
});

test("nobody waits for a player who is away, and they come back to where they were aboard", () => {
  const f = party(inside);
  Object.assign(f.bo.walker.p, { deck: 0, x: -1, z: -8 });
  f.ship.craft.seats.take("driver", "p2");
  Object.assign(f.bo.player.controls.move, { x: 1 });
  f.bo.walker.stamina = .5;
  f.world.leave(f.bo.player);
  assert.deepEqual([f.ship.aboard.length, f.bo.player.away, f.ship.craft.seats.occupant("driver"), f.ship.overboard], [1, true, undefined, []]);
  f.run(5);
  assert.ok(f.ship.journey.distance > 5);
  const back = f.world.return(f.bo.player);
  assert.deepEqual([back.walker.p, back.walker.stamina, f.bo.player.away, f.ship.aboard.length], [{ deck: 0, x: -1, z: -8 }, .5, false, 2]);
  assert.equal(back.player.controls.move.x, 0);
  assert.equal(f.world.return(f.bo.player), undefined, "only once");
});

test("someone who leaves while off the ship no longer holds it up, and comes back aboard", () => {
  const f = party(outside), { journey } = f.ship;
  f.run(1);
  assert.equal(journey.distance, 0);
  f.world.leave(f.bo.player);
  f.ship.setOff();
  f.run(5);
  assert.ok(journey.distance > 5);
  assert.deepEqual(f.world.return(f.bo.player).walker.p, f.ship.berth);
  const { distance } = journey;
  f.run(1);
  assert.ok(journey.distance > distance);
});

test("they come back to their home, not the vehicle they were visiting", () => {
  const f = party(inside);
  f.bo.player.home = "v2";
  f.world.leave(f.bo.player);
  assert.equal(f.van.resting.length, 1);
  const back = f.world.return(f.bo.player);
  assert.deepEqual([f.ship.riders.length, f.van.riders, back.walker.vehicle === f.van.craft], [1, [back], true]);
  assert.deepEqual(back.walker.p, f.van.berth);
});

test("a wall built in their place, or a whole new vehicle, does not trap them", () => {
  const f = party({ deck: 1, x: 2, z: 2 });
  f.world.leave(f.bo.player);
  f.ship.install({ ...homeship(), "1,2,2": "wall" });
  decode(JSON.stringify(record(f.world)));
  assert.deepEqual(f.ship.resting[0].walker.p, f.ship.berth);
  Object.assign(f.ann.walker.p, f.ship.berth);
  f.ship.install(camperVan());
  decode(JSON.stringify(record(f.world)));
});

test("a world stops once everyone is away, and starts again when someone is back", () => {
  const f = party(inside), { clock } = f.world;
  for (const { player } of [f.ann, f.bo]) f.world.leave(player);
  const { hour } = clock;
  f.run(1);
  assert.ok(f.world.stopped);
  assert.equal(clock.hour, hour);
  f.world.return(f.ann.player);
  f.run(1);
  assert.notEqual(clock.hour, hour);
  // Only those present have a say in pausing.
  f.ann.player.controls.attention = "pause";
  assert.ok(f.world.paused);
});

test("a save keeps those who are away", () => {
  const f = party(outside);
  f.world.leave(f.bo.player);
  const save = decode(JSON.stringify(record(f.world))), world = new World();
  assert.deepEqual(save.players.map((p) => p.away), [undefined, true]);
  restore(world, save, road());
  const [ship] = world.voyages;
  assert.deepEqual([ship.riders.map((r) => r.player.id), ship.resting.map((r) => r.player.id), world.players[1].away], [["p1"], ["p2"], true]);
  // Loading around the same people moves them in and out.
  save.players[0].away = true;
  delete save.players[1].away;
  restore(world, save, road());
  assert.deepEqual([ship.riders.map((r) => r.player.id), ship.resting.map((r) => r.player.id)], [["p2"], ["p1"]]);
  for (const bad of [{ driving: true }, { at: { deck: -2, x: 20, z: 0 } }]) {
    const spoiled = JSON.parse(JSON.stringify(save));
    Object.assign(spoiled.players[0], bad);
    assert.throws(() => decode(JSON.stringify(spoiled)), undefined, JSON.stringify(bad));
  }
});

test("whatever has hold of someone lets go when they leave", () => {
  const f = party(inside), a = { clutching: true, p: { x: 0, y: 0, z: 0 }, letGo() { this.clutching = false; } };
  f.bo.player.struggle.seize(a);
  f.world.leave(f.bo.player);
  assert.deepEqual([a.clutching, f.bo.player.struggle.active], [false, false]);
});
