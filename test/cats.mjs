import test from "node:test";
import assert from "node:assert/strict";
import { Pack, validPack } from "../src/dogs.ts";
import { tile, Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());

const player = { x: 0, z: 0, deck: 1, name: "p1" };
function run(p, seconds, defense) {
  for (let i = 0; i < seconds * 30; i++) {
    p.step(1 / 30, [player], 1, defense);
    stepDoors(p.doors, player, 0, 0, 1 / 30);
  }
}
test("Three-dog saves gain cats once and retain learning through save and export", () => {
  const p = new Pack(new CabDoors(structure)),
    legacy = p.save();
  legacy.dogs.length = 3;
  assert.ok(validPack(legacy));
  p.reset(legacy);
  assert.deepEqual(p.dogs.slice(0, 3), legacy.dogs);
  assert.equal(p.pet({ ...p.dogs[3], name: "p1" }), "Miso");
  const save = JSON.parse(JSON.stringify(p.save()));
  assert.ok(validPack(save));
  p.reset(save);
  const report = JSON.parse(p.behaviorReport());
  assert.equal(report.dogs.length, 3);
  assert.deepEqual(
    report.cats.map((c) => c.state.name),
    ["Miso", "Soot"],
  );
  assert.ok(report.cats[0].state.bonds.p1.affection > 0.5);
  assert.equal(report.cats[0].state.journal.recent.at(-1).kind, "Pet");
});
test("Cats watch from outside the active pen and learn from it", (t) => {
  t.after(() => structure.install({}));
  const p = new Pack(new CabDoors(structure));
  run(p, 38);
  const soot = p.dogs[4];
  assert.ok(p.stats[4].activitySeconds.Watch > 0);
  assert.ok(Object.keys(soot.values).some((k) => k.startsWith("Watch ")));
  for (const [cell, pen] of p.watch) {
    assert.notEqual(tile(cell.deck, cell.x, cell.z, structure.plan), "pen");
    assert.equal(tile(pen.deck, pen.x, pen.z, structure.plan), "pen");
  }
  structure.install(
    Object.fromEntries(
      [2, 3].flatMap((x) =>
        [2, 3, 4].map((z) => ["2," + x + "," + z, "floor"]),
      ),
    ),
  );
  p.reset(p.save());
  assert.equal(p.watch.size, 0);
});
test("Cats meow when they arrive and take cover instead of attacking or barking", () => {
  const p = new Pack(new CabDoors(structure)),
    meows = [],
    alerts = [];
  p.meow = (i) => meows.push(i);
  p.alert = (i) => alerts.push(i);
  p.sound("Call");
  run(p, 25);
  assert.deepEqual(meows.sort(), [3, 4]);
  const c = p.dogs[4];
  const enemy = { x: c.x, z: c.z, deck: c.deck, aboard: true };
  run(p, 0.3, { voices: [enemy], bite() {} });
  assert.equal(p.tasks[4].action, "Retreat");
  assert.equal(alerts.length, 1);
  assert.ok(alerts[0] < 3);
});
