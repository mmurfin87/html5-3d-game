import { test } from "node:test";
import assert from "node:assert/strict";
import { climb, move, open, links, tile } from "../src/ship.ts";
test("each ladder uses a single aligned cell and works in both directions", () => {
  for (const { x, z, from, to } of links) {
    const p = { x: x + 0.25, z, deck: from };
    assert.ok(climb(p));
    assert.deepEqual(p, { x, z, deck: to });
    assert.ok(climb(p));
    assert.equal(p.deck, from);
  }
  assert.equal(tile(1, 0, -5), "shaft");
  assert.equal(climb({ deck: 1, x: 0, z: -5 }), false);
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
    if (climb(p)) todo.push(p);
  }
  for (let d = 0; d < 3; d++)
    for (let x = -5; x <= 5; x++)
      for (let z = -7; z <= 7; z++)
        if (open(d, x, z))
          assert.ok(seen.has([d, x, z].join()), [d, x, z].join());
});
test("doorways allow passage while walls, railing and the shaft block movement", () => {
  for (const [x, z, max] of [
    [0, 0, 5.3],
    [0, 1, 2.3],
    [-1, -5, -0.7],
  ]) {
    const p = { deck: 1, x, z };
    for (let i = 0; i < 150; i++) move(p, 0.05, 0);
    assert.ok(Math.abs(p.x - max) < 0.051);
  }
});
