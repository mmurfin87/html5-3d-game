import test from "node:test";
import assert from "node:assert/strict";
import { Structure, Walker, homeship, bareChassis, camperVan, semiLayout, tile } from "../src/ship.ts";
import { definitions, definitionOf } from "../src/definitions.ts";
import { Vehicle } from "../src/vehicle.ts";
import { Obstacles } from "../src/obstacles.ts";
import { extent } from "../src/extent.ts";
import { GroundTracks } from "../src/groundTracks.ts";
import { Weather } from "../src/weather.ts";
import { newSnow, surfaces } from "../src/snow.ts";

const dt = 1 / 60;
const vehicle = (plan) => new Vehicle(new Structure(plan));

test("each layout finds its vehicle, and only the full homeship has every door", () => {
  const plans = { homeship: homeship(), scratch: bareChassis(), van: camperVan(), semi: semiLayout() };
  for (const [id, plan] of Object.entries(plans)) {
    assert.equal(definitionOf(plan), definitions[id]);
    assert.equal(definitions[id].id, id);
    assert.deepEqual(vehicle(plan).doors.leaves.map(d => d.name), definitions[id].doors.map(d => d.name));
  }
  assert.equal(definitionOf({ "0,1,1": "bedN" }), definitions.homeship);
  assert.deepEqual(Object.values(definitions).map(d => d.doors.length), [12, 6, 3, 3]);
  // A door has a place to stand on at least one side, in every vehicle.
  for (const [id, plan] of Object.entries(plans)) for (const d of definitions[id].doors) {
    const sides = [-.51, .51].map(s => tile(d.deck, Math.round(d.x + (d.axis === "x" ? s : 0)), Math.round(d.z + (d.axis === "z" ? s : 0)), plan));
    assert.ok(sides.some(t => t !== "void"), id + " " + d.name);
  }
});

test("two people aboard share the doors, which move once per tick", () => {
  // How many ticks the cockpit door takes to open for this many people.
  function opening(count) {
    const ship = vehicle(homeship());
    const people = Array.from({ length: count }, () => new Walker({ deck: 0, x: 0, z: -6.6 }, ship));
    const door = ship.doors.leaf("Cockpit");
    for (let tick = 1; tick < 60; tick++) {
      for (const p of people) p.approach(0, -1);
      ship.doors.advance(dt);
      if (door.open === 1) return tick;
    }
  }
  assert.ok(opening(1) > 5);
  assert.equal(opening(2), opening(1));

  const ship = vehicle(homeship());
  const near = new Walker({ deck: 0, x: 0, z: -7.5 }, ship), far = new Walker({ deck: 1, x: 0, z: 0 }, ship);
  assert.equal(near.doors, far.doors);
  // Someone in the doorway holds it open, in whichever order they are asked.
  for (const people of [[near, far], [far, near]]) {
    for (let tick = 0; tick < 60; tick++) {
      for (const p of people) p.approach(0, 0);
      ship.doors.advance(dt);
    }
    assert.equal(ship.doors.leaf("Cockpit").open, 1);
  }
  far.doors.lockdown();
  assert.ok(near.doors.locked);
  near.p.z = -5;
  for (let tick = 0; tick < 60; tick++) {
    for (const p of [near, far]) p.approach(0, 0);
    ship.doors.advance(dt);
  }
  assert.equal(near.doors.leaf("Cockpit").open, 0);
});

test("settling after a load opens the doorways people stand in and no others", () => {
  const { doors } = vehicle(homeship());
  for (const d of doors.leaves) d.open = 1;
  doors.settle([{ deck: 0, x: 0, z: -7.5 }, { deck: 2, x: 0, z: 7.5 }]);
  assert.deepEqual(doors.leaves.filter(d => d.open).map(d => d.name), ["Cockpit", "Greenhouse"]);
});

test("changing the type of vehicle keeps the doors both have", () => {
  const { structure, doors } = vehicle(homeship());
  const port = doors.leaf("Port");
  doors.setAuto(false);
  port.press();
  structure.install(semiLayout());
  assert.equal(doors.leaves.length, 3);
  assert.equal(doors.leaf("Port"), port);
  assert.ok(port.manualOpen);
  assert.equal(doors.title(doors.leaf("Patio")), "Starboard");
  assert.equal(doors.leaf("Greenhouse"), undefined);
  structure.install({ ...bareChassis(), levels: "3" });
  assert.equal(doors.leaves.length, 6);
  // Doors fitted later follow the vehicle's lockdown.
  assert.ok(doors.leaves.every(d => d.mode === "Manual"));
  assert.equal(doors.title(doors.leaf("Patio")), "Patio");
});

test("each vehicle collects the same weather on its own wings, and sheds only its own", () => {
  const weather = new Weather(), out = vehicle(homeship()), folded = vehicle(homeship());
  weather.queueSnow(12, 0);
  for (let i = 0; i < 20; i++) {
    const readings = weather.step(1, 1, 1, 12);
    assert.equal(readings.length, 1);
    out.snow.fall(readings, 1, 1, 1);
    folded.snow.fall(readings, 0, 1, 1);
  }
  const wing = surfaces.findIndex(s => s.name === "Port solar 2");
  assert.ok(out.snow.deposits[wing].mass > 0);
  assert.equal(folded.snow.deposits[wing].mass, 0);
  assert.equal(out.snow.deposits.at(-1).mass, folded.snow.deposits.at(-1).mass);
  const other = structuredClone(folded.snow.deposits);
  out.snow.retract(1, 0);
  assert.equal(out.snow.deposits[wing].mass, 0);
  assert.deepEqual(folded.snow.deposits, other);
  assert.ok(!("snow" in weather));
});

test("restored snow replaces a vehicle's own, including any still falling", () => {
  const weather = new Weather(), ship = vehicle(homeship());
  weather.queueSnow(12, 0);
  // Three of the four seconds in an 8× group, so nothing has settled yet.
  ship.snow.fall(weather.step(3 / 8, 8, 1, 12, 0, 1), 1, 8, 1);
  assert.ok(ship.snow.snapshot().at(-1).mass > 0);
  ship.snow.restore(newSnow());
  ship.snow.flush();
  assert.ok(ship.snow.deposits.every(d => !d.mass));
});

test("vehicles of different sizes query the same obstacles", () => {
  const road = new Obstacles(), size = plan => extent(plan, false);
  const ship = size(homeship()), van = size(camperVan()), semi = size(semiLayout());
  road.add(4, 0, .1);
  for (let i = 0; i < 2; i++) {
    assert.ok(road.blocked(ship, 0, 0, 0));
    assert.ok(!road.blocked(van, 0, 0, 0));
  }
  // A bridge that the van fits under and the others do not.
  road.span(0, 40, 0, 9, 3.5, 5);
  assert.deepEqual([ship, van, semi].map(e => road.clearance(e, 0, 40, 0, 0) >= e.height), [false, true, false]);
  // Only the semi reaches back to a post behind it.
  const post = new Obstacles();
  post.add(0, 30, .1);
  assert.deepEqual([ship, van, semi].map(e => post.blocked(e, 0, 0, 0)), [false, false, true]);
});

test("a homeship stands as tall as its decks, and the others have a fixed height", () => {
  const height = levels => extent({ ...bareChassis(), levels }, false).height;
  assert.ok(height("1") < height("2") && height("2") < height("3"));
  assert.equal(height("3"), extent(homeship(), false).height);
  for (const id of ["van", "semi"]) assert.ok(definitions[id].body.height > 0);
  assert.deepEqual(Object.values(definitions).filter(d => d.body.trailer).map(d => d.id), ["semi"]);
  const road = extent(semiLayout(), true), model = extent(semiLayout(), false);
  assert.ok(Math.abs(road.radius * road.scale - model.radius) < 1e-12);
  assert.ok(Math.abs(road.trailer.pin * road.scale - model.trailer.pin) < 1e-12);
});

test("snow is pressed by the tires it is given", () => {
  function pressed(tires) {
    const tracks = new GroundTracks(), ground = { mass: 10, depth: .1 };
    tracks.update(ground, 0);
    tracks.roll(1, tires);
    return tracks.depthAt(4, 5.1) < ground.depth;
  }
  assert.ok(pressed(definitions.homeship.tires));
  assert.ok(!pressed([]));
});
