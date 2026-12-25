import test from "node:test";
import assert from "node:assert/strict";
import { unround, validPosition } from "../src/layout.ts";
import { camperVan, homeship, move, Structure } from "../src/ship.ts";

const rounded = (n) => Math.round(n * 1e4) / 1e4;
for (const [name, layout] of [["homeship", homeship()], ["van", camperVan()]]) test("wherever a player can walk, a rounded position is still good: " + name, () => {
  const { plan } = new Structure(layout);
  let over = 0;
  for (let deck = -1; deck <= 3; deck++) for (let x = -8; x <= 8; x++) for (let z = -12; z <= 9; z++) {
    if (!validPosition({ deck, x, z }, plan)) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) for (const stride of [.05, .0333333, .000017]) {
      const p = { deck, x, z };
      for (let i = 0; i < 60; i++) move(p, dx * stride, dz * stride, plan);
      // As close as they can get.
      for (let s = .02; s > 1e-7; s /= 2) move(p, dx * s, dz * s, plan);
      const q = { deck, x: rounded(p.x), z: rounded(p.z) };
      if (!validPosition(q, plan)) over++;
      unround(q, plan);
      assert.ok(validPosition(q, plan), JSON.stringify([p, q]));
      assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 3e-4);
    }
  }
  assert.ok(over > 0, "some of them needed it");
});

test("somewhere really out of bounds stays there", () => {
  const { plan } = new Structure(homeship()), p = { deck: 3, x: .31, z: 0 };
  unround(p, plan);
  assert.deepEqual(p, { deck: 3, x: .31, z: 0 });
});
