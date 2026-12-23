import test from "node:test";
import assert from "node:assert/strict";
import { Pack, validPack } from "../src/dogs.ts";
import { conditionsAt } from "../src/animalWeather.ts";
import { newSnow, seedExterior } from "../src/snow.ts";
import { drifts } from "../src/walkSnow.ts";
import { exposed } from "../src/exposure.ts";
import { coop } from "../src/coop.ts";
import { Group } from "three";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());
const rain = { type: "Rain", mm: 2 };
const flakes = { type: "Snow", mm: 6 };
const player = { deck: 0, x: 0, z: 0, name: "p1" };
function outside(i) {
  const pack = new Pack(new CabDoors(structure)),
    anchor = "3:0,0";
  Object.assign(pack.dogs[i], pack.map.cells.get(anchor), { anchor });
  return pack;
}
function run(p, sky, seconds = 0.3, snow) {
  for (let j = 0; j < seconds * 60; j++) {
    p.step(1 / 60, [player], 1, undefined, snow, sky);
    stepDoors(p.doors, player, 0, 0, 1 / 60);
  }
}
test("Shelter keeps out rain and falling snow but not tracked doorway drifts", () => {
  const snow = newSnow();
  snow[drifts.index].depth = 0.06;
  const inside = { deck: 0, x: -4, z: 0 };
  assert.deepEqual(conditionsAt(player, snow, rain), []);
  assert.deepEqual(
    conditionsAt(inside, snow, flakes).map((c) => c.kind),
    ["snow underfoot"],
  );
  const patio = { deck: 0, x: 3, z: -9 };
  assert.equal(conditionsAt(patio, snow, rain)[0].kind, "rain");
  assert.deepEqual(conditionsAt(patio, snow, { type: "Rain", mm: 0 }), []);
});
test("Scout plays, Willow investigates and Biscuit seeks shelter in the same shower", () => {
  for (const [i, mood] of [
    [2, "Play"],
    [0, "Inspect"],
    [1, "Dislike"],
  ]) {
    const p = outside(i);
    run(p, rain);
    assert.equal(p.tasks[i].weather.reaction.mood, mood);
    if (i === 1) {
      assert.equal(p.tasks[i].action, "Retreat");
      assert.ok(!exposed(p.tasks[i].goal));
    }
    run(p, rain, 10);
    assert.equal(p.dogs[i].values["Weather rain"].count, 1);
    const save = JSON.parse(JSON.stringify(p.save()));
    assert.ok(validPack(save));
    p.reset(save);
    assert.deepEqual(p.dogs[i].values, save.dogs[i].values);
  }
});
test("Snow walking on a clear roof and snowfall on bare ground are separate experiences", () => {
  const p = outside(2),
    snow = newSnow();
  seedExterior(snow);
  run(p, undefined, 3, snow);
  assert.equal(p.dogs[2].values["Weather snow underfoot"].count, 1);
  const cat = outside(4);
  run(cat, flakes);
  assert.equal(cat.tasks[4].weather.reaction.kind, "falling snow");
  assert.equal(cat.tasks[4].weather.reaction.mood, "Inspect");
  cat.sound("Call");
  run(cat, flakes);
  assert.equal(cat.tasks[4].target, "Call");
});
test("A sheltered flock ignores a storm but reacts to a pen drift", (t) => {
  globalThis.document = { getElementById: () => ({ closest: () => null }) };
  t.after(() => {
    delete globalThis.document;
    structure.install({});
  });
  structure.install({
    ...Object.fromEntries(
      [2, 3].flatMap((x) =>
        [2, 3, 4].map((z) => ["2," + x + "," + z, "floor"]),
      ),
    ),
    "0,-4,1": "pen",
    "0,-4,2": "pen",
  });
  const c = coop(new Group(), structure),
    snow = newSnow();
  for (let i = 0; i < 90; i++) c.step(1 / 30, false, snow, rain);
  assert.ok(!c.save().journal.recent.some((e) => e.other === "rain"));
  snow[drifts.index].depth = 0.1;
  for (let i = 0; i < 420; i++) c.step(1 / 30, false, snow, rain);
  assert.ok(c.save().journal.recent.some((e) => e.other === "snow underfoot"));
});
test("Boarders take priority over weather and a downpour changes Scout's response", () => {
  const p = outside(2);
  const enemy = { deck: 3, x: 0, z: 1, aboard: true };
  const downpour = { type: "Rain", mm: 100 };
  for (let n = 0; n < 18; n++)
    p.step(
      1 / 60,
      [player],
      1,
      { voices: [enemy], bite() {} },
      undefined,
      downpour,
    );
  assert.ok(p.tasks[2].defending);
  assert.equal(p.tasks[2].weather.reaction, undefined);
  const other = outside(2);
  run(other, downpour);
  assert.equal(other.tasks[2].weather.reaction.mood, "Inspect");
});
