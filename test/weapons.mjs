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
    assert.ok(kit.shoot("shotgun"));
    assert.ok(!kit.shoot("shotgun"));
    kit.step(1, "shotgun");
  }
  assert.ok(!kit.shoot("shotgun"));
  kit.reload("shotgun");
  kit.step(1, "shotgun");
  assert.ok(!kit.shoot("shotgun"));
  kit.step(1, "shotgun");
  assert.equal(kit.ammo.shells, 6);
});

test("Rifle fires 30 rounds automatically, then reloads itself without holding up its launcher", () => {
  const kit = new Loadout();
  const burst = (ticks) => {
    let shots = 0;
    for (let i = 0; i < ticks; i++) {
      if (kit.shoot("rifle")) shots++;
      kit.step(1 / 60, "rifle");
    }
    return shots;
  };
  assert.equal(burst(60), 12);
  assert.equal(burst(120), 18);
  assert.equal(kit.ammo.rifle, 0);
  assert.ok(kit.launch("rifle"));
  assert.ok(!kit.launch("rifle"));
  // Putting it away interrupts the reload, which starts over when drawn again.
  kit.step(3, "shotgun");
  assert.equal(kit.ammo.rifle, 0);
  kit.step(1, "rifle");
  assert.ok(!kit.shoot("rifle"));
  kit.step(1, "rifle");
  assert.equal(kit.ammo.rifle, 30);
  assert.equal(kit.ammo.shells, 6);
  assert.ok(!kit.launch("shotgun"));
});

test("Rifle and rail launches stay unlimited with cooldowns", () => {
  const kit = new Loadout();
  const before = {...kit.ammo};
  for (let i = 0; i < 30; i++) {
    for (const source of ["rifle", "rail"]) {
      assert.ok(kit.launch(source));
      assert.ok(!kit.launch(source));
      kit.step(2, source);
    }
  }
  assert.deepEqual(kit.ammo, before);
});

test("Turrets fire once per press and reload indefinitely, independently of the player", () => {
  const kit = new Loadout();
  assert.ok(kit.launch("rail"));
  for (let magazine = 0; magazine < 10; magazine++) {
    for (let i = 0; i < 5; i++) assert.ok(kit.launch("port"));
    assert.ok(!kit.launch("port"));
    assert.equal(kit.loading, 2);
    kit.step(1, "port");
    assert.ok(!kit.launch("port"));
    kit.step(1, "port");
    assert.equal(kit.ammo.port, 5);
    assert.equal(kit.ammo.starboard, 5);
  }
  assert.ok(kit.launch("starboard"));
  kit.reload("starboard");
  kit.step(2, "shotgun");
  assert.equal(kit.ammo.starboard, 4);
});

test("Manual top-ups work and empty magazines resume loading on remount", () => {
  const kit = new Loadout();
  kit.launch("starboard");
  kit.reload("starboard");
  kit.step(2, "starboard");
  assert.equal(kit.ammo.starboard, 5);
  for (let i=0; i<5; i++) kit.launch("starboard");
  kit.step(1, "starboard");
  kit.reload("starboard");
  assert.equal(kit.loading, 1);
  kit.step(1, "shotgun");
  assert.equal(kit.ammo.starboard, 0);
  kit.step(2, "starboard");
  assert.equal(kit.ammo.starboard, 5);
});

test("Paired guns take turns, and one keeps firing while the other reloads", () => {
  const gun = new Weapon(false, undefined, true);
  assert.equal(ticks(gun, 60), 20);
  assert.deepEqual(gun.cans.map((c) => c.rounds), [capacity - 10, capacity - 10]);
  gun.replaceCan();
  const [first, second] = gun.cans;
  assert.ok(first.reload && !second.reload);
  assert.equal(ticks(gun, 60), 10, "half the rate from the one still loaded");
  assert.equal(second.rounds, capacity - 20);
  // Asking again changes the other one.
  gun.replaceCan();
  assert.ok(first.reload && second.reload);
  assert.equal(ticks(gun, 60), 0);
  ticks(gun, 90, false);
  assert.deepEqual(gun.cans, Array(2).fill({ rounds: capacity, reload: 0 }));
  assert.equal(gun.spent, -1);
  // Fired dry, both stop until told to reload.
  assert.equal(ticks(gun, 900), 2 * capacity);
});
