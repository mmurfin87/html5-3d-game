import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
function run(j, seconds) {
  for (let n = 0; n < seconds * 60; n++) {
    j.step(1 / 60);
    assert.ok(j.charge >= 0 && j.charge <= 100);
    assert.ok(!j.speed || !j.extension);
  }
}
test("daylight charges only deployed panels and the vehicle waits at sunset", () => {
  const j = new Journey();
  run(j, 41);
  assert.ok(j.charge > 52);
  assert.equal(j.distance, 0);
  const charge = j.charge;
  run(j, 4);
  assert.equal(j.charge, charge);
  j.requested = false;
  run(j, 8);
  assert.ok(j.distance > 0 && j.charge < charge);
});
test("night deployment brakes first and can be reversed in mid stroke", () => {
  const j = new Journey();
  Object.assign(j, { hour: 20, requested: false, extension: 0 });
  run(j, 6);
  j.requested = true;
  run(j, 1);
  assert.equal(j.extension, 0);
  run(j, 2);
  assert.ok(j.extension > 0 && j.extension < 1);
  j.requested = false;
  run(j, 6);
  assert.equal(j.speed, 5);
});
test("automatic dawn stop, depletion, full solar recovery and midnight rollover", () => {
  const j = new Journey();
  Object.assign(j, { hour: 23, extension: 0, requested: false, charge: 2 });
  run(j, 14);
  assert.equal(j.day, 2);
  assert.equal(j.charge, 0);
  assert.equal(j.speed, 0);
  j.requested = true;
  run(j, 180);
  assert.equal(j.charge, 100);
  j.requested = false;
  run(j, 110);
  assert.ok(j.speed > 0);
  run(j, 20);
  assert.equal(j.speed, 0);
  assert.ok(j.daylight);
});
test("stowed panels provide no daytime charge", () => {
  const j = new Journey();
  j.requested = false;
  run(j, 35);
  assert.equal(j.charge, 52);
  assert.equal(j.distance, 0);
});
