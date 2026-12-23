import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Pack } from "../src/dogs.ts";
import { petBird, newFlock } from "../src/chickens.ts";
import { inReach, pickedAnimal } from "../src/petting.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";

const structure = new Structure(homeship());

test("A targeted pet reaches the selected companion and respects range and shelter", () => {
  const p = new Pack(new CabDoors(structure)),
    at = { deck: 1, x: 0, z: 0 },
    player = { ...at, name: "p1" };
  Object.assign(p.dogs[0], at);
  Object.assign(p.dogs[3], at, { x: 1 });
  assert.equal(p.pet(player, 3), "Miso");
  assert.equal(p.stats[0].pets, 0);
  assert.equal(p.pet(player, 3), undefined);
  assert.equal(p.pet({ ...player, x: 2 }, 0), undefined);
  assert.equal(p.pet({ ...player, deck: 0 }, 0), undefined);
  p.tasks[0].shelter = [...p.refuges.values()][0];
  assert.equal(p.pet(player, 0), undefined);
});
test("Reach allows a low pen fence but blocks partitions", (t) => {
  t.after(() => structure.install({}));
  const doors = new Pack(new CabDoors(structure)).doors;
  const a = { deck: 2, x: 1, z: 3 },
    b = { ...a, x: 2 };
  assert.ok(inReach(a, b, doors, true));
  assert.ok(!inReach(a, b, doors));
  structure.install({ "2,2,3": "wall" });
  assert.ok(!inReach(a, b, doors, true));
  const f = newFlock();
  assert.equal(petBird(f, 0, "p1"), "Poppy");
  assert.equal(f.journal.counts["Poppy / Pet / p1"], 1);
  assert.ok(f.birds[0].social > f.birds[0].innate.social);
});
test("Tapping selects the front visible animal under the pointer", () => {
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1));
  const targets = [
    [-1, 1],
    [0, 4],
    [0, 2],
  ].map(([x, z]) => {
    const body = new T.Mesh(new T.BoxGeometry(0.5, 0.5, 0.5));
    body.position.set(x, 0, -z);
    body.updateMatrixWorld();
    return { body };
  });
  assert.equal(pickedAnimal(targets, ray), targets[2]);
  targets[2].body.visible = false;
  assert.equal(pickedAnimal(targets, ray), targets[1]);
});
