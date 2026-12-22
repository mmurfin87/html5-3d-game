import test from "node:test";
import assert from "node:assert/strict";
import { Structure, Walker, camperVan, interiorStairs, isVan, fitsFloor, levelCount, homeship } from "../src/ship.ts";
import { Journey } from "../src/power.ts";
import { Pack } from "../src/dogs.ts";
import { navigation } from "../src/zombieNavigation.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";

test("a homeship and a camper van exist at the same time", () => {
  const home = new Structure(homeship()), van = new Structure(camperVan());
  const upstairs = new Walker({deck: 1, x: 0, z: 0}, new Vehicle(home)), driver = new Walker({deck: 0, x: 0, z: -7}, new Vehicle(van));
  assert.deepEqual([levelCount(home.plan), levelCount(van.plan)], [3, 1]);
  assert.ok(fitsFloor(upstairs.p, home.plan));
  assert.ok(!fitsFloor(upstairs.p, van.plan));
  for (let i = 0; i < 30; i++) {
    stepAlone(upstairs, -1, 0, 1/60);
    stepAlone(driver, 0, 1, 1/60);
  }
  assert.equal(upstairs.p.deck, 1);
  assert.ok(upstairs.p.x < -.5);
  assert.ok(driver.p.z > -7);
  assert.deepEqual([upstairs.doors.leaves.length, driver.doors.leaves.length], [12, 3]);
  const truck = new Journey(home, new Clock()), camper = new Journey(van, new Clock());
  for (const j of [truck, camper]) j.switches.cameraLeft = true;
  assert.ok(truck.enabled.cameraLeft);
  assert.ok(!camper.enabled.cameraLeft);
  const dogs = new Pack(upstairs.doors), campers = new Pack(driver.doors);
  assert.ok(dogs.map.nodes.some(n => n.deck === 1));
  assert.ok(!campers.map.nodes.some(n => n.deck === 1));
});

test("editing one vehicle leaves the other alone and reroutes its own enemies", () => {
  const first = new Structure(homeship()), second = new Structure(homeship());
  const from = {deck: 0, x: 0, z: 0}, target = {deck: 0, x: 0, z: -5};
  const routes = [first, second].map(s => navigation(s).deckRoute);
  const before = routes.map(route => route(from, target));
  assert.deepEqual(before[0], before[1]);
  const plan = second.plan, stairs = interiorStairs(plan);
  first.install({[`0,${before[0].x},${before[0].z}`]: "wall"});
  assert.notDeepEqual(routes[0](from, target), before[0]);
  assert.deepEqual(routes[1](from, target), before[1]);
  assert.equal(second.plan, plan);
  assert.equal(interiorStairs(second.plan), stairs);
});

test("an installed plan is separate from the draft it came from", () => {
  const draft = camperVan(), structure = new Structure(draft);
  delete draft.vehicle;
  assert.ok(isVan(structure.plan));
  assert.throws(() => { structure.plan.vehicle = "semi"; }, TypeError);
  assert.ok(!("structure" in {...new Journey(structure)}));
});
