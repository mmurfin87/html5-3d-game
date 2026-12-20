import test from "node:test";
import assert from "node:assert/strict";
import { Weapon, capacity } from "../src/weapons.ts";

function ticks(gun, count, trigger = true) {
  let shots = 0;
  for (let i = 0; i < count; i++) if (gun.step(1 / 60, trigger)) shots++;
  return shots;
}

test("Rail MG stops at empty and only fires again after replacing the can", () => {
  const gun = new Weapon(false);
  assert.equal(ticks(gun, 900), capacity);
  assert.equal(gun.heat, 0);
  gun.replaceCan();
  assert.equal(ticks(gun, 120), 0);
  ticks(gun, 30, false);
  assert.equal(gun.rounds, capacity);
  assert.equal(ticks(gun, 60), 10);
});
test("Twin MG alternates barrels, locks out at peak heat and cools without reloading", () => {
  const gun = new Weapon(true);
  assert.equal(ticks(gun, 4), 1);
  assert.equal(gun.barrel, 1);
  assert.equal(ticks(gun, 4), 1);
  assert.equal(gun.barrel, 0);
  assert.ok(ticks(gun, 270) > capacity);
  assert.ok(gun.overheated);
  gun.replaceCan();
  assert.equal(gun.reload, 0);
  assert.equal(ticks(gun, 100), 0);
  ticks(gun, 150, false);
  assert.equal(gun.heat, 0);
  assert.equal(ticks(gun, 60), 15);
});
