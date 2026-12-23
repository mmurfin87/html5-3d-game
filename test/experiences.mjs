import { test } from "node:test";
import assert from "node:assert/strict";
import { Pack, validPack } from "../src/dogs.ts";
import {
  newFlock,
  stepFlock,
  validFlock,
  upgradeFlock,
} from "../src/chickens.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { pens } from "../src/pen.ts";

const structure = new Structure(homeship());

const away = { deck: -2, x: 0, z: 0, name: "p1" };
function neighbors() {
  const p = new Pack(new CabDoors(structure));
  for (const [i, key] of ["-2,6", "-1,6"].entries())
    Object.assign(p.dogs[i], p.map.cells.get(key), {
      anchor: key,
      energy: 0.35,
    });
  return p;
}
function sit(p, i) {
  const d = p.dogs[i];
  Object.assign(p.tasks[i], {
    action: "Rest",
    target: d.anchor,
    arrived: 4,
    goal: p.map.cells.get(d.anchor),
  });
}
test("Repeated naps establish a fading territory. A dispute ends with withdrawal, not injury", () => {
  const p = neighbors(),
    [owner, visitor] = p.dogs;
  sit(p, 0);
  for (let i = 0; i < 4; i++) p.finish(0);
  assert.equal(p.territory(0).tile, owner.anchor);
  Object.assign(p.tasks[1], { action: "Approach", target: owner.name });
  const notices = [];
  p.dispute = (...args) => notices.push(args);
  for (let i = 0; i < 3; i++) p.interactions([away]);
  assert.deepEqual(notices, [[0, 1, "Scuffle"]]);
  assert.ok(owner.bonds.Biscuit.affection < 0.5);
  assert.ok(visitor.bonds.Willow.trust < 0.5);
  assert.ok(validPack(p.save()));
  for (let i = 0; i < 120; i++) p.step(1 / 60, [away], 1);
  assert.ok(p.tasks[1].displayUntil > p.time);
  for (let i = 0; i < 390; i++) p.step(1 / 60, [away], 1);
  assert.equal(p.tasks[1].action, "Retreat");
  assert.equal(notices.length, 1);
  p.step(1 / 60, [away], 2);
  assert.ok(visitor.confidence < 0 && visitor.sociability < 0);
  assert.ok(validPack(p.save()));
  p.time += 1500;
  assert.equal(p.territory(0), undefined);
});

test("Sharing space alone builds familiarity, shared sleep builds trust and repairs bonds", () => {
  const p = neighbors(),
    d = p.dogs[0];
  for (let i = 0; i < 20; i++) p.interactions([away]);
  assert.equal(d.bonds.Biscuit.affection, 0.5);
  sit(p, 0);
  sit(p, 1);
  d.bonds.Biscuit.affection = 0.4;
  for (let i = 0; i < 60; i++) p.step(1 / 60, [away], 1);
  const b = d.bonds.Biscuit;
  assert.ok(b.familiarity > 0 && b.trust > 0.5 && b.affection > 0.4);
  assert.equal(d.journal.counts["Willow / Made peace / Biscuit"], 1);
  p.step(1 / 60, [away], 2);
  assert.ok(d.sociability > 0);
});

test("Scares leave individual memories and comforting a frightened dog is recorded", () => {
  const p = new Pack(new CabDoors(structure));
  p.sound("Gunfire");
  p.pet({ ...p.dogs[1], name: "p1" });
  for (let i = 0; i < 300; i++) p.step(1 / 60, [away], 1);
  assert.ok(p.dogs[1].sounds.Gunfire.danger > p.dogs[0].sounds.Gunfire.danger);
  assert.equal(p.dogs[1].journal.counts["Biscuit / Comforted / p1"], 1);
});

test("Birds remember both sides of a scuffle, keep chicks safe and export bounded learning histories", () => {
  const f = newFlock();
  for (let i = 0; i < 36000; i++) {
    stepFlock(f, 1 / 60, false, pens(structure.plan)[0]);
    for (const b of f.birds)
      if (b.fightUntil > f.elapsed) {
        assert.ok(b.age >= 120 && b.id !== f.hen);
        assert.equal(f.birds[b.opponent].opponent, b.id);
      }
  }
  const report = JSON.parse(new Pack(new CabDoors(structure)).behaviorReport(f));
  const { journal, birds } = report.flock;
  assert.ok(journal.recent.length <= 48);
  for (const kind of [
    "Scuffle",
    "Driven away",
    "Hatched chick",
    "Mother nearby",
  ])
    assert.ok(
      Object.keys(journal.counts).some((k) => k.includes(kind)),
      kind,
    );
  assert.ok(birds.some((b) => b.bold < b.innate.bold));
  assert.ok(birds.some((b) => b.social > b.innate.social));
  assert.ok(birds.some((b) => b.social < b.innate.social));
  assert.ok(validFlock(f));
});

test("Pre-journal saves migrate and malformed experience data fails validation", () => {
  const p = new Pack(new CabDoors(structure)),
    save = p.save(),
    f = newFlock();
  for (const d of save.dogs) delete d.journal;
  delete f.journal;
  delete f.sounds;
  for (const b of f.birds)
    for (const k of [
      "innate",
      "nextBond",
      "fightUntil",
      "truce",
      "opponent",
      "activities",
    ])
      delete b[k];
  assert.ok(validPack(save) && validFlock(f));
  p.reset(save);
  upgradeFlock(f);
  assert.deepEqual(p.dogs[0].journal.recent, []);
  assert.equal(f.birds[0].innate.social, 0.95);
  f.journal.recent.push({});
  p.dogs[0].journal.counts.bad = -1;
  assert.ok(!validFlock(f) && !validPack(p.save()));
});

test("A sustained pen fight makes repeated calls but only one social memory per participant", () => {
  const f = newFlock();
  const calls = [];
  function advance() {
    stepFlock(f, 1 / 60, false, pens(structure.plan)[0], (kind) => {
      if (kind === "squawk") calls.push(f.elapsed);
    });
  }
  while (!calls.length && f.elapsed < 600) advance();
  assert.ok(calls.length);
  const pair = f.birds.filter((b) => b.fightUntil > f.elapsed);
  assert.equal(pair.length, 2);
  const end = pair[0].fightUntil;
  assert.ok(Math.abs(end - f.elapsed - 8) < 0.001);
  while (f.elapsed < end) advance();
  assert.ok(calls.length >= 7);
  assert.ok(calls.at(-1) - calls[0] > 6);
  for (const kind of ["Scuffle", "Driven away"]) {
    assert.equal(f.journal.recent.filter((e) => e.kind === kind).length, 1);
  }
});
