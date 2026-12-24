import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/clock.ts";
import { World } from "../src/world.ts";
import { Journey } from "../src/power.ts";
import { Weather } from "../src/weather.ts";
import { Structure, Walker, camperVan, homeship } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { capture, decode } from "./support/oldSaves.mjs";

test("two vehicles read one clock, which moves once per tick", () => {
  const { clock } = new World();
  const truck = new Journey(new Structure(homeship()), clock), van = new Journey(new Structure(camperVan()), clock);
  Object.assign(clock, { hour: 23.95, day: 3 });
  for (let i = 0; i < 60; i++) {
    clock.advance(1 / 60);
    for (const j of [truck, van]) j.step(1 / 60);
  }
  assert.equal(clock.day, 4);
  assert.ok(Math.abs(clock.hour - .05) < 1e-9);
  assert.equal(truck.clock, van.clock);
  // Each vehicle keeps its own sunlight, under the same daylight.
  clock.hour = 12;
  truck.setSun({ irradiance: 1000 });
  van.setSun({ irradiance: 200 });
  assert.ok(truck.solar > van.solar && van.solar > 0);
  clock.hour = 22;
  assert.deepEqual([truck.solar, van.solar], [0, 0]);
});

test("sunrise and sunset follow the length of the day", () => {
  const clock = new Clock();
  assert.deepEqual([clock.sunrise, clock.sunset, clock.daylight], [6, 18, true]);
  clock.hour = 17;
  clock.dayLength = 7;
  assert.deepEqual([clock.sunrise, clock.sunset, clock.daylight], [8.5, 15.5, false]);
});

test("saves keep the time beside the journey, in the same form as before", () => {
  const structure = new Structure(homeship()), journey = new Journey(structure, new Clock());
  Object.assign(journey.clock, { hour: 21.5, day: 6 });
  assert.ok(!Object.keys(journey).some(k => ["hour", "day", "clock"].includes(k)));
  const save = capture(journey, new Walker({ deck: 1, x: 0, z: 0 }, new Vehicle(structure)), new Weather(), {
    overview: false, fast: false, run: false, seated: false, channel: 4, headlights: "Auto", cabLight: true, yaw: 0, pitch: -0.19 });
  assert.deepEqual([decode(JSON.stringify(save)).journey.hour, decode(JSON.stringify(save)).journey.day], [21.5, 6]);
  assert.deepEqual([save.journey.hour, save.journey.day], [21.5, 6]);
  assert.ok(!("clock" in save.journey));
  for (const change of [{ hour: 25 }, { day: 0 }, { hour: undefined }, { clock: {} }]) {
    const bad = structuredClone(save);
    Object.assign(bad.journey, change);
    assert.throws(() => decode(JSON.stringify(bad)));
  }
});
