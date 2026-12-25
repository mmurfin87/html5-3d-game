import test from "node:test";
import assert from "node:assert/strict";
import { compile } from "../scripts/blueprint.mjs";
import { buildingModel, buildingSite, buildingWalls } from "../src/architecture.ts";
import { air, deck, door, Drawn, floor, glass, rail, runs, solid, wall, well } from "../src/blueprint.ts";
import { Clock } from "../src/clock.ts";
import { Ground } from "../src/ground.ts";
import { Obstacles } from "../src/obstacles.ts";
import { Journey } from "../src/power.ts";
import { mainWay } from "../src/region.ts";
import { homeship, Structure, Walker } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import * as annex from "./support/annex.mjs";

// Two cells to the metre: the annex is 40 cells by 32, with north at the top.
const blueprint = compile(annex, 0), dt = 1 / 60;
const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
// Somewhere on the map far from any road, where walls are left out to keep the way clear.
const away = [mainWay.points[0][1] + .05, mainWay.points[0][2] + .05];
// Metres in the drawing to cells.
const cell = (x, y) => [Math.floor(2 * x), Math.floor(32 - 2 * y)];

function world() {
  const structure = new Structure(homeship()), obstacles = new Obstacles(), journey = new Journey(structure, new Clock());
  const ground = new Ground(journey, false, obstacles), walker = new Walker({ deck: -2, x: 9, z: 0 }, new Vehicle(structure));
  const site = new Drawn(annex.id, blueprint, ground.map({ x: 30, z: -16 }), 1, 1);
  obstacles.addSite(site);
  walker.ground = ground;
  walker.arrive();
  const at = (i, j) => ground.scene(site.place(i + .5, j + .5));
  // Walk straight at the middle of a cell. Returns whether they got there.
  function go([i, j], ticks = 600) {
    const { p } = walker, { x, z } = at(i, j);
    for (let n = 0; n < ticks; n++) {
      const dx = x - p.x, dz = z - p.z, gap = Math.hypot(dx, dz);
      if (gap < .12) return true;
      walker.step(dx / gap, dz / gap, Math.min(dt, gap / 4));
    }
    return false;
  }
  // Walk to a cell on the storey they are on, around whatever is in the way.
  function walk(goal, storey = walker.footing.storey) {
    const here = site.local(...Object.values(ground.map(walker.p))), start = [Math.floor(here.i), Math.floor(here.j)];
    const key = ([i, j]) => i + "," + j, from = new Map([[key(start), undefined]]), queue = [start];
    for (const c of queue) {
      if (key(c) === key(goal)) break;
      sides.forEach(([x, z], side) => {
        const next = [c[0] + x, c[1] + z], between = site.between(...c, side, storey);
        if (from.has(key(next)) || between && between !== door || site.stepped(...next, storey)) return;
        if (storey ? !site.has(...next, storey) : site.kind(...next, 0) === solid || Math.max(Math.abs(next[0] - 20), Math.abs(next[1] - 16)) > 30) return;
        from.set(key(next), c);
        queue.push(next);
      });
    }
    assert.ok(from.has(key(goal)), "there is a way to " + goal + " on storey " + storey);
    const path = [];
    for (let c = goal; c; c = from.get(key(c))) path.unshift(c);
    for (const c of path) assert.ok(go(c), "stuck on the way to " + c + " on storey " + storey);
  }
  // Up or down one flight of the stairs numbered `n`.
  function climb(n, up) {
    const [i, j, di, dj, length] = blueprint.stairs[n], step = (d) => [i + di * d, j + dj * d];
    walk(step(up ? -1 : length));
    for (let d = 0; d <= length; d++) assert.ok(go(step(up ? d : length - 1 - d)), "step " + d);
  }
  return { ground, obstacles, walker, site, at, go, walk, climb };
}

test("a drawing becomes floors, walls, doors, windows, railings and stairs", () => {
  const { site } = world(), kinds = (x, y) => [0, 1, 2].map(s => site.kind(...cell(x, y), s));
  assert.equal(site.design.storeys, 3);
  assert.deepEqual(kinds(10, 5.2), [floor, floor, deck], "the hall, the landing over it and the roof over that");
  assert.deepEqual(kinds(10, 13), [air, floor, deck], "the upper floor stands out over open ground");
  assert.deepEqual(kinds(16, 7), [floor, well, deck], "the hall is open to the floor above");
  assert.deepEqual(kinds(10, 3), [solid, solid, deck], "the lift shaft");
  assert.deepEqual(kinds(2, 14), [solid, floor, deck], "a column under the upper floor");
  assert.deepEqual(kinds(4, 8), [floor, floor, floor]);
  assert.deepEqual(site.flights.map(f => [f.low, f.high]), [[0, 2], [0, 1]]);
  const found = (storey) => new Set(runs(blueprint.levels[storey].edges).map(r => r.kind));
  assert.deepEqual([...found(0)].sort(), [wall, glass, door]);
  assert.deepEqual([...found(1)].sort(), [wall, glass, door, rail], "a railing round the open hall");
  assert.deepEqual([...found(2)].sort(), [wall, glass, door, rail], "and round the roof");
  assert.equal(site.doors.length, 2, "two ways in from outside");
  // Compiling again gives the same building.
  assert.deepEqual(compile(annex, 0), blueprint);
});

test("walk every storey of a drawn building by either stairs, and fall nowhere", () => {
  const { ground, walker, site, at, go, walk, climb } = world(), level = () => (walker.footing.height - ground.floor(site)) / site.rise;
  Object.assign(walker.p, at(...cell(10, -2)));
  walker.arrive();
  assert.equal(walker.site, undefined);
  walk(cell(10, .7));
  assert.equal(walker.site, site, "in by the south door");
  // The lift shaft is in the way, and nobody walks through a wall or a window.
  assert.equal(go(cell(10, 3)), false);
  walk(cell(4, 8));
  assert.equal(go(cell(4, 12)), false, "the north wall");
  assert.equal(walker.site, site);
  climb(0, true);
  assert.equal(walker.footing.storey, 1);
  assert.ok(Math.abs(level() - 1) < 1e-6);
  // Out over the open ground, where the ground floor does not reach.
  walk(cell(12, 14));
  assert.deepEqual([walker.site, walker.footing.storey, level()], [site, 1, 1]);
  assert.equal(go(cell(12, 17)), false, "nobody walks off the end of it");
  assert.equal(walker.footing.storey, 1);
  walk(cell(3, 13));
  // Up to the railing round the open hall, and no further.
  walk(cell(13.7, 7));
  assert.equal(go(cell(16, 7)), false);
  assert.deepEqual([walker.site, walker.footing.storey], [site, 1]);
  climb(0, true);
  assert.equal(walker.footing.storey, 2);
  // Out of the loft onto the roof, to its far corner, and not off it.
  walk(cell(19.5, 15.5));
  assert.deepEqual([walker.site, walker.footing.storey, level()], [site, 2, 2]);
  assert.equal(go(cell(22, 15.5)), false);
  assert.equal(go(cell(19.5, 18)), false);
  assert.equal(walker.footing.storey, 2);
  // The other stairs stop a storey short, so the roof is whole over them.
  walk(cell(16, 3));
  climb(0, false);
  assert.equal(walker.footing.storey, 1);
  climb(1, false);
  assert.equal(walker.footing.storey, 0);
  assert.ok(Math.abs(level()) < 1e-6);
  climb(1, true);
  climb(1, false);
  // Out by the west door, and round under the upper floor, between its columns.
  walk(cell(-1.5, 6.5));
  assert.equal(walker.site, undefined);
  walk(cell(10, 13));
  assert.equal(walker.site, undefined);
  assert.equal(walker.footing.storey, 0);
  assert.equal(go(cell(2, 14)), false, "a column");
});

test("someone put on an upper floor over open ground stays there", () => {
  const { ground, walker, site, at } = world();
  Object.assign(walker.p, at(...cell(12, 14)));
  walker.arrive(1);
  assert.deepEqual([walker.site, walker.footing.storey], [site, 1]);
  assert.ok(Math.abs(walker.footing.height - ground.floor(site) - site.rise) < 1e-6);
  walker.arrive(0);
  assert.equal(walker.site, undefined, "and on the ground there they are outside");
  // A storey with no floor there falls back to the ground.
  Object.assign(walker.p, at(...cell(16, 7)));
  walker.arrive(1);
  assert.deepEqual([walker.site, walker.footing.storey], [site, 0]);
});

test("floors and walls stop a shot, and windows, doors, railings and open halls let it by", () => {
  const { site } = world(), { rise } = site;
  const point = (x, y, h) => ({ ...site.place(2 * x, 32 - 2 * y), y: h });
  const sight = (a, b) => site.sight(point(...a), point(...b));
  assert.equal(sight([10, 5.5, 1], [16, 7, 1]), 1, "across the hall");
  assert.equal(sight([16, 7, 1], [16, 7, 1.9 * rise]), 1, "up through the open hall");
  assert.ok(sight([16, 7, 1], [16, 7, 2.5 * rise]) < 1, "but not through the roof over it");
  assert.ok(sight([10, 5.5, 1], [10, 5.5, 1.5 * rise]) < 1, "nor through a floor");
  assert.equal(sight([18.5, 7, .5], [13, 8.5, 1.9 * rise]), 1, "from the hall up over the railing");
  assert.ok(sight([16, 7, 1], [12, 8.5, 1.6 * rise]) < 1, "but not through the railing");
  assert.ok(sight([16, 7, 1], [12, 8.5, 1.1 * rise]) < 1, "nor the edge of the floor");
  assert.ok(sight([10, 8, 1], [14, 8, 1]) < 1, "through the office wall");
  // The south door is 9.5 to 10.5, with a wall over it and windows beside it.
  assert.equal(sight([10, -3, .3 * rise], [10, 1, .3 * rise]), 1);
  assert.ok(sight([10, -3, .8 * rise], [10, 1, .8 * rise]) < 1);
  const pane = runs(blueprint.levels[0].edges).find(r => r.kind === glass && r.top && r.j === 32), x = (pane.i + pane.length / 2) / 2;
  assert.equal(sight([x, -3, .4 * rise], [x, .4, .4 * rise]), 1, "in through a window");
  assert.ok(sight([x, -3, .1 * rise], [x, .4, .1 * rise]) < 1, "but not under its sill");
  assert.equal(sight([10, 13, 1], [3, 13, 1]), 1, "under the upper floor");
  assert.ok(sight([10, 13, 1], [10, 13, 1.5 * rise]) < 1, "and not up through it");
  assert.ok(sight([10, 13, 1], [1.2, 14, 1]) < 1, "a column is in the way");
});

test("the way to someone in a drawn building is through the nearest door", () => {
  const { ground, site, at } = world(), inside = at(...cell(16, 8));
  for (const [from, name] of [[cell(10, -4), "south"], [cell(-4, 6.5), "west"]]) {
    let p = at(...from), steps = 0;
    for (; steps < 200; steps++) {
      const next = ground.toward(p, inside);
      if (!next) break;
      assert.ok(!site.stops(...Object.values(ground.map(next)), .2), "the way is clear");
      p = next;
    }
    assert.ok(steps > 3 && steps < 200, "from the " + name);
    assert.ok(Math.hypot(p.x - inside.x, p.z - inside.z) < 2);
  }
  // And out again to someone outside, by the door nearest to whoever is coming.
  let p = at(...cell(3, 8));
  for (let steps = 0; steps < 200 && site.contains(...Object.values(ground.map(p))); steps++) p = ground.toward(p, at(...cell(-6, 8)));
  const out = site.local(...Object.values(ground.map(p)));
  assert.ok(out.i < 0 && Math.abs(out.j - cell(0, 6.5)[1]) < 2, "out by the west door");
});

test("a drawn building that comes with the map has walls for a vehicle and floors for those on foot", () => {
  const building = { id: "annex", tags: { building: "yes" }, plan: { ...blueprint, at: away } }, obstacles = new Obstacles();
  const outline = buildingWalls(building, [], obstacles), site = buildingSite(building, [], outline);
  assert.ok(site instanceof Drawn);
  assert.equal(buildingSite(building, [], outline), site, "worked out once");
  assert.deepEqual([outline.columns, outline.rows], [40, 32]);
  const extent = { reach: .1, radius: .1 }, at = (x, y) => site.place(2 * x, 32 - 2 * y);
  const hit = (x, y) => obstacles.blocked(extent, at(x, y).x, at(x, y).z, 0);
  assert.ok(hit(10, 0) && hit(0, 5) && hit(20, 9.5), "the walls of the ground floor");
  assert.ok(hit(2, 14) && hit(18, 14), "the columns");
  assert.ok(!hit(10, 13), "but not the open ground between them, under the upper floor");
  assert.ok(!hit(10, 25));
});

test("the outside of a drawn building has walls, roofs and the underside of whatever stands out", () => {
  const building = { id: "annex", tags: { building: "yes" }, plan: { ...blueprint, at: away } }, obstacles = new Obstacles();
  const mesh = buildingModel(building, [], obstacles), [site] = obstacles.sitesNear(...Object.values(buildingSite(building, [], undefined).center), 5);
  assert.ok(site instanceof Drawn);
  assert.equal(mesh.userData.site, "annex");
  const p = mesh.geometry.attributes.position, pitch = site.design.pitch;
  // Flat faces by height, as the cells they cover.
  const flat = new Map();
  for (let n = 0; n < p.count; n += 6) {
    const ys = [0, 1, 2].map(k => p.getY(n + k));
    if (ys[0] !== ys[1] || ys[1] !== ys[2]) continue;
    const xs = [0, 1, 2, 4].map(k => p.getX(n + k)), zs = [0, 1, 2, 4].map(k => p.getZ(n + k));
    const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs)) / site.outline.cell ** 2;
    const level = Math.round(ys[0] / pitch * 100) / 100;
    flat.set(level, (flat.get(level) ?? 0) + area);
  }
  // The upper floor is 40 cells by 32 and the ground floor 40 by 20, less the four cells of each column.
  assert.equal(Math.round(flat.get(1)), 40 * 12 - 8, "the underside of the upper floor, around its columns");
  assert.equal(Math.round(flat.get(2)), 40 * 32 - 16 * 20, "the roof over the upper floor, which is walked on, around the loft");
  assert.equal(Math.round(flat.get(3)), 16 * 20, "and the roof of the loft");
  assert.equal(flat.size, 3, "nothing covers the ground floor but the floor above");
  const { shell } = mesh.geometry.userData;
  assert.ok(shell.length > 100 && shell.length < p.count, "windows are left out from far away");
  let low = Infinity, high = -Infinity;
  for (let n = 0; n < p.count; n++) {
    low = Math.min(low, p.getY(n));
    high = Math.max(high, p.getY(n));
  }
  assert.deepEqual([low, Math.round(high / pitch * 100) / 100], [-3, 3], "from below the ground to the top of the third storey");
});
