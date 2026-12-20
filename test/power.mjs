import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
function run(j, seconds) {
  for (let n = 0; n < seconds * 60; n++) {
    j.step(1 / 60);
    assert.ok(j.charge >= 0 && j.charge <= 100);
    if (!j.charge) assert.equal(j.speed, 0);
  }
}
test("cruise starts immediately and continues across sunset, midnight and dawn with panels out", () => {
  const j = new Journey();
  j.cruise = 2;
  j.command("nav");
  j.step(1 / 60);
  assert.ok(j.distance > 0);
  run(j, 170);
  assert.equal(j.day, 2);
  assert.equal(j.daylight, true);
  assert.equal(j.speed, 2);
  assert.equal(j.extension, 1);
});
test("panels can change direction while driving without braking", () => {
  const j = new Journey();
  j.command("nav");
  run(j, 4);
  assert.ok(j.solar > 0);
  j.command("solar");
  run(j, 1);
  assert.ok(j.extension > 0 && j.extension < 1);
  assert.equal(j.solar, 0);
  assert.equal(j.speed, 5);
  j.command("solar");
  run(j, 2);
  assert.equal(j.extension, 1);
  assert.equal(j.speed, 5);
});
test("higher speeds cost more energy per metre in either direction", () => {
  const j = new Journey();
  j.hour = 22;
  j.manual(0.5);
  run(j, 3);
  const draw = j.draw,
    efficiency = j.efficiency;
  j.manual(1);
  run(j, 3);
  assert.ok(j.draw > 2 * draw && j.efficiency < efficiency);
  const full = j.draw;
  j.manual(-1);
  run(j, 6);
  assert.equal(j.speed, -5);
  assert.equal(j.draw, full);
  const before = { ...j };
  run(j, 1);
  assert.ok(
    j.charge < before.charge &&
      j.odometer > before.odometer &&
      j.distance < before.distance,
  );
});
test("manual takes over, brakes on release and preserves cruise setting", () => {
  const j = new Journey();
  j.cruise = 1;
  j.command("nav");
  run(j, 2);
  j.manual(-0.8);
  run(j, 5);
  assert.equal(j.autopilot, false);
  assert.equal(j.speed, -4);
  assert.equal(j.stairLift, 1);
  j.manual(0);
  run(j, 3);
  assert.equal(j.speed, 0);
  assert.equal(j.stairLift, 0);
  j.command("nav");
  run(j, 1);
  assert.equal(j.speed, 1);
});
for (const mode of ["auto", 1, -1]) {
  test("depletion stops " + mode + " and prevents empty restarts", () => {
    const j = new Journey();
    j.hour = 22;
    j.charge = 0.1;
    function start() {
      if (mode === "auto") j.command("nav");
      else j.manual(mode);
    }
    start();
    run(j, 4);
    assert.equal(j.charge, 0);
    assert.equal(j.speed, 0);
    assert.equal(j.state, "Battery empty");
    assert.ok(j.odometer > 0);
    const end = j.distance;
    start();
    run(j, 1);
    assert.equal(j.distance, end);
    assert.equal(j.speed, 0);
    j.hour = 12;
    run(j, 1);
    assert.ok(j.charge > 0);
    assert.equal(j.distance, end);
    start();
    run(j, 1);
    assert.notEqual(j.distance, end);
  });
}
import { Walker } from "../src/ship.ts";
test("vehicle commands require the corresponding cab station in walk view", () => {
  const j = new Journey();
  const w = new Walker({ x: 0, z: 0, deck: 1 });
  j.operate(w, false);
  assert.equal(j.requested, true);
  assert.equal(j.autopilot, false);
  w.p = { x: -1, z: -8, deck: 0 };
  j.operate(w, true);
  assert.equal(j.requested, true);
  j.operate(w, false);
  assert.equal(j.requested, false);
  j.hour = 20;
  run(j, 10);
  assert.equal(j.distance, 0);
  w.p.x = -2;
  w.p.z = -8.5;
  j.operate(w, false);
  assert.equal(j.requested, false);
  run(j, 5);
  assert.equal(j.speed, 5);
  j.operate(w, false);
  run(j, 3);
  assert.equal(j.speed, 0);
});
