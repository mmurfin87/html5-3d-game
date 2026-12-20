import { test } from "node:test";
import assert from "node:assert/strict";
import { Weather } from "../src/weather.ts";
import { Journey } from "../src/power.ts";

test("a severe front builds, produces wind and hail, then clears", () => {
  const w = new Weather();
  assert.equal(w.report, "Clear");
  w.clearFor = 0;
  w.step(1 / 60, 1);
  w.severe = true;
  for (let i = 0; i < 600; i++) w.step(1 / 60, 1);
  assert.equal(w.strength, 1);
  assert.ok(Math.abs(w.wind) > 4);
  assert.match(w.report, /Hail/);
  for (let i = 0; i < 3000; i++) w.step(1 / 60, 1);
  assert.equal(w.report, "Clear");
  assert.equal(w.wind, 0 * w.direction);
  assert.equal(w.flash, 0);
});

test("rain without hail and lightning cooldown in accelerated time", () => {
  const w = new Weather();
  w.duration = 42;
  let strikes = 0;
  for (let i = 0; i < 330; i++) {
    w.step(1 / 60, 8);
    if (w.flash === 1) strikes++;
    if (w.strength) assert.match(w.report, /Rain/);
  }
  assert.equal(strikes, 1);
  assert.equal(w.strength, 0);
});

test("driver commands work with arrays deployed and emergency stop", () => {
  const j = new Journey();
  j.hour = 21;
  j.command("nav");
  j.step(1);
  assert.ok(j.speed>0);
  j.command("solar");
  for (let i = 0; i < 360; i++) j.step(1 / 60);
  assert.ok(j.speed > 0);
  assert.equal(j.extension, 0);
  j.command("stop");
  assert.equal(j.autopilot, false);
  assert.equal(j.speed, 0);
  j.command("solar");
  j.step(1);
  assert.ok(j.extension > 0);
});

import { atmosphere, climate } from "../src/atmosphere.ts";

test("five-minute blends straddle every season boundary including New Year", () => {
  for (let t = 1200; t <= 4800; t += 1200) {
    assert.equal(climate(t-150).blend, 0);
    assert.equal(climate(t).blend, .5);
    assert.equal(climate(t+150).blend, 0);
    assert.equal(climate(t).temperature, (climate(t-150).temperature + climate(t+150).temperature)/2);
    assert.equal(climate(t+150).temperature, climate(t+1050).temperature);
  }
  assert.deepEqual(climate(4800), climate(0));
});

test("air is repeatable, spatially continuous and varies by seed, layer and time", () => {
  const at = (x, t=70, seed=45) => atmosphere(seed,t,14,x,-500);
  const a = at(500);
  assert.deepEqual(a, at(500));
  assert.notDeepEqual(a.surface, a.upper);
  assert.notDeepEqual(a.surface, at(500,70,46).surface);
  assert.notDeepEqual(a.upper, at(500,71).upper);
  assert.notDeepEqual(a.surface, at(1500).surface);
  for (const layer of ["surface","upper"]) {
    for (const key in a[layer]) {
      assert.ok(Math.abs(at(499.999)[layer][key]-at(500.001)[layer][key]) < .001);
    }
  }
});

test("developer rate changes only the climate clock", () => {
  const w = new Weather();
  w.step(1,8,60);
  assert.equal(w.climateTime,480);
  w.step(1,8,0);
  assert.equal(w.climateTime,480);
  assert.equal(w.elapsed,16);
});

import { vehicleWeather } from "../src/weatherLab.ts";

test("vehicle console distinguishes storm wind and relative rain and hail intensity", () => {
  const w = new Weather();
  assert.match(vehicleWeather(w), /Clear · Intensity 0% · Storm wind 0 km\/h/);
  w.duration = 40;
  w.age = 2.5;
  w.direction = -1;
  assert.match(vehicleWeather(w), /Rain · Intensity 50% · Storm wind ←/);
  w.age = 10;
  w.severe = true;
  assert.match(vehicleWeather(w), /Hail · Intensity 100%/);
});
