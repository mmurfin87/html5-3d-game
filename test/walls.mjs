import { test } from "node:test";
import assert from "node:assert/strict";
import { editable, validateLayout, validPosition } from "../src/layout.ts";
import { move, setLayout } from "../src/ship.ts";
import { deck } from "../src/model.ts";

test("both Habitat aisles accept floor furniture and remain inside the hull", () => {
  for (const side of [-1, 1]) {
    for (let z = -7; z <= 7; z++) assert.ok(editable(1, side * 4, z));
    validateLayout({ ["1," + side * 4 + ",0"]: "bed" });
    assert.ok(!validPosition({ deck: 1, x: side * 4.31, z: 0 }, {}));
  }
});

test("corner faces are independent and overhead storage clears the player", () => {
  const plan = { "wall,1,4,7,x": "desk,window,shelf", "wall,1,4,7,z": "window,window,bookcase" };
  validateLayout(plan);
  setLayout(plan);
  try {
    const p = { deck: 1, x: 4, z: 7 };
    move(p, 0.1, 0);
    assert.equal(p.x, 4);
    move(p, 0, 0.25);
    assert.equal(p.z, 7.25);
    const panes = deck(1).children.find(g => g.children[0]?.material.transparent);
    assert.equal(panes.children[0].count, 9);
  } finally {
    setLayout({});
  }
});

test("wall slots enforce height, face and player clearance", () => {
  const key = "wall,1,4,0,x";
  for (const value of ["solid,desk,solid", "window", "solid,door,shelf"])
    assert.throws(() => validateLayout({ [key]: value }), /Invalid Habitat wall/);
  assert.throws(() => validateLayout({ "wall,1,4,0,z": "solid,window,shelf" }));
  const plan = { [key]: "solid,shelf,shelf" };
  validateLayout({ ...plan, "1,4,0": "bed" });
  assert.throws(() => validateLayout({ ...plan, "1,4,0": "counter" }), /wall furniture/);
  assert.throws(() => validateLayout(plan, { deck: 1, x: 4.2, z: 0 }), /player/);
});
