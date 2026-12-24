import test from "node:test";
import assert from "node:assert/strict";
import { Group } from "three";
import { Pack } from "../src/dogs.ts";
import { coop } from "../src/coop.ts";
import { Henhouse } from "../src/henhouse.ts";
import {
  birdResponse,
  petBird,
  newFlock,
  validFlock,
} from "../src/chickens.ts";
import { clucks, fade } from "../src/affection.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";

const structure = new Structure(homeship());

test("Pet reactions reflect temperament, prior trust and fear and expire independently of tasks", () => {
  const p = new Pack(new CabDoors(structure));
  for (const i of [3, 4]) assert.equal(p.pet({ ...p.dogs[i], name: "p1" }, i), p.dogs[i].name);
  assert.ok(p.tasks[3].delight > p.tasks[4].delight);
  const initial = p.tasks[4].delight;
  p.reset(p.save());
  assert.equal(p.tasks[4].delight, 0);
  p.pet({ ...p.dogs[4], name: "p1" }, 4);
  assert.ok(p.tasks[4].delight > initial);
  p.reset(p.save());
  p.dogs[4].fear = 0.85;
  p.pet({ ...p.dogs[4], name: "p1" }, 4);
  assert.ok(p.tasks[4].delight < initial);
  assert.equal(fade(0.25, 2), 1);
  assert.equal(fade(2, 2), 0);
});
test("Shy birds warm up to petting and retain that trust after loading", () => {
  const f = newFlock();
  assert.ok(clucks(birdResponse(f, 0)) > clucks(birdResponse(f, 2)));
  for (const id of [2, -1]) {
    const before = birdResponse(f, id);
    for (let i = 0; i < 8; i++) petBird(f, id, "p1");
    const saved = JSON.parse(JSON.stringify(f));
    assert.ok(validFlock(saved));
    assert.ok(clucks(birdResponse(saved, id)) > clucks(before));
  }
});
test("Petting in the pen raises the bird's head and logs one cluck phrase", (t) => {
  globalThis.document = { getElementById: () => ({ closest: () => null }) };
  t.after(() => delete globalThis.document);
  const h = new Henhouse(structure), c = coop(new Group(), h),
    levels = [new Group(), new Group(), new Group()];
  const walker = { p: { deck: 2, x: 1, z: 3 }, doors: new Pack(new CabDoors(structure)).doors };
  const target = c.targets(walker, (name) => h.pet({ ...walker.p, name: "p1" }, name, walker.doors)).find((a) => a.name === "Poppy");
  c.render(levels);
  const head = target.body.children.at(-1),
    y = head.position.y;
  target.pet();
  h.step(0.2, false);
  c.render(levels);
  assert.ok(head.position.y > y);
  assert.equal(h.save().sounds.cluck, 1);
  assert.ok(validFlock(h.save()));
});
