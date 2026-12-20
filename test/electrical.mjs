import { test } from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
import { instruments } from "../src/devices.ts";
import { supply, wings } from "../src/electrical.ts";
import { levelName } from "../src/layout.ts";

test("Engineering is below the Cockpit", () => {
  assert.equal(levelName(-1), "Engineering");
  assert.equal(levelName(0), "Level 1 · Cockpit");
});

test("PV isolation affects output independently of deployment", () => {
  const j = new Journey();
  const full = j.solar;
  assert.ok(full > 0);
  j.circuits[wings[0].sections[0]] = false;
  assert.equal(j.solar, full * 7 / 8);
  j.circuits.solar = false;
  assert.equal(j.solar, 0);
  j.command("solar");
  j.step(3);
  assert.equal(j.extension, 0);
});

test("traction isolation prevents cab commands from driving", () => {
  const j = new Journey();
  j.toggleSteps();
  j.step(1);
  j.circuits.traction = false;
  j.manual(1);
  j.command("nav");
  j.step(1);
  assert.equal(j.speed, 0);
  assert.equal(j.autopilot, false);
  assert.ok(j.solar > 0);
});

test("radar isolation leaves local sensors powered and preserves faults", () => {
  const { circuits } = new Journey();
  const healthy = instruments(), online = instruments();
  circuits.radar = false;
  supply(circuits, healthy, online);
  assert.equal(online.scanner, false);
  assert.equal(online.pressure, true);
  healthy.scanner = false;
  circuits.radar = true;
  circuits.radio = false;
  supply(circuits, healthy, online);
  assert.equal(online.scanner, false);
  assert.equal(online.radio, false);
});
