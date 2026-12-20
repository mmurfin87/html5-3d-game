import test from "node:test";
import assert from "node:assert/strict";
import { Weapon, capacity, Loadout } from "../src/weapons.ts";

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

test("Shotgun pumps between shots and takes six shells before reloading", () => {
  const kit = new Loadout();
  for (let i = 0; i < 6; i++) {
    assert.ok(kit.shoot());
    assert.ok(!kit.shoot());
    kit.step(1, "hand");
  }
  assert.ok(!kit.shoot());
  kit.reload("hand");
  kit.step(1, "hand");
  assert.ok(!kit.shoot());
  kit.step(1, "hand");
  assert.equal(kit.ammo.shells, 6);
});

test("Hand throws and rail launches share inventory, with one rail round per press", () => {
  const kit = new Loadout();
  kit.ammo.grenades = 2;
  assert.ok(kit.launch("rail"));
  assert.ok(!kit.launch("rail"));
  kit.step(2, "hand");
  assert.ok(kit.launch("hand"));
  kit.step(2, "rail");
  assert.ok(!kit.launch("rail"));
  assert.equal(kit.ammo.grenades, 0);
  assert.ok(kit.launch("starboard"));
});

test("Each turret has five rounds and reloads only from the available pack", () => {
  const kit = new Loadout();
  for (let i = 0; i < 5; i++) {
    assert.ok(kit.launch("port"));
    kit.step(1, "port");
  }
  assert.ok(!kit.launch("port"));
  assert.deepEqual(kit.ammo, {shells:6, grenades:12, port:0, starboard:5});
  kit.reload("port");
  kit.step(2, "hand");
  assert.equal(kit.ammo.port, 0);
  kit.ammo.grenades = 3;
  kit.reload("port");
  kit.step(1, "port");
  assert.equal(kit.ammo.grenades, 3);
  kit.step(1, "port");
  assert.equal(kit.ammo.port, 3);
  assert.equal(kit.ammo.grenades, 0);
});
