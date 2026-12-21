import { test } from "node:test";
import assert from "node:assert/strict";
import { units, formatTemp, formatSpeed, roadSpeed } from "../src/units.ts";

test("temperature and speed preferences are independent", () => {
  assert.equal(formatTemp(0), "0.0°C");
  assert.equal(formatSpeed(36), "10.0 m/s");
  assert.equal(roadSpeed(-2), "-3.6 m/s");
  units.temperature = "°F";
  assert.equal(formatTemp(0), "32.0°F");
  assert.equal(formatTemp(-40, 0), "-40°F");
  assert.equal(roadSpeed(2), "3.6 m/s");
  units.speed = "mi/hr";
  assert.equal(formatSpeed(16.09344), "10.0 mi/hr");
  assert.equal(roadSpeed(2), "8.1 mi/hr");
  assert.equal(formatTemp(21), "69.8°F");
});
