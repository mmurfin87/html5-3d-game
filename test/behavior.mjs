import { test } from "node:test";
import assert from "node:assert/strict";
import { Pack } from "../src/dogs.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";

const structure = new Structure(homeship());

test("behavior report covers the pack and keeps session observations out of saves", () => {
  const pack = new Pack(new CabDoors(structure));
  const player = { deck: 0, x: -1, z: -6, name: "p1" };
  pack.sound("Call");
  for (let i = 0; i < 60; i++) pack.step(1 / 60, [player], 1);
  pack.pet(player);
  const save = pack.save();
  const report = JSON.parse(pack.behaviorReport());
  assert.deepEqual(pack.save(), save);
  assert.equal(report.dogs.length, 3);
  assert.equal(report.dogs[0].session.pets, 1);
  for (const dog of report.dogs) {
    assert.equal(dog.state.name, dog.innate.name);
    assert.equal(dog.session.recentDecisions[0].target, "Call");
    assert.ok(dog.session.recentDecisions[0].topScores.length);
    assert.equal(Object.values(dog.session.activitySeconds).reduce((a,b)=>a+b), 1);
  }
  pack.reset(save);
  const restored = JSON.parse(pack.behaviorReport());
  assert.equal(restored.recordingStartSeconds, 1);
  assert.equal(restored.dogs[0].session.pets, 0);
  assert.deepEqual(restored.dogs[0].state.history, report.dogs[0].state.history);
});
