import test from "node:test";
import assert from "node:assert/strict";
import { bareChassis, camperVan, homeship, open, semiLayout, Structure, tile } from "../src/ship.ts";

const layouts = { homeship: homeship(), van: camperVan(), semi: semiLayout(), chassis: bareChassis(),
  edited: { ...homeship(), "stair,0,1,4,-5,S": "remove", "stair,0,1,2,0": "add", "1,0,0": "wall" } };
for (const [name, draft] of Object.entries(layouts)) test("an installed layout remembers the right tiles: " + name, () => {
  const { plan } = new Structure(draft);
  // Twice, to ask for what it has remembered. Drafts are never remembered.
  for (let again = 0; again < 2; again++)
    for (const d of [-2, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3, 4]) for (let x = -18; x <= 18; x++) for (let z = -34; z <= 34; z++) {
      assert.equal(tile(d, x, z, plan), tile(d, x, z, draft), [d, x, z].join());
      assert.equal(open(d, x, z, plan), open(d, x, z, draft), [d, x, z].join());
    }
});

test("a new layout does not reuse the tiles of the old one", () => {
  const structure = new Structure(homeship());
  assert.equal(tile(1, 0, 0, structure.plan), "floor");
  structure.install({ ...homeship(), "1,0,0": "wall" });
  assert.equal(tile(1, 0, 0, structure.plan), "wall");
});
