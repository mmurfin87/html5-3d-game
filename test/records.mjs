import test from "node:test";
import assert from "node:assert/strict";
import { GroundTracks } from "../src/groundTracks.ts";
import { Obstacles } from "../src/obstacles.ts";
import { record, restore } from "../src/records.ts";
import { plots } from "../src/roadside.ts";
import { corner } from "../src/outline.ts";
import { decode } from "../src/saves.ts";
import { camperVan, homeship, semiLayout, Structure, Walker } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";

const road = () => ({ mapped: false, obstacles: new Obstacles(), tracks: new GroundTracks() });
const known = new Map(), plotsAt = (n) => known.get(n) ?? known.set(n, plots(n)).get(n);
const run = (world, seconds) => { for (let i = 0; i < seconds * 60; i++) world.step(1 / 60); };
const copy = (save) => decode(JSON.stringify(save));
// Two friends in a homeship, and one more in a van.
function party() {
  const world = new World(), ship = world.launch(new Vehicle(new Structure(homeship())), road()), van = world.launch(new Vehicle(new Structure(camperVan())), road());
  world.weather.seed = 7;
  const [ann, bo, cy] = [["Ann", ship, { deck: 0, x: -1, z: -8 }], ["Bo", ship, { deck: 1, x: 0, z: 0 }], ["Cy", van, { deck: 0, x: 0, z: -7 }]]
    .map(([name, voyage, at]) => voyage.board(world.join(name), new Walker(at, voyage.craft)));
  return { world, ship, van, ann, bo, cy };
}
function settle(f) {
  Object.assign(f.world.clock, { hour: 21, day: 4 });
  Object.assign(f.world, { fast: true, keepsRunning: true });
  Object.assign(f.ship.journey, { speed: 3, autopilot: true, stepsRequestedUp: true, stairLift: 1, requested: false, extension: 0, headlights: "On" });
  f.ship.craft.seats.take("driver", f.ann.player.id);
  f.bo.player.loadout.ammo.shells = 2;
  f.bo.walker.stamina = .4;
  Object.assign(f.ship.battery.stations[1].weapon.cans[0], { rounds: 17, reload: 1.5 });
  Object.assign(f.ship.craft.consoles, { channel: 7 });
  Object.assign(f.ship.craft.consoles.radar, { view: "wind", range: 1500 });
  Object.assign(f.ship.craft.consoles.mount, { yaw: .5, pitch: -.2, zoom: 4 });
  f.ship.craft.consoles.monitors.set(0, "Stay", 5);
  f.van.craft.doors.setAuto(false);
  run(f.world, 3);
}

test("a world with several vehicles and players comes back from its save, with no browser", () => {
  const f = party();
  settle(f);
  const save = record(f.world), loaded = copy(save);
  assert.equal(typeof document, "undefined");
  assert.deepEqual([loaded.version, loaded.vehicles.map((v) => v.id), loaded.players.map((p) => [p.id, p.name, p.vehicle, p.driving])],
    [2, ["v1", "v2"], [["p1", "Ann", "v1", true], ["p2", "Bo", "v1", false], ["p3", "Cy", "v2", false]]]);
  const world = new World();
  restore(world, loaded, road());
  // Saving it again gives the same thing.
  const again = record(world);
  again.savedAt = save.savedAt;
  assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(save)));
  const [ship, van] = world.voyages;
  assert.equal(ship.craft.seats.occupant("driver"), "p1");
  assert.deepEqual([world.players[1].loadout.ammo.shells, ship.riders.length, van.riders.length], [2, 2, 1]);
  assert.deepEqual([world.clock.day, world.fast, world.keepsRunning, van.craft.doors.auto], [4, true, true, false]);
  // And it carries on from there.
  const { distance } = ship.journey;
  run(world, 2);
  assert.ok(ship.journey.distance > distance);
  assert.equal(world.join("Di").id, "p4");
  assert.equal(world.launch(new Vehicle(new Structure(semiLayout())), road()).id, "v3");
});

test("loading puts everything back in place around the same people and vehicles", () => {
  const f = party();
  settle(f);
  const save = copy(record(f.world)), { ship, bo, ann } = f, { cans } = ship.battery.stations[1].weapon;
  const [dog] = save.vehicles[0].dogs.dogs, text = JSON.stringify(save);
  ship.craft.seats.vacate(ann.player.id);
  ship.craft.seats.take("driver", bo.player.id);
  Object.assign(bo.walker.p, { deck: 0, x: 2, z: 0 });
  Object.assign(cans[0], { rounds: 0, reload: 0 });
  ship.craft.consoles.radar.range = 6000;
  f.world.fast = false;
  run(f.world, 5);
  restore(f.world, save, road());
  assert.deepEqual(f.world.voyages, [ship, f.van]);
  assert.equal(ship.riders[1], bo);
  assert.deepEqual(bo.walker.p, save.players[1].at);
  assert.equal(ship.craft.seats.occupant("driver"), ann.player.id);
  assert.deepEqual(cans[0], save.vehicles[0].guns[1].cans[0]);
  assert.equal(ship.craft.consoles.radar.range, 1500);
  assert.equal(ship.household.pack.dogs[0].x, dog.x);
  run(f.world, 1);
  assert.equal(JSON.stringify(save), text, "a save can be loaded again");
});

test("a save from a world without someone who is here is refused untouched", () => {
  const f = party(), save = copy(record(f.world)), other = new World(), { hour } = other.clock;
  save.world.clock.hour = 3;
  other.join("Ann", "p9");
  assert.throws(() => restore(other, save, road()), /different world/);
  assert.deepEqual([other.clock.hour, other.voyages.length], [hour, 0]);
});

test("someone in another vehicle moves to the one the save has them in", () => {
  const f = party(), save = copy(record(f.world));
  f.ship.riders.splice(1, 1);
  f.van.board(f.bo.player, new Walker({ deck: 0, x: 0, z: -7 }, f.van.craft));
  restore(f.world, save, road());
  assert.deepEqual(f.world.voyages.map((v) => v.riders.map((r) => r.player.id)), [["p1", "p2"], ["p3"]]);
  assert.equal(f.ship.riders[1].walker.vehicle, f.ship.craft);
});

test("each vehicle's place on the map is saved with it", () => {
  const f = party();
  Object.assign(f.ship.journey, { distance: 120, lateral: 3, yaw: .2, reversed: true });
  const [{ pose }] = copy(record(f.world)).vehicles;
  const here = f.ship.ground.map({ x: 0, z: 0 });
  assert.ok(Math.hypot(here.x - pose.x, here.z - pose.z) < 1e-9, "where walkers on foot find it");
  assert.ok(Math.abs(pose.x - 3) < 1e-9 && Math.abs(pose.z + 120) < 1e-9 && Math.abs(pose.heading - .2 - Math.PI) < 1e-9);
});

test("someone on foot upstairs in a building comes back to the same floor", () => {
  const surroundings = road();
  surroundings.obstacles.roadside = (_, z) => { const n = Math.round(z / 160); return [n - 1, n, n + 1].flatMap(plotsAt); };
  const world = new World(), ship = world.launch(new Vehicle(new Structure(homeship())), surroundings), site = plotsAt(0).find((p) => p.site.design.storeys > 1).site;
  const { walker } = ship.board(world.join("Ann"), new Walker({ deck: 1, x: 0, z: 0 }, ship.craft));
  world.join("Bo");
  ship.board(world.players[1], new Walker({ deck: 0, x: 0, z: 0 }, ship.craft));
  Object.assign(walker.p, { deck: -2, ...ship.ground.scene(corner(site.outline, ...site.plan(1).start.map((n) => n + .5))) });
  walker.arrive(1);
  assert.deepEqual([walker.site, walker.footing.storey], [site, 1]);
  const save = copy(record(world)), again = new World();
  assert.equal(save.players[0].afoot.storey, 1);
  assert.equal(save.players[1].afoot, undefined);
  restore(again, save, surroundings);
  const [back] = again.voyages[0].aboard;
  assert.deepEqual([back.site?.label, back.footing.storey, back.lift, back.p], [site.label, 1, walker.lift, walker.p]);
});

test("damaged records are refused", () => {
  const f = party();
  settle(f);
  const good = record(f.world, { overview: false, run: true, yaw: 0, pitch: 0 }), [ship] = good.vehicles, [ann, bo] = good.players;
  assert.doesNotThrow(() => copy(good));
  for (const [what, spoil] of Object.entries({
    version: (s) => s.version = 3,
    map: (s) => s.world.map = "tampa",
    cell: (s) => s.world.cell = 0,
    hour: (s) => s.world.clock.hour = 25,
    day: (s) => s.world.clock.day = 0,
    fast: (s) => s.world.fast = 1,
    "no vehicles": (s) => s.vehicles = [],
    "vehicle twice": (s) => s.vehicles.push(s.vehicles[0]),
    "vehicle ID": (s) => s.vehicles[0].id = "x1",
    "player twice": (s) => s.players[1].id = ann.id,
    "player ID": (s) => s.players[0].id = "p0",
    name: (s) => s.players[0].name = "",
    "no such vehicle": (s) => s.players[0].vehicle = "v9",
    "two drivers": (s) => Object.assign(s.players[1], { driving: true, at: ann.at }),
    "driving from afar": (s) => Object.assign(s.players, [{ ...ann, driving: false }, { ...bo, driving: true }]),
    "driving from the overview": (s) => s.view.overview = true,
    "in a wall": (s) => s.players[1].at = { deck: 0, x: 7, z: 0 },
    storey: (s) => s.players[1].afoot = { storey: -1, raised: 0 },
    ammo: (s) => s.players[1].ammo.shells = 7,
    rounds: (s) => s.vehicles[0].guns[0].cans[0].rounds = 121,
    reload: (s) => s.vehicles[0].guns[0].cans[0].reload = -1,
    heat: (s) => s.vehicles[0].guns[0].heat = 101,
    radar: (s) => s.vehicles[0].screens.radar.range = 7,
    monitors: (s) => s.vehicles[0].screens.monitors.pop(),
    feed: (s) => s.vehicles[0].screens.monitors[0].feed = -1,
    camera: (s) => s.vehicles[0].screens.camera.zoom = 99,
    pose: (s) => s.vehicles[0].pose.x = null,
    channel: (s) => s.vehicles[0].channel = 13,
    headlights: (s) => s.vehicles[0].headlights = "Dim",
    door: (s) => s.vehicles[0].doors.open = ["Nowhere"],
    snow: (s) => s.vehicles[1].snow.pop(),
    dogs: (s) => s.vehicles[1].dogs.dogs[0].energy = 5,
    layout: (s) => s.vehicles[0].layout = { ...ship.layout, "1,0,0": "bedS", "1,0,-1": "foot" },
    view: (s) => s.view.pitch = 3,
  })) {
    const bad = JSON.parse(JSON.stringify(good));
    spoil(bad);
    assert.throws(() => copy(bad), undefined, what);
  }
});

test("a version 1 save becomes one vehicle and one player", async () => {
  const { capture } = await import("./support/oldSaves.mjs"), f = party(), { journey, craft, household } = f.ship;
  Object.assign(f.world.clock, { hour: 9, day: 3 });
  craft.seats.take("driver", "p1");
  const { dogs, flock, crew } = household.save();
  const old = capture(journey, f.ann.walker, f.world.weather, { overview: false, fast: true, run: true, seated: true, channel: 4, headlights: "Off", cabLight: false, yaw: 1, pitch: 0, ammo: { ...f.ann.player.loadout.ammo, shells: 1 } }, dogs, flock, crew);
  const save = copy(old), [v] = save.vehicles;
  assert.deepEqual([save.version, save.vehicles.length, save.players.length, v.id, save.players[0].id], [2, 1, 1, "v1", "p1"]);
  const world = new World();
  restore(world, save, road());
  const [voyage] = world.voyages;
  assert.deepEqual([world.clock.hour, world.clock.day, world.fast, world.keepsRunning], [9, 3, true, false]);
  assert.deepEqual([voyage.journey.headlights, voyage.craft.consoles.channel, voyage.craft.seats.occupant("driver"), world.players[0].loadout.ammo.shells], ["Off", 4, "p1", 1]);
  assert.ok(voyage.battery.stations.every((s) => s.weapon.cans.every((c) => c.rounds === 120)), "guns start full");
  assert.deepEqual(copy(record(world)).vehicles[0].dogs, v.dogs);
});
