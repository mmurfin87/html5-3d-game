import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Director, frame, shelve, vantage } from "../src/highlights.ts";
import { Pack } from "../src/dogs.ts";
import { elevation } from "../src/model.ts";
import { horde } from "../src/horde.ts";
import { tile } from "../src/ship.ts";

const at = () => ({ x: 0, z: 0, deck: 0 });
const m = (key, rank, title = key) => ({ key, rank, title, at });

test("A clip follows one struggle to its end and never runs on forever", () => {
  const d = new Director();
  assert.equal(d.offer(m("Theo", 2, "grabbed"), 0), "start");
  assert.equal(d.offer(m("Theo", 3, "down"), 8), undefined);
  assert.ok(!d.over(9.5) && !d.over(12.9) && d.over(13));
  assert.equal(d.headline, "down");
  d.offer(m("Theo", 2, "again"), 12.5);
  assert.ok(d.over(14));
  assert.equal(d.headline, "down", "named after its biggest moment");
});

test("Bigger moments cut in, but not lesser ones or before a shot can breathe", () => {
  const d = new Director();
  d.offer(m("ship", 1), 0);
  assert.equal(d.offer(m("Mara", 2), 1), undefined);
  assert.equal(d.offer(m("Mara", 2), 3), "cut");
  assert.equal(d.offer(m("Dez", 2), 7), undefined);
  assert.equal(d.shot.key, "Mara");
  assert.equal(d.offer(m("Biscuit", 3), 7), "cut");
});

test("Clips are spaced out unless something dreadful happens", () => {
  const d = new Director();
  d.offer(m("Mara", 2), 0);
  d.wrap(9);
  assert.equal(d.offer(m("Dez", 2), 12), undefined);
  assert.equal(d.offer(m("Scout", 3), 12), "start");
  d.wrap(20);
  assert.equal(d.offer(m("Dez", 2), 27), "start");
  assert.equal(d.headline, "Dez");
});

test("A full shelf drops its least important clip, oldest first", () => {
  const clips = [];
  for (const [id, rank] of [[1, 3], [2, 1], [3, 1]]) shelve(clips, { id, rank }, 3);
  assert.equal(shelve(clips, { id: 4, rank: 2 }, 3).id, 2);
  assert.deepEqual(clips.map((c) => c.id), [1, 3, 4]);
});

test("The camera finds an open spot almost anywhere aboard and keeps its subject in frame", () => {
  const { map } = new Pack(), lens = new T.PerspectiveCamera(60, 16 / 9);
  const spots = map.spots.filter((p) => p.deck >= 0 && p.deck <= 2);
  let found = 0;
  for (const p of spots) {
    const side = vantage(p);
    if (side) {
      found++;
      assert.ok(!["wall", "void"].includes(tile(p.deck, Math.round(p.x + side.x), Math.round(p.z + side.z))));
    }
    frame(lens, p, side);
    lens.updateMatrixWorld();
    for (const y of [0.1, 1]) {
      const v = new T.Vector3(p.x, elevation(p.deck) + y, p.z).project(lens);
      assert.ok(Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && Math.abs(v.z) < 1, JSON.stringify(p));
    }
  }
  assert.ok(found > spots.length * 0.8, found + " of " + spots.length);
});

test("Skitters hidden by the cutaway are still there for the clip camera", () => {
  const scene = new T.Scene(), h = horde(scene, []), boxes = scene.children.find((o) => o.isInstancedMesh && o.count === 0) ?? scene.children.find((o) => o.isInstancedMesh);
  h.spawnGroup({ x: 0, z: 0, count: 1, heading: 0, skitter: true });
  Object.assign(h.voices[0], { x: 0, z: 0, deck: 2, aboard: true, waypoint: { deck: 2, x: 0, z: 0 }, surface: Math.PI, tuck: 1 });
  h.step(1 / 60, 0, false, undefined, undefined, undefined, undefined, 0, undefined, undefined, undefined, undefined, 0);
  const before = boxes.count;
  h.reveal(true);
  assert.ok(boxes.count > before + 20);
  h.reveal(false);
  assert.equal(boxes.count, before);
});
