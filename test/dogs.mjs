import { test } from "node:test";
import assert from "node:assert/strict";
import { Pack } from "../src/dogs.ts";
import { addTurn } from "../src/layout.ts";
import { fitsFloor, Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());
const player = { x: -1, z: -6, deck: 0, name: "p1" };
const advance = (pack, seconds, p = player) => {
  for (let i = 0; i < seconds * 60; i++) {
    pack.step(1 / 60, [p], 1);
    stepDoors(pack.doors, p, 0, 0, 1 / 60);
  }
};
test("A call gives a reachable destination and petting rewards the nearest dog once", () => {
  const pack = new Pack(new CabDoors(structure));
  pack.sound("Call");
  advance(pack, 0.5);
  assert.equal(pack.tasks[0].action, "Investigate");
  assert.equal(pack.pet({ ...player, deck: 1 }), undefined);
  assert.equal(pack.pet(player), "Willow");
  assert.equal(pack.pet(player), undefined);
  const d = pack.dogs[0];
  assert.ok(d.bonds.p1.affection > 0.5);
  advance(pack, 3);
  assert.deepEqual(d.values["Investigate Call"], { reward: 0.625, count: 1 });
  assert.equal(
    pack.dogs[1].history.some((h) => h.action === "Pet"),
    false,
  );
});
test("Gunfire bursts are one experience with individual responses and habituation", () => {
  const p = new Pack(new CabDoors(structure));
  for (let j = 0; j < 5; j++) {
    p.sound("Gunfire", 1, player);
    advance(p, 0.1);
  }
  assert.ok(p.dogs[1].fear > p.dogs[0].fear);
  assert.equal(p.tasks[1].action, "Retreat");
  assert.equal(p.tasks[2].action, "Investigate");
  for (let j = 0; j < 25; j++) {
    p.sound("Gunfire", 1, player);
    advance(p, 0.1);
  }
  advance(p, 5);
  for (const dog of p.dogs) {
    assert.equal(dog.sounds.Gunfire.count, 1);
    assert.ok(dog.sounds.Gunfire.danger < 0.95);
  }
  p.sound("Thunder");
  advance(p, 5);
  assert.equal(p.dogs[0].sounds.Thunder.count, 1);
});
test("Dogs stay on accessible floors and stair flights, learn and consolidate at midnight", () => {
  const p = new Pack(new CabDoors(structure)),
    actions = new Set();
  for (let frame = 0; frame < 18000; frame++) {
    if (frame % 3600 === 0) p.sound("Call");
    p.step(1 / 60, [player], 1);
    p.dogs.forEach((d, i) => {
      if (!p.tasks[i].waypoint || p.tasks[i].waypoint.deck === d.deck)
        assert.ok(fitsFloor(d, structure.plan));
      actions.add(p.tasks[i].action);
      assert.ok(d.history.length <= 20);
    });
  }
  for (const a of ["Rest", "Wander", "Approach", "Follow"])
    assert.ok(actions.has(a), a);
  assert.ok(
    p.dogs.some((d) => Object.values(d.places).some((l) => l.comfort > 0.5)),
  );
  assert.ok(p.dogs.every((d) => d.confidence === 0));
  p.step(1 / 60, [player], 2);
  assert.ok(p.dogs.some((d) => d.confidence > 0 && d.sociability > 0));
  const saved = JSON.parse(JSON.stringify(p.save()));
  p.reset(saved);
  assert.deepEqual(p.save(), saved);
  p.reset();
  assert.equal(p.dogs[0].history.length, 0);
});
function meet(p, player, seconds = 40) {
  const arrived = new Set();
  for (let j = 0; j < seconds * 4; j++) {
    advance(p, 0.25, player);
    p.dogs.forEach((d) => {
      if (
        d.deck === player.deck &&
        Math.hypot(d.x - player.x, d.z - player.z) < 1.5
      )
        arrived.add(d.name);
    });
    if (arrived.size === p.dogs.length) return;
  }
  assert.fail(
    JSON.stringify({
      player,
      arrived: [...arrived],
      dogs: p.dogs.map((d) => d.anchor),
    }),
  );
}
test("All five pets come to onboard walkways, the cab and every deck, including long calls", () => {
  const p = new Pack(new CabDoors(structure));
  for (const [deck, x, z] of [
    [0, -5, -8],
    [0, 0, -8],
    [-1, 1, 7],
    [3, 0, -6],
    [2, 0, 0],
    [1, 0, 0],
    [0, 0, 5],
  ]) {
    p.sound("Call");
    meet(p, { deck, x, z, name: "p1" });
    advance(p, 1.25, { deck, x, z, name: "p1" });
  }
});
test("A called dog follows a departing player upstairs without another call", () => {
  const p = new Pack(new CabDoors(structure));
  p.sound("Call");
  advance(p, 1);
  const upstairs = { deck: 1, x: -2, z: 0, name: "p1" };
  advance(p, 0.5, upstairs);
  assert.equal(p.tasks[0].action, "Follow");
  advance(p, 9, upstairs);
  assert.equal(p.dogs[0].deck, 1);
  assert.ok(Math.hypot(p.dogs[0].x + 2, p.dogs[0].z) < 1.5);
});
test("A closed greenhouse exit holds a call until manual opening", () => {
  const p = new Pack(new CabDoors(structure)),
    roof = { deck: 3, x: 0, z: 0, name: "p1" };
  const door = p.doors.leaves.find((d) => d.name === "Greenhouse");
  door.setMode("Manual");
  p.sound("Call");
  advance(p, 15, roof);
  door.setMode("Manual");
  advance(p, 3, roof);
  assert.equal(door.open, 0);
  assert.deepEqual(p.dogs.map(d=>d.deck),[0,0,0,1,2]);
  door.press();
  meet(p, roof);
});
test("Automatic doors open for dogs and a closed Manual door diverts the pack", () => {
  const p = new Pack(new CabDoors(structure)),
    target = { deck: 0, x: 3, z: -9, name: "p1" };
  p.sound("Call");
  const door = p.doors.leaves.find((d) => d.name === "Main patio");
  for (let j = 0; j < 300 && door.open === 0; j++) advance(p, 1 / 60, target);
  assert.ok(door.open > 0);
  door.setMode("Manual");
  meet(p, target);
});
test("An edited switchback supports continuous stair heights and mid-flight saves", (t) => {
  t.after(() => structure.install({}));
  structure.install(addTurn({}, { deck: 0, x: -1, z: -1 }, "SEN"));
  const p = new Pack(new CabDoors(structure)),
    target = { deck: 1, x: 1, z: -1, name: "p1" };
  p.sound("Call");
  let saved = false;
  for (let j = 0; j < 1200; j++) {
    advance(p, 1 / 60, target);
    const height = p.height(0);
    if (height > 0 && height < 1 / 3) {
      const save = JSON.parse(JSON.stringify(p.save()));
      p.reset(save);
      assert.equal(p.height(0), height);
      saved = true;
      break;
    }
  }
  assert.ok(saved);
  p.sound("Call");
  meet(p, target);
});
