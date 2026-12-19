import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Walker,
  passage,
  move,
  open,
  links,
  tile,
  upperZ,
  stationAt,
} from "../src/ship.ts";
test("each flight spans one tread cell per rise and two landings", () => {
  for (const l of links) {
    const { x, z, from, to } = l,
      end = upperZ(l);
    assert.equal(z - end - 1, to - from);
    assert.equal(tile(from, x, z), "landing");
    assert.equal(tile(to, x, end), "landing");
    for (let d = from; d <= to; d++)
      for (let i = end + 1; i < z; i++) assert.equal(tile(d, x, i), "stairs");
    const w = new Walker({ x, z, deck: from });
    const steps = Math.ceil(((to - from) * 60) / 1.45);
    for (let i = 0; i < steps; i++) w.step(0, -1, 1 / 60);
    assert.deepEqual(w.p, { x, z: end, deck: to });
    for (let i = 0; i < steps; i++) w.step(0, 1, 1 / 60);
    assert.deepEqual(w.p, { x, z, deck: from });
  }
});
test("cab connects to both the inside aisle and the port gangway", () => {
  const interior = new Walker({ x: 0, z: 0, deck: 0 });
  for (let n = 0; n < 175; n++) interior.step(0, -1, 1 / 60);
  for (let n = 0; n < 21; n++) interior.step(-1, 0, 1 / 60);
  assert.equal(stationAt(interior.p), "solar");
  const side = new Walker({ x: -5, z: 0, deck: 0 });
  for (let n = 0; n < 175; n++) side.step(-1, 0, 1 / 60);
  for (let n = 0; n < 42; n++) side.step(0, -1, 1 / 60);
  assert.equal(stationAt(side.p), "autopilot");
});
test("stop and reverse halfway through express shaft", () => {
  const w = new Walker({ deck: 0, x: 1, z: -3 });
  for (let i = 0; i < 46; i++) w.step(0, -1, 1 / 60);
  const height = w.height;
  assert.ok(height > 1 && height < 2);
  w.step(0, 0, 1 / 60);
  assert.equal(w.height, height);
  for (let i = 0; i < 48; i++) w.step(0, 1, 1 / 60);
  assert.equal(w.height, 0);
  assert.equal(w.route, undefined);
});
for (const sign of [-1, 1])
  test("camera controls and wheel gangway on side " + sign, () => {
    const w = new Walker({ deck: 0, x: 0, z: 0 });
    const hold = (x, z, n) => {
      for (let i = 0; i < n; i++) w.step(x, z, 1 / 60);
    };
    hold(sign, 0, 120);
    assert.equal(w.side, sign);
    assert.equal(w.p.z, 0);
    hold(0, 0, 1);
    hold(sign, 0, 62);
    assert.ok(Math.abs(w.p.z + 3) < 0.1);
    hold(0, 1, 55);
    assert.deepEqual(w.p, { deck: -1, x: sign * 7, z: -3 });
    hold(-sign, 0, 124);
    assert.ok(Math.abs(w.p.z - 3) < 0.1);
    hold(0, -1, 45);
    assert.equal(w.p.deck, 0);
    hold(sign, 0, 62);
    hold(0, -1, 45);
    assert.equal(w.side, 0);
    assert.ok(Math.abs(w.p.x) < 3);
  });
test("all floor cells and walkways reachable from spawn", () => {
  const seen = new Set(),
    todo = [{ x: 0, z: 0, deck: 1 }];
  while (todo.length) {
    const p = todo.pop(),
      { deck, x, z } = p,
      key = [deck, x, z].join();
    if (seen.has(key) || !open(deck, x, z)) continue;
    seen.add(key);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      todo.push({ deck, x: x + dx, z: z + dz });
    const link = passage(p);
    if (link) todo.push(link.end);
  }
  for (let d = -2; d <= 3; d++)
    for (let x = -7; x <= 7; x++)
      for (let z = -18; z <= 7; z++)
        if (open(d, x, z))
          assert.ok(seen.has([d, x, z].join()), [d, x, z].join());
});
test("Habitat walls and the shaft block movement", () => {
  for (const [x, z, max] of [
    [0, 0, 3.3],
    [0, 1, 2.3],
    [-1, -5, 0.3],
  ]) {
    const p = { deck: 1, x, z };
    for (let i = 0; i < 150; i++) move(p, 0.05, 0);
    assert.ok(Math.abs(p.x - max) < 0.051);
  }
});

test("walk from Habitat spawn to the cab via the Engineering landing", () => {
  const w = new Walker({ x: 0, z: 0, deck: 1 });
  const walk = (x, z, n) => {
    for (let i = 0; i < n; i++) w.step(x, z, 1 / 60);
  };
  walk(-1, 0, 41);
  walk(0, 1, 42);
  assert.deepEqual(w.p, { x: -2, z: 2, deck: 0 });
  walk(1, 0, 41);
  walk(0, -1, 220);
  walk(-1, 0, 21);
  assert.equal(stationAt(w.p), "solar");
  walk(-1, 0, 41);
  assert.equal(stationAt(w.p), "autopilot");
  walk(1, 0, 62);
  assert.equal(stationAt(w.p), undefined);
});
test("cab, patio, road and back with a reversible ladder", () => {
  const w = new Walker({ deck: 0, x: 0, z: -8 });
  const hold = (x, z, n, parked = true) => {
    for (let i = 0; i < n; i++) w.step(x, z, 1 / 60, parked);
  };
  hold(1, 0, 41);
  hold(0, -1, 64);
  assert.equal(passage(w.p).end.deck, -2);
  hold(0, 1, 100, false);
  assert.equal(w.offboard, false);
  hold(0, 1, 40);
  assert.ok(w.onLadder);
  hold(0, -1, 40);
  assert.equal(w.offboard, false);
  hold(0, 1, 83);
  assert.equal(w.p.deck, -2);
  hold(0, 1, 60);
  assert.ok(w.p.z < -12);
  hold(0, -1, 150);
  assert.equal(w.offboard, false);
  hold(1, 0, 21);
  hold(0, 1, 62);
  hold(-1, 0, 83);
  assert.equal(stationAt(w.p), "solar");
});

import { ladderTop, ladderFoot } from "../src/ship.ts";
test("front flight follows the tread centerline and stays level over both landing halves", () => {
  assert.equal(ladderTop.x - ladderFoot.x, 3);
  for (const start of [ladderTop, ladderFoot]) {
    const w = new Walker({ ...start });
    const dir = start.deck === 0 ? 1 : -1;
    for (let i = 0; i < 83; i++) {
      w.step(0, dir, 1 / 60);
      assert.equal(w.p.z, ladderTop.z);
      const expected = Math.max(-2, Math.min(0, w.p.x - (ladderTop.x - 0.5)));
      assert.ok(Math.abs(w.height - expected) < 1e-8);
    }
    assert.deepEqual(w.p, dir === 1 ? ladderFoot : ladderTop);
  }
});

test("only the ridge and the two lower gangway levels remain", () => {
  for (let z = -7; z <= 7; z++) {
    for (const side of [-1, 1]) {
      assert.equal(tile(-1, side * 7, z), "walk");
      assert.equal(tile(0, side * 5, z), "walk");
      for (const d of [1, 2]) {
        assert.equal(tile(d, side * 5, z), "void");
        assert.equal(tile(d, side * 4, z), "wall");
      }
    }
    for (let x = -5; x <= 5; x++) assert.equal(open(3, x, z), x === 0 && z <= 5);
  }
});

test("rear stairs separate walking off the landing from climbing", () => {
  const w = new Walker({ deck: 2, x: 1, z: 5 });
  for (let i = 0; i < 41; i++) w.step(0, 1, 1 / 60);
  for (let i = 0; i < 21; i++) w.step(-1, 0, 1 / 60);
  assert.equal(w.route, undefined);
  assert.equal(passage(w.p).end.z, 5);
  for (let i = 0; i < 350; i++) w.step(0, -1, 1 / 60);
  assert.equal(w.p.deck, 3);
  assert.ok(w.p.z <= -7);
  for (let i = 0; i < 370; i++) w.step(0, 1, 1 / 60);
  assert.equal(w.p.deck, 2);
  for (let i = 0; i < 21; i++) w.step(-1, 0, 1 / 60);
  assert.equal(Math.round(w.p.x), -1);
  assert.equal(w.route, undefined);
});
