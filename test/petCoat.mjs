import test from "node:test";
import assert from "node:assert/strict";
import { Pack, validPack } from "../src/dogs.ts";
import { pawTrail } from "../src/coatView.ts";
import { dryCoat, pawStep, stride } from "../src/petCoat.ts";
import { Group } from "three";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";

const structure = new Structure(homeship());

const player = { deck: 0, x: 0, z: 0, name: "p1" };
for (const [i, type] of [
  [0, "Rain"],
  [3, "Snow"],
]) {
  test(
    type + " coats survive saves and shake once indoors with damp feet",
    () => {
      const p = new Pack(new CabDoors(structure));
      const place = (anchor) =>
        Object.assign(p.dogs[i], p.map.cells.get(anchor), {
          anchor,
          transit: "",
        });
      const run = (seconds) => {
        for (let k = 0; k < seconds * 60; k++)
          p.step(1 / 60, [player], 1, undefined, undefined, { type, mm: 10 });
      };
      place("3:0,0");
      run(1);
      const save = p.save();
      assert.ok(save.dogs[i].coat[type === "Rain" ? "water" : "snow"] > 0.08);
      assert.ok(validPack(save));
      p.reset(save);
      place("1:0,0");
      p.tasks[i].waypoint = null;
      const shakes = [],
        prints = [];
      p.onShake = (id, f) => {
        if (id === i) shakes.push(f);
      };
      p.onPrint = (...args) => prints.push(args);
      run(1);
      assert.deepEqual(shakes, [type === "Snow"]);
      assert.equal(p.dogs[i].coat.snow, 0);
      assert.ok(p.dogs[i].coat.paws > 0);
      run(5);
      assert.equal(shakes.length, 1);
      assert.ok(
        prints.some(([pos, , , cat]) => pos.deck === 1 && cat === (i === 3)),
      );
    },
  );
}
test("legacy saves start dry and corrupt wetness is rejected", () => {
  const p = new Pack(new CabDoors(structure)),
    s = p.save();
  delete s.dogs[0].coat;
  assert.ok(validPack(s));
  p.reset(s);
  assert.deepEqual(p.dogs[0].coat, dryCoat());
  s.dogs[0].coat = { ...dryCoat(), water: 2 };
  assert.ok(!validPack(s));
});
test("footprints alternate, respect deck visibility and evaporate", () => {
  const gait = stride();
  assert.ok(pawStep(gait, 0, 0.35, 1).x * pawStep(gait, 0, 0.35, 1).x < 0);
  const root = new Group(),
    trail = pawTrail(root),
    level = new Group(),
    mesh = root.children[0];
  trail.add(player, 0, 1, false, 0);
  trail.show(0, [level]);
  assert.equal(mesh.count, 1);
  level.visible = false;
  trail.show(2, [level]);
  assert.equal(mesh.count, 0);
  level.visible = true;
  trail.show(9, [level]);
  assert.ok(Math.abs(mesh.geometry.attributes.wet.getX(0) - 0.4) < 0.001);
  trail.show(18, [level]);
  assert.equal(mesh.count, 0);
});
