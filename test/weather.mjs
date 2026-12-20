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

test("driver commands respect array and departure interlocks and emergency stop", () => {
  const j = new Journey();
  j.hour = 21;
  j.command("nav");
  j.step(1);
  assert.equal(j.speed, 0);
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
