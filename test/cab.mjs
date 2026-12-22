import { test } from "node:test";
import assert from "node:assert/strict";
import {
  transfer,
  bounds,
  blocked,
  cabItems,
  select,
  targets,
} from "../src/furniture.ts";
import { Walker, tile, Structure, homeship } from "../src/ship.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";

const structure = new Structure(homeship());

const at = (x, z) => ({ x, z, deck: 0 });
function walk(w, x, z, n, run = false) {
  for (let i = 0; i < n; i++) {
    stepAlone(w, x, z, 1 / 60, true, run);
    assert.ok(!blocked(w.p, 0.2));
  }
}
test("rotated multi-box fixture retains its empty space", () => {
  const boxes = bounds({
    cell: { x: 2, z: 3 },
    offset: { x: 0.25, z: 0 },
    turns: 1,
    boxes: [-1, 1].map((x) => ({ x, z: 0, width: 0.25, depth: 0.5 })),
  });
  assert.deepEqual(boxes, [
    { x: 2.25, z: 4, width: 0.5, depth: 0.25 },
    { x: 2.25, z: 2, width: 0.5, depth: 0.25 },
  ]);
});
test("0.65 aisle admits continuous travel in both furnished rows, walking and running", () => {
  const { nav, seat } = cabItems;
  assert.ok(
    Math.abs(seat.z - seat.depth / 2 - nav.z - nav.depth / 2 - 0.65) < 1e-8,
  );
  for (const z of [-8.65, -8.56, -8.45, -8.4])
    for (const run of [false, true]) {
      const w = new Walker(at(-3, z), new Vehicle(structure));
      for (let x = -3; x <= 0; x++)
        for (const row of [-8, -9]) assert.equal(tile(0, x, row, structure.plan), "cab");
      walk(w, 1, 0, run ? 37 : 62, run);
      assert.ok(Math.abs(w.p.x) < 0.06);
      walk(w, -1, 0, run ? 37 : 62, run);
      assert.ok(Math.abs(w.p.x + 3) < 0.01);
    }
  for (const z of [-8.66, -8.39]) assert.ok(blocked(at(-2, z), 0.2));
});
test("flush approach to dashboard clears navigation lip and reaches communications", () => {
  const w = new Walker(at(-3, -8), new Vehicle(structure));
  walk(w, 0, -1, 25);
  walk(w, 1, 0, 66);
  assert.equal(select(w.p), "map");
});
test("walk from Cockpit to port, back across the cab to patio and into Cockpit", () => {
  const w = new Walker(at(0, -6), new Vehicle(structure));
  walk(w, 0, -1, 60);
  walk(w, -1, 0, 62);
  walk(w, 0, 1, 13);
  walk(w, -1, 0, 42);
  assert.ok(w.p.x < -4.5);
  walk(w, 0, -1, 42);
  walk(w, 0, 0, 1);
  assert.ok(Math.abs(w.p.x + 3) < 0.2);
  walk(w, 0, -1, 12);
  walk(w, 1, 0, 62);
  walk(w, 0, 1, 12);
  walk(w, 1, 0, 24);
  assert.ok(w.p.x > 0.7);
  walk(w, -1, 0, 24);
  walk(w, 0, 1, 40);
  assert.ok(w.p.z > -7);
});
test("each working edge accepts off-center approaches and direct selection", () => {
  for (const [id, x] of Object.entries({
    dash: -2.8,
    nav: -2.23,
    solar: -0.8,
    map: 0.07,
    seat: -2.14,
  })) {
    const p = at(x, -8.53),
      face = { x: 0, z: id === "seat" ? 1 : -1 };
    assert.equal(select(p, face), id);
    assert.equal(select(p, undefined, id), id);
    assert.ok(targets[id].prompt);
  }
  assert.equal(select(at(-2, -8.55), { x: 0, z: 1 }), "seat");
  assert.equal(select(at(-2, -8.55)), "nav");
  for(const id of ["radio","weather"]){
    assert.equal(select(at(-2,-8.55),undefined,id),id);
    assert.equal(select(at(0,-8.55),undefined,id),undefined);
  }
  for(const x of [-.28,.26]) assert.equal(select(at(x,-8.55)),"map");
  assert.equal(select(at(-0.25, -8.65), undefined, "solar"), undefined);
  assert.equal(select(at(0.8, -8.75), undefined, "weather"), undefined);
  assert.equal(select({ ...at(-2, -8.5), deck: 1 }), undefined);
});
test("take and place retain an item's identity and respect occupied slots", () => {
  const items = [
    { id: "log", location: { parent: "map", slot: "left" } },
    { id: "pen", location: { parent: "map", slot: "right" } },
  ];
  assert.equal(transfer(items, "log", "carried"), "take");
  assert.equal(
    transfer(items, "log", { parent: "map", slot: "right" }),
    undefined,
  );
  assert.equal(items[0].location, "carried");
  assert.equal(
    transfer(items, "log", { parent: "dash", slot: "tray" }),
    "place",
  );
  assert.equal(items[0].location.parent, "dash");
});

test("cab doors admit running from both sides, hold for a pause and close when clear", () => {
  for (const [name, x, z, dx, dz] of [
    ["Port", -3.5, -8, 1, 0],
    ["Patio", 0.5, -8, 1, 0],
    ["Cockpit", 0, -7.5, 0, 1],
  ])
    for (const sign of [-1, 1]) {
      const w = new Walker(at(x - dx * sign * 0.82, z - dz * sign * 0.82), new Vehicle(structure));
      const door = w.doors.leaves.find((d) => d.name === name);
      assert.equal(door.open, 0);
      assert.ok(w.doors.blocks(x, z, 0.2));
      walk(w, dx * sign, dz * sign, 10, true);
      assert.ok(Math.hypot(w.p.x - x, w.p.z - z) < 0.02, name);
      walk(w, 0, 0, 80);
      assert.equal(door.open, 1);
      assert.ok(!w.doors.blocks(x, z, 0.2));
      walk(w, dx * sign, dz * sign, 7, true);
      assert.ok(((w.p.x - x) * dx + (w.p.z - z) * dz) * sign > 0.45);
      walk(w, 0, 0, 50);
      assert.equal(door.open, 0);
    }
});
