import test from "node:test";
import assert from "node:assert/strict";
import { verticalScale } from "../src/worldScale.ts";
import { Vector3 } from "three";
import { built, buildingModel, model } from "../src/architecture.ts";
import { blocks } from "../src/route.ts";
import { inside, long, stairCells } from "../src/floorPlan.ts";
import { corner, gridOutline } from "../src/outline.ts";
import { inLot, lots, plots } from "../src/roadside.ts";
import { Site } from "../src/site.ts";

const ring = points => [...points, points[0]].map(([x, z]) => new Vector3(x, 0, z));
const sites = [
  ...blocks.flatMap((_, i) => {
    const plan = i % 6 === 0 && built.get(model(i));
    return plan ? [new Site("b" + i, plan.outline, plan.design, verticalScale)] : [];
  }),
  ...[-2, -1, 0, 1, 2].flatMap(n => plots(n).map(p => p.site)),
];

test("a crooked footprint becomes one closed run of whole cells", () => {
  const turn = .4, u = [Math.cos(turn), Math.sin(turn)];
  // An L with a bay that is not square.
  const shape = [[0, 0], [12.2, .1], [12, 7.1], [6.1, 7], [6, 11.9], [0, 12]].map(([a, b]) => [a * u[0] - b * u[1] + 40, a * u[1] + b * u[0] - 9]);
  const outline = gridOutline(ring(shape), 1);
  assert.equal(outline.edges.length, 6);
  assert.ok(Math.abs(outline.area - 114) < 3);
  outline.edges.forEach((e, k) => {
    const next = outline.edges[(k + 1) % outline.edges.length];
    assert.deepEqual([e.i + e.di * e.length, e.j + e.dj * e.length], [next.i, next.j]);
    assert.ok(e.length >= 1 && Number.isInteger(e.length));
  });
  for (const [x, z] of shape) assert.ok(outline.edges.some(e => {
    const p = corner(outline, e.i, e.j);
    return Math.hypot(p.x - x, p.z - z) < .4;
  }), "Every corner stays where it was, to half a cell");
});

test("walls outside are the edge of the rooms inside, on every storey", () => {
  assert.ok(sites.length > 120);
  assert.ok(sites.some(s => s.design.storeys > 1));
  for (const { outline, design } of sites) {
    let floor = 0;
    for (let j = 0; j < outline.rows; j++) for (let i = 0; i < outline.columns; i++) floor += outline.has(i, j);
    assert.equal(floor, outline.area);
    for (const e of outline.edges) for (let k = 0; k < e.length; k++) {
      const x = e.i + e.di * (k + .5), z = e.j + e.dj * (k + .5);
      assert.ok(outline.has(Math.floor(x - e.ni / 2), Math.floor(z - e.nj / 2)));
      assert.ok(!outline.has(Math.floor(x + e.ni / 2), Math.floor(z + e.nj / 2)));
    }
    for (const o of design.openings) assert.ok(o.at >= 0 && o.width > 0 && o.at + o.width <= outline.edges[o.edge].length && o.storey < design.storeys);
  }
});

test("every room can be reached, and no partition crosses a window or door", () => {
  for (const site of sites) for (let storey = 0; storey < site.design.storeys; storey++) {
    const { outline, design } = site, plan = site.plan(storey), steps = plan.steps(plan.start);
    for (let j = 0; j < outline.rows; j++) for (let i = 0; i < outline.columns; i++)
      if (plan.free(i, j)) assert.ok(steps(i, j) < Infinity, site.id + " storey " + storey + " at " + i + "," + j);
    const door = design.openings.find(o => o.door);
    if (!storey) for (const [i, j] of inside(outline, door)) assert.ok(plan.free(i, j), "The doorway is clear");
    if (design.stairs && storey < design.storeys - 1) {
      const [foot] = stairCells({ ...design.stairs, length: 1, i: design.stairs.i - design.stairs.di, j: design.stairs.j - design.stairs.dj });
      assert.ok(plan.free(...foot), "The foot of the stairs is clear");
    }
    for (const o of design.openings) if (o.storey === storey && !o.strip) {
      const e = outline.edges[o.edge];
      for (let k = 1; k < o.width; k++) {
        const x = e.i + e.di * (o.at + k), z = e.j + e.dj * (o.at + k);
        const across = e.di ? plan.wall(x, e.nj > 0 ? z - 1 : z, false) : plan.wall(e.ni > 0 ? x - 1 : x, z, true);
        assert.ok(!across, site.id + " has a partition in the middle of an opening");
      }
    }
  }
});

test("what is two cells long stands whole, and homes have somewhere to sleep", () => {
  const steps = [[0, 1], [-1, 0], [0, -1], [1, 0]];
  let homes = 0, beds = 0;
  for (const site of sites) {
    let slept = false;
    for (let storey = 0; storey < site.design.storeys; storey++) {
      const plan = site.plan(storey), all = [...plan.furniture.values()];
      for (const { piece, i, j, turn } of all) {
        slept ||= piece === "bed";
        if (!long.has(piece)) continue;
        const [x, z] = steps[turn], foot = plan.furniture.get(plan.key(i + x, j + z));
        assert.ok(foot?.piece === "foot" && foot.turn === turn, site.id + " has half a " + piece);
        assert.ok(!plan.divided(i, j, (turn + 2) % 4), piece + " does not go through a partition");
      }
      assert.equal(all.filter((f) => f.piece === "foot").length, all.filter((f) => long.has(f.piece)).length);
    }
    if (!["house", "motel"].includes(site.design.style) || site.outline.area < 60) continue;
    homes++;
    beds += slept;
  }
  assert.ok(homes > 20 && beds > .95 * homes, `${beds} of ${homes} homes have a bed`);
});

test("buildings differ from each other but not from one visit to the next", () => {
  const layout = s => JSON.stringify([s.outline.edges, s.plan(0).partitions(), [...s.plan(0).furniture.values()]]);
  const first = sites.map(layout), again = sites.map(s => layout(new Site(s.id, s.outline, s.design, s.tall)));
  assert.deepEqual(again, first);
  assert.ok(new Set(first).size > .97 * first.length);
  const [a, b] = [plots(3), plots(3)].map(list => list.map(p => layout(p.site)));
  assert.deepEqual(a, b);
});

test("highway buildings stay on their own lots, clear of the road", () => {
  const stretches = Array.from({ length: 21 }, (_, n) => plots(n - 10));
  assert.ok(stretches.flat().length > 60);
  assert.ok(new Set(stretches.map(s => s.length)).size > 3, "Some stretches are emptier");
  for (const [n, list] of stretches.entries()) for (const { site } of list) for (const p of site.corners) {
    const z = p.z - (n - 10) * 160;
    assert.ok(inLot(p.x, z, 0), site.id);
    assert.ok(p.x > 18 || p.x < -42);
    assert.ok(Math.abs(z) < 80);
  }
  assert.ok(!inLot(0, 0, 6));
  assert.ok(lots.length > 8);
});

test("a ridge that meets the wall at a corner leaves no gaps in the geometry", () => {
  const diamond = ring([[0, 0], [6, 3], [12, 0], [12, 8], [6, 5.5], [0, 8]]);
  const mesh = buildingModel({ id: "2", tags: { building: "house" } }, diamond, undefined, { cell: .5, tall: 2 });
  assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
});
