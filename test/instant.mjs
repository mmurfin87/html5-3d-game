import test from "node:test";
import assert from "node:assert/strict";
import { truckGuns } from "../src/gunSites.ts";
import { network, tick } from "./support/network.mjs";

// What a player does shows at once, however far away the server is.
const far = 9; // Ticks each way.

function aboard() {
  const net = network(far), ann = net.join("Ann");
  net.run(.5);
  const go = (me, p) => {
    Object.assign(net.real(me).p, p);
    Object.assign(me.walker.p, p);
    net.run(.7);
    me.events.length = 0;
  };
  const guns = (me) => me.voyage.battery.stations;
  return { ...net, ann, go, guns };
}
const count = (me, is) => me.events.filter((e) => e.is === is).length;
const gunner = (test) => truckGuns.findIndex(test);
const beside = (i) => ({ deck: Math.floor(truckGuns[i].deck), x: truckGuns[i].x, z: truckGuns[i].z });

test("a knob follows the hand", () => {
  const { ann, run, ship } = aboard();
  ann.mirror.send({ do: "sit", seat: "driver" });
  assert.equal(ann.voyage.craft.seats.seat("p1"), "driver");
  let speed = 1;
  ann.mirror.send({ do: "cruise", speed });
  run(1, () => {
    assert.equal(ann.voyage.journey.cruise, speed);
    speed = Math.round((speed + .05) * 100) / 100;
    ann.mirror.send({ do: "cruise", speed });
    assert.equal(ann.voyage.journey.cruise, speed);
  });
  assert.notEqual(ship.journey.cruise, speed, "the server is still behind");
  run(1);
  assert.equal(ship.journey.cruise, speed);
  assert.equal(ann.voyage.journey.cruise, speed);
});

test("switches stay where they are put", () => {
  const { ann, run, ship } = aboard(), j = ann.voyage.journey, { consoles, doors } = ann.voyage.craft;
  ann.mirror.send({ do: "sit", seat: "driver" });
  for (const [command, now] of [
    [{ do: "cabLight", to: "Red" }, () => j.lights.cab === "Red"],
    [{ do: "headlights", to: "Off" }, () => j.headlights === "Off"],
    [{ do: "device", id: "radio", on: false }, () => !j.switches.radio],
    [{ do: "tune", channel: 7 }, () => consoles.channel === 7],
    [{ do: "radar", view: "wind" }, () => consoles.radar.view === "wind"],
    [{ do: "monitor", side: 0, mode: "Stay", feed: 1 }, () => consoles.monitors.units[0].mode === "Stay" && consoles.monitors.units[0].feed === 1],
    [{ do: "panels", out: true }, () => j.requested],
    [{ do: "pilot", on: false }, () => !j.autopilot],
    [{ do: "doors", auto: false }, () => !doors.auto && doors.leaves.every((d) => d.mode === "Manual")],
    [{ do: "pace", fast: true }, () => ann.world.fast],
    [{ do: "holdFire", on: true }, () => ann.voyage.household.crew.holdFire],
  ]) {
    assert.ok(!now(), command.do + " starts otherwise");
    ann.mirror.send(command);
    assert.ok(now(), command.do + " at once");
    run(.7, () => assert.ok(now(), command.do + " never goes back"));
  }
  assert.equal(ship.journey.switches.radio, false);
  assert.equal(ship.craft.consoles.channel, 7);
});

test("the server has the last word on a seat or a switch", () => {
  const { ann, join, run, ship } = aboard(), bo = join("Bo");
  run(1);
  for (const me of [ann, bo]) {
    me.mirror.send({ do: "sit", seat: "driver" });
    assert.equal(me.voyage.craft.seats.seat(me.player.id), "driver");
  }
  bo.mirror.send({ do: "tune", channel: 4 });
  run(1);
  const driver = ship.craft.seats.occupant("driver");
  for (const me of [ann, bo]) {
    assert.equal(me.voyage.craft.seats.occupant("driver"), driver);
    assert.equal(me.voyage.craft.consoles.channel, ship.craft.consoles.channel);
  }
  // Something the server never carries out goes back to how it was.
  const { journey } = ship, me = driver === "p1" ? ann : bo;
  Object.defineProperty(journey, "cruise", { get: () => 5, set() {}, enumerable: true, configurable: true });
  me.mirror.send({ do: "cruise", speed: 2 });
  assert.equal(me.voyage.journey.cruise, 2);
  run(1);
  assert.equal(me.voyage.journey.cruise, 5);
});

test("a door goes straight to where it is pushed", () => {
  const { ann, join, run, ship } = aboard(), bo = join("Bo");
  ann.mirror.send({ do: "sit", seat: "driver" });
  ann.mirror.send({ do: "doors", auto: false });
  run(1.5);
  const door = ann.voyage.craft.doors.leaves.findLast((d) => d.deck > 0);
  for (const way of [1, -1]) {
    ann.mirror.send({ do: "door", name: door.name });
    let last = door.open;
    run(tick);
    assert.ok((door.open - last) * way > 0, "moves at once");
    run(1.5, () => {
      assert.ok((door.open - last) * way >= -1e-9, `${way}: from ${last} to ${door.open}`);
      last = door.open;
    });
    assert.equal(door.open, way > 0 ? 1 : 0);
    for (const v of [ship, bo.voyage]) assert.equal(v.craft.doors.leaf(door.name).open, door.open);
  }
});

for (const [name, index] of [["rail gun", gunner((s) => s.deck === 0 && s.z > -8)], ["turret", gunner((s) => s.deck === 1)],
  ["flak", gunner((s) => s.deck > 2 && s.z < 0)]])
  test(`a ${name} fires as soon as the trigger is pulled`, () => {
    const { ann, join, run, ship, go, guns } = aboard(), bo = join("Bo");
    go(ann, beside(index));
    bo.events.length = 0;
    ann.mirror.send({ do: "sit", seat: "gun:" + index });
    assert.equal(ann.voyage.battery.held(ann.player)?.index, index);
    ann.mirror.send({ do: "aim", yaw: .3, pitch: .5, auto: false });
    ann.mirror.send({ do: "trigger", held: true });
    run(tick);
    assert.equal(count(ann, "fired"), 1);
    assert.ok(ann.voyage.battery.shots.some((s) => s.live));
    const mine = guns(ann)[index].weapon, real = ship.battery.stations[index].weapon;
    let { heat, rounds } = mine;
    run(2, () => {
      if (!mine.overheated && !real.overheated) assert.ok(mine.heat >= heat - .5 && mine.rounds <= rounds, "never jumps back");
      ({ heat, rounds } = mine);
    });
    ann.mirror.send({ do: "trigger", held: false });
    run(tick);
    const fired = count(ann, "fired");
    run(1.6);
    assert.equal(count(ann, "fired"), fired, "stops at once");
    assert.ok(Math.abs(count(bo, "fired") - fired) <= 1, `${fired} here, ${count(bo, "fired")} there`);
    assert.ok(Math.abs(mine.heat - real.heat) < 9); // Still cooling.
    assert.equal(mine.rounds, real.rounds);
    assert.ok(Math.abs(count(ann, "blast") - count(bo, "blast")) <= 1, "each burst shows once");
    if (name === "flak") assert.ok(count(ann, "blast") > 2);
    // Loading starts here first too.
    if (name !== "rail gun") return;
    ann.mirror.send({ do: "reload" });
    assert.ok(mine.reload > 2);
    run(1, () => assert.ok(mine.reload > 0));
    run(2);
    assert.equal(mine.rounds, real.rounds);
    assert.equal(mine.reload, 0);
  });

test("weapons in hand and grenades go off once, at once", () => {
  const { ann, join, run, ship } = aboard(), bo = join("Bo"), { loadout } = ann.player;
  const real = () => ship.riders.find((r) => r.player.id === "p1").player.loadout;
  run(1);
  ann.events.length = bo.events.length = 0;
  ann.mirror.send({ do: "draw", weapon: "shotgun" });
  ann.mirror.send({ do: "trigger", held: true });
  ann.mirror.send({ do: "trigger", held: false });
  assert.equal(loadout.ammo.shells, 5);
  run(tick);
  assert.equal(count(ann, "shot"), 1);
  run(1, () => assert.equal(loadout.ammo.shells, 5));
  assert.equal(real().ammo.shells, 5);
  ann.mirror.send({ do: "draw", weapon: "rifle" });
  ann.mirror.send({ do: "trigger", held: true });
  let { rifle } = loadout.ammo;
  run(1, () => { assert.ok(loadout.ammo.rifle <= rifle); rifle = loadout.ammo.rifle; });
  ann.mirror.send({ do: "trigger", held: false });
  run(1);
  assert.ok(real().ammo.rifle < 25);
  assert.equal(loadout.ammo.rifle, real().ammo.rifle);
  assert.ok(Math.abs(count(ann, "shot") - count(bo, "shot")) <= 1);
  ann.mirror.send({ do: "launch" });
  assert.equal(ann.voyage.arsenal.rounds.length, 1);
  run(far * tick, () => assert.equal(ann.voyage.arsenal.rounds.length, 1));
  run(5);
  assert.deepEqual([ann, bo].map((me) => count(me, "blast")), [1, 1]);
  assert.equal(ann.voyage.arsenal.rounds.length, 0);
});
