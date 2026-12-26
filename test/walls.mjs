import { test } from "node:test";
import assert from "node:assert/strict";
import { editable, validateLayout, validPosition } from "../src/layout.ts";
import { move, Structure, homeship } from "../src/ship.ts";
import { Matrix4 } from "three";
import { deck, rise } from "../src/model.ts";

const structure = new Structure(homeship());

test("both Habitat aisles accept floor furniture and remain inside the hull", () => {
  for (const side of [-1, 1]) {
    for (let z = -7; z <= 7; z++) assert.equal(editable(1, side * 4, z), z !== -7);
    validateLayout({ ["1," + side * 4 + ",-1"]: "bedN", ["1," + side * 4 + ",0"]: "foot" });
    assert.ok(!validPosition({ deck: 1, x: side * 4.31, z: 0 }, {}));
  }
});

test("corner faces are independent and overhead storage clears the player", () => {
  const plan = { "1,4,7": "floor", "1,4,6": "floor", "wall,1,4,7,x": "desk,window,shelf", "wall,1,4,7,z": "window,window,bookcase" };
  validateLayout(plan);
  structure.install(plan);
  try {
    const p = { deck: 1, x: 4, z: 7 };
    move(p, 0.1, 0, structure.plan);
    assert.equal(p.x, 4);
    move(p, 0, 0.25, structure.plan);
    assert.equal(p.z, 7.25);
    const panes = deck(1, structure.plan).children.find(g => g.children[0]?.material.transparent);
    // Nine glazed thirds form six openings. No frost seam between joined thirds.
    const glass = panes.children[0], matrix = new Matrix4();
    const heights = Array.from({length: glass.count}, (_,i) => {
      glass.getMatrixAt(i,matrix);
      return Math.round(matrix.elements[5] * 3 / (rise-.22));
    });
    assert.deepEqual(heights.sort(), [1,1,1,2,2,2]);
  } finally {
    structure.install({});
  }
});

test("wall slots enforce height, face and player clearance", () => {
  const key = "wall,1,4,1,x";
  for (const value of ["solid,desk,solid", "window", "solid,door,shelf"])
    assert.throws(() => validateLayout({ [key]: value }), /Invalid Habitat wall/);
  assert.throws(() => validateLayout({ "wall,1,4,1,z": "solid,window,shelf" }));
  const plan = { [key]: "solid,shelf,shelf" };
  validateLayout({ ...plan, "1,4,1": "bedN", "1,4,2": "foot" });
  validateLayout({ ...plan, "1,4,2": "bedS", "1,4,1": "foot" });
  assert.throws(() => validateLayout({ ...plan, "1,4,1": "counter" }), /wall furniture/);
  assert.throws(() => validateLayout(plan, { deck: 1, x: 4.2, z: 1 }), /player/);
});

test("Habitat turret entries cannot be covered by furniture or wall panels", () => {
  for (const x of [-4, 4]) {
    assert.throws(() => validateLayout({ [`1,${x},-7`]: "bedN", [`1,${x},-6`]: "foot" }), /protected cell/);
    assert.throws(() => validateLayout({ [`wall,1,${x},-7,x`]: "solid,solid,solid" }), /Invalid Habitat wall/);
  }
});

test("thin hull panels and mounted furniture leave the edge aisles usable", () => {
  for (const [d, x, z] of [[-1, 2, -8], [0, 4, 1], [2, 4, 1]]) {
    const p = { deck: d, x: x + 0.19, z };
    const plan = { [`wall,${d},${x},${z},x`]: "desk,window,shelf" };
    validateLayout(plan);
    assert.ok(validPosition(p, {}));
    assert.ok(!validPosition(p, plan));
    assert.ok(!validPosition({ ...p, x: x + 0.4 }, {}));
  }
  assert.throws(() => validateLayout({ "wall,0,4,0,x": "solid,solid,solid" }));
  assert.throws(() => validateLayout({ "wall,2,0,7,z": "solid,solid,solid" }));
});

test("a thin partition blocks crossing but allows walking close to either face", () => {
  for (const side of [-1, 1]) {
    const p = { deck: 1, x: 1, z: 2 + side * 0.3 };
    assert.ok(validPosition(p, {}));
    move(p, 0, -side * 0.1, structure.plan);
    assert.equal(p.z, 2 + side * 0.3);
  }
});
