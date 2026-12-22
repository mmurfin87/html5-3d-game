import test from "node:test";
import assert from "node:assert/strict";
import { Structure, Walker, homeship, bareChassis, camperVan, semiLayout, tile } from "../src/ship.ts";
import { definitions, definitionOf } from "../src/definitions.ts";
import { Vehicle } from "../src/vehicle.ts";

const dt = 1 / 60;
const vehicle = (plan) => new Vehicle(new Structure(plan));

test("each layout finds its vehicle, and only the full homeship has every door", () => {
  const plans = { homeship: homeship(), scratch: bareChassis(), van: camperVan(), semi: semiLayout() };
  for (const [id, plan] of Object.entries(plans)) {
    assert.equal(definitionOf(plan), definitions[id]);
    assert.equal(definitions[id].id, id);
    assert.deepEqual(vehicle(plan).doors.leaves.map(d => d.name), definitions[id].doors.map(d => d.name));
  }
  assert.equal(definitionOf({ "0,1,1": "bed" }), definitions.homeship);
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
