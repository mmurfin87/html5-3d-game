import test from "node:test";
import assert from "node:assert/strict";
import { Pack } from "../src/dogs.ts";
const away = { deck: -2, x: 0, z: 0, name: "p1" };
function run(p, seconds) {
  for (let i = 0; i < seconds * 30; i++) {
    p.step(1 / 30, [away], 1);
    stepDoors(p.doors, away, 0, 0, 1 / 30);
  }
}
test("Miso can finish settling after leaving a territorial dispute", () => {
  const p = new Pack(new CabDoors(structure)),
    t = p.tasks[3],
    anchor = "2:1,3";
  Object.assign(p.dogs[3], p.map.cells.get(anchor), { anchor, energy: 0.55 });
  Object.assign(t, {
    action: "Rest",
    target: anchor,
    goal: p.map.cells.get(anchor),
    avoid: "Soot",
    avoidUntil: 9,
  });
  run(p, 3);
  assert.equal(t.target, anchor);
  assert.ok(t.arrived >= 2);
  assert.equal(p.stats[3].switches, 0);
});
test("Learned distrust makes a cat give a nearby dog space", () => {
  const p = new Pack(new CabDoors(structure)),
    anchor = "2:3,5";
  Object.assign(p.dogs[0], p.map.cells.get(anchor), { anchor });
  p.experience(4, "Willow", "Chased by dog", -0.2, -0.5);
  run(p, 0.3);
  assert.equal(p.tasks[4].action, "Retreat");
  assert.equal(p.stats[4].recentDecisions[0].why, "Avoid Willow");
  assert.equal(p.stats[4].rankingChanges, 1);
});
test("Cats climb voluntarily and respond to calls while perched", () => {
  const p = new Pack(new CabDoors(structure));
  for (let i = 0; i < 150 && !p.tasks[3].shelter; i++) run(p, 0.3);
  assert.equal(p.tasks[3].action, "Lookout");
  assert.equal(p.tasks[3].shelter.kind, "tree");
  p.sound("Call");
  for (let i = 0; i < 10; i++) p.step(1 / 30, [{ deck: 2, x: 0, z: 0, name: "p1" }], 1);
  assert.equal(p.tasks[3].shelter, null);
  assert.equal(p.tasks[3].target, "Call");
});
test("Quiet activities and compact decision telemetry coexist with complete saves", () => {
  const p = new Pack(new CabDoors(structure));
  run(p, 150);
  const { dogs, format } = JSON.parse(p.behaviorReport());
  assert.equal(format, "homeship-animals-v3");
  assert.ok(dogs[2].session.activitySeconds.Sniff > 0);
  assert.ok(dogs[2].session.activitySeconds.Survey > 0);
  for (const d of dogs) {
    assert.ok(!("choices" in d.task));
    assert.ok(Object.keys(d.state.places).length <= 5);
    assert.ok(
      d.session.recentDecisions.every((x) => x.why && x.topScores.length <= 3),
    );
  }
  assert.ok(Object.keys(p.save().dogs[0].places).length > 5);
});
test("Familiar exploration alone cannot keep raising confidence", () => {
  const p = new Pack(new CabDoors(structure)),
    d = p.dogs[0];
  d.places[d.anchor] = {
    comfort: 0.5,
    safety: 0.7,
    familiarity: 0.9,
    lastVisited: 0,
  };
  Object.assign(p.tasks[0], { action: "Wander", target: d.anchor, arrived: 3 });
  for (let n = 0; n < 100; n++) p.finish(0);
  assert.equal(d.evidence.brave, 0);
});

import { newFlock, stepFlock } from "../src/chickens.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { pens } from "../src/pen.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());
test("Timid hens choose distance from a disliked neighbor", () => {
  const f = newFlock(),
    [, pepper, juniper] = f.birds;
  juniper.affinity[pepper.id] = -0.3;
  stepFlock(f, 1 / 60, false, pens(structure.plan)[0]);
  assert.equal(f.journal.counts["Juniper / Kept distance / Pepper"], 1);
  assert.ok(
    Math.hypot(juniper.goal.x - pepper.x, juniper.goal.z - pepper.z) > 0.9,
  );
});
