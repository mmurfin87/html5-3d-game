import test from "node:test";
import assert from "node:assert/strict";
import { compile } from "../scripts/blueprint.mjs";
import { pieces as made } from "../scripts/furnish.mjs";
import { buildingModel, buildingSite, buildingWalls } from "../src/architecture.ts";
import { air, deck, door, Drawn, floor, glass, head, lock, pieces, port, rail, sill, runs, solid, wall, well } from "../src/blueprint.ts";
import { Clock } from "../src/clock.ts";
import { Ground } from "../src/ground.ts";
import { Obstacles } from "../src/obstacles.ts";
import { Journey } from "../src/power.ts";
import { horde, puppet } from "../src/horde.ts";
import { Shot, Station } from "../src/battery.ts";
import { perform } from "../src/commands.ts";
import { truckGuns } from "../src/gunSites.ts";
import { World } from "../src/world.ts";
import { Supply } from "../src/supply.ts";
import { record } from "../src/records.ts";
import { decode } from "../src/saves.ts";
import { readCommand } from "../src/protocol.ts";
import { reachUp, stepStruggles, Struggle } from "../src/struggle.ts";
import { mainWay } from "../src/region.ts";
import { homeship, Structure, Walker } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { network } from "./support/network.mjs";
import * as annex from "./support/annex.mjs";
import { leavesWay } from "./support/furniture.mjs";

// Two cells to each unit of the drawing: the annex is 40 cells by 32, with north at the top.
const blueprint = compile(annex, 0), dt = 1 / 60;
const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
// Somewhere on the map far from any road, where walls are left out to keep the way clear.
const away = [mainWay.points[0][1] + .05, mainWay.points[0][2] + .05];
// Units of the drawing to cells.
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
  assert.deepEqual([...found(1)].sort(), [wall, glass, door, rail, port], "a railing round the open hall, and a port for a gun");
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
  // A vehicle a metre across, which is too wide to go between the posts that make up a wall.
  const extent = { reach: .1, radius: .5 }, at = (x, y) => site.place(2 * x, 32 - 2 * y);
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
  assert.equal(shell.length, p.count, "windows are part of the walls, and still show from far away");
  const color = mesh.geometry.attributes.color, dark = new Set();
  for (let n = 0; n < p.count; n++) if (color.getX(n) < .1) dark.add(Math.round(p.getY(n) / site.design.pitch * 100) / 100);
  assert.deepEqual([...dark].sort((a, b) => a - b), [0, 1, 2].flatMap(s => [s + sill, s + head]).map(v => Math.round(v * 100) / 100), "panes from sill to head on every storey");
  let low = Infinity, high = -Infinity;
  for (let n = 0; n < p.count; n++) {
    low = Math.min(low, p.getY(n));
    high = Math.max(high, p.getY(n));
  }
  assert.deepEqual([low, Math.round(high / pitch * 100) / 100], [-3, 3], "from below the ground to the top of the third storey");
});

test("a pursuer finds its way to someone on any storey, by the stairs, and back out", () => {
  const { ground, site, at } = world();
  // Go a quarter of a cell at a time toward wherever the way leads, as one of the dead does.
  function chase(from, storey, to, goal, most = 1500) {
    let p = { ...from }, height = 0;
    for (let n = 0; n < most; n++) {
      const via = ground.toward(p, to, storey, goal);
      if (!via && storey === goal && Math.hypot(to.x - p.x, to.z - p.z) < .6) return { p, storey, steps: n, height };
      const aim = via ?? to, gap = Math.hypot(aim.x - p.x, aim.z - p.z), next = { x: p.x + (aim.x - p.x) / gap * .25, z: p.z + (aim.z - p.z) / gap * .25 };
      // Slide along whatever is in the way.
      for (const to of [next, { x: next.x, z: p.z }, { x: p.x, z: next.z }]) {
        const found = ground.pace(p, to, .25, storey);
        if (found === undefined) continue;
        assert.ok(Math.abs(found - storey) <= 1);
        [p, storey] = [to, found];
        break;
      }
      height = Math.max(height, ground.rise(p.x, p.z, storey));
    }
    assert.fail("never got there: stopped at " + [p.x, p.z] + " on storey " + storey);
  }
  const outside = at(...cell(10, -5)), loft = at(...cell(4, 8)), roof = at(...cell(18, 14)), ward = at(...cell(4, 13)), hall = at(...cell(16, 8));
  const up = chase(outside, 0, loft, 2);
  assert.equal(up.storey, 2, "in by a door and up two flights");
  assert.ok(Math.abs(up.height - ground.floor(site) - 2 * site.rise) < 1e-6);
  assert.equal(chase(up.p, 2, roof, 2).storey, 2, "out onto the roof");
  assert.equal(chase(roof, 2, ward, 1).storey, 1, "down a flight to the storey that stands out over the ground");
  // The second stairs are nearer the hall, and reach the storey above it.
  const down = chase(ward, 1, hall, 0);
  assert.equal(down.storey, 0);
  assert.equal(chase(hall, 0, ward, 1).storey, 1);
  // Out to someone who has left, from two storeys up.
  const out = chase(loft, 2, outside, 0);
  assert.equal(out.storey, 0);
  assert.equal(ground.site(out.p), undefined);
  // Someone part of the way up a flight is followed onto it.
  const [i, j, di, dj] = blueprint.stairs[0], onFlight = at(i + 2 * di, j + 2 * dj);
  const after = chase(outside, 0, onFlight, 0);
  assert.ok(ground.rise(after.p.x, after.p.z, 0) > ground.floor(site) + .2 * site.rise, "up the first steps after them");
});

test("the dead follow someone up the stairs of a drawn building, and catch them there", () => {
  const { ground, site, at } = world(), structure = new Structure(homeship()), dt = 1 / 60;
  // Someone standing in the loft, two storeys up.
  const loft = at(...cell(4, 8)), rise = ground.floor(site) + 2 * site.rise;
  const player = { deck: -2, id: "p1", ...loft, storey: 2, rise };
  const crowd = horde(structure, [{ ...at(...cell(10, -5)), heading: 0, count: 1 }]), struggle = new Struggle();
  const step = () => {
    crowd.step(dt, 0, true, undefined, undefined, undefined, [player], 0, undefined, undefined, undefined, undefined, undefined, ground);
    stepStruggles(dt, crowd.voices, [{ id: "p1", struggle, at: player, available: true, rise: player.rise }]);
  };
  // More of them turn up as it goes on, and any of them may be the first to the top.
  const storeys = new Map(), walled = new Map();
  for (let n = 0; n < 60 * 240 && !struggle.active; n++) {
    step();
    assert.ok(crowd.voices.length, "they are still there");
    for (const a of crowd.voices) {
      storeys.set(a, (storeys.get(a) ?? new Set()).add(a.storey));
      const here = ground.map(a);
      // It may brush a corner on its way round, but no more than that.
      if (!walled.has(a) && !site.onStairs(here.x, here.z) && site.stops(here.x, here.z, .02, a.storey)) walled.set(a, [a.x, a.z, a.storey]);
    }
  }
  assert.ok(struggle.active, "caught on the top floor");
  const a = struggle.attacker;
  assert.deepEqual([...storeys.get(a)], [0, 1, 2], "by one that came up both flights");
  assert.equal(walled.get(a), undefined, "and never stood in a wall on the way");
  assert.ok(Math.abs(a.rise - rise) < 1e-6 && Math.hypot(a.x - player.x, a.z - player.z) <= 1.01);
  assert.ok(reachUp < site.rise);
});

test("nobody is caught from the floor below, and the dead come back down after someone who leaves", () => {
  const { ground, site, at } = world(), structure = new Structure(homeship()), dt = 1 / 60;
  // The ward stands out over open ground. One of the dead waits right underneath.
  const ward = at(...cell(4, 13)), player = { deck: -2, id: "p1", ...ward, storey: 1, rise: ground.floor(site) + site.rise };
  const crowd = horde(structure, [{ ...ward, heading: 0, count: 1 }]), struggle = new Struggle();
  const step = () => {
    crowd.step(dt, 0, true, undefined, undefined, undefined, [player], 0, undefined, undefined, undefined, undefined, undefined, ground);
    stepStruggles(dt, crowd.voices, [{ id: "p1", struggle, at: player, available: true, rise: player.rise }]);
    return crowd.voices[0];
  };
  for (let n = 0; n < 120; n++) {
    const a = step();
    assert.equal(a.storey, 0);
    assert.ok(!struggle.active && !a.attacking, "it cannot reach up through the floor");
  }
  // It goes round by a door and the stairs. Once it is up, they step outside.
  const a = crowd.voices[0];
  for (let n = 0; n < 60 * 240 && a.storey < 1; n++) step();
  assert.equal(a.storey, 1);
  Object.assign(player, at(...cell(10, -5)), { storey: 0, rise: 0 });
  for (let n = 0; n < 60 * 240 && (a.storey || ground.site(a)); n++) step();
  assert.equal(a.storey, 0);
  assert.equal(ground.site(a), undefined, "down the stairs and out by a door");
});

test("a round from a mounted gun stops at a wall, and goes on under a floor that stands on columns", () => {
  const { ground, site, at } = world();
  // A gun on the side of the truck that faces the building, level with a row of its cells.
  function reach(j) {
    const station = new Station({ deck: 0, x: 5.46, y: 0, z: at(0, j).z, yaw: -Math.PI / 2 }, 0), shot = new Shot();
    let far = 0;
    const range = { gunshot() {}, hit(start, end) { far = Math.max(far, end.x); } };
    shot.walls = ground;
    shot.launch(station, undefined, range, () => {});
    for (let n = 0; n < 600 && shot.live; n++) shot.advance(1 / 60, range, () => {});
    assert.ok(!shot.live);
    return { far };
  }
  const wall = Array.from({ length: 32 }, (_, j) => j).find(j => site.edge(0, j, false, 0) === 1);
  const west = at(0, wall).x - .5, stopped = reach(wall);
  assert.ok(Math.abs(stopped.far - west) < .05, "at the west wall: " + stopped.far + " for " + west);
  // Further along, the ground under the upper floor is open.
  assert.equal(site.kind(0, 5, 0), 0);
  assert.equal(site.kind(0, 5, 1), 1);
  assert.ok(reach(5).far > west + 60);
});

test("guns stand where the drawing puts them: at a railing, in a window, and at a port cut in a wall", () => {
  assert.deepEqual(blueprint.guns.map(([i, j, top, storey]) => new Drawn(annex.id, blueprint, { x: 0, z: 0 }, 1, 1).edge(i, j, !!top, storey)), [rail, port, glass]);
  const without = compile({ ...annex, guns: [] }, 0), [i, j, top, storey] = blueprint.guns[1];
  assert.equal(new Drawn(annex.id, without, { x: 0, z: 0 }, 1, 1).edge(i, j, !!top, storey), wall, "the port was a wall");
  // With nothing within two metres, it stands on the floor where it was drawn.
  const [free] = compile({ ...annex, guns: [[4, 13.4, 1, "E"]] }, 0).guns;
  assert.deepEqual(free, [9, 5, 0, 1, 1]);
  assert.equal(new Drawn(annex.id, without, { x: 0, z: 0 }, 1, 1).edge(9, 5, false, 1), 0);
  assert.throws(() => compile({ ...annex, guns: [[10, 3, 1, "N"]] }, 0), /Nobody can stand/);
});

test("someone on foot takes a gun in a building from behind it on its own storey, and its rounds leave by the opening", () => {
  const obstacles = new Obstacles(), world = new World();
  const voyage = world.launch(new Vehicle(new Structure(homeship())), { mapped: false, obstacles, posts: [{ site: annex.id, guns: 3 }] });
  const { ground, battery } = voyage, site = new Drawn(annex.id, blueprint, ground.map({ x: 30, z: -16 }), 1, 1);
  const player = world.join("Ann"), { walker } = voyage.board(player, new Walker({ deck: -2, x: 9, z: 0 }, voyage.craft));
  const body = { player, walker, arms: voyage.arsenal.arms({ player, walker }), journey: voyage.journey, ship: voyage, world,
    navigator: { go() {}, clear() {} }, company: voyage.household.company, yard: { aboard: voyage.aboard, rebuild() {} } };
  assert.equal(battery.stations.length, truckGuns.length + 3);
  const [roof, slot, window] = battery.stations.slice(truckGuns.length);
  world.step(1 / 60);
  assert.ok(!battery.fitted(roof), "nowhere until its building is there");
  obstacles.addSite(site);
  world.step(1 / 60);
  assert.ok(battery.fitted(roof) && battery.fitted(slot) && battery.fitted(window));
  // The one at the port in the ward's wall, one storey up. It faces south, along the map's z.
  const at = (i, j) => ground.scene(site.place(i, j)), [i, j] = blueprint.guns[1], foot = at(i + .5, j);
  assert.ok(Math.hypot(slot.site.x - foot.x, slot.site.z - foot.z) < 1e-9);
  assert.ok(Math.abs(slot.site.y - (-4.39 + ground.floor(site) + site.rise)) < 1e-9);
  const stand = (cells, storey) => {
    Object.assign(walker.p, at(i + .5, j + cells));
    walker.arrive(storey);
    walker.lift = walker.footing.height;
    perform(body, { do: "sit", seat: slot.seat });
    return voyage.craft.seats.seat(player.id);
  };
  assert.equal(stand(.5, 1), undefined, "not from in front of it, through the port");
  assert.equal(stand(-.5, 0), undefined, "nor from the storey below");
  assert.equal(stand(-.5, 1), slot.seat, "from behind it");
  assert.equal(battery.held(player), slot);
  // Fire level. The rounds go out by the port, south over the corridor, and on until a wall.
  const reached = [];
  voyage.outdoors.horde.hit = (start, end) => { reached.push(ground.map(end).z - site.place(0, j).z); return false; };
  perform(body, { do: "aim", yaw: 0, pitch: 0 });
  perform(body, { do: "trigger", held: true });
  for (let n = 0; n < 30; n++) world.step(1 / 60);
  perform(body, { do: "trigger", held: false });
  for (let n = 0; n < 120; n++) world.step(1 / 60);
  assert.ok(reached.length > 3 && Math.min(...reached) > 0, "all of it beyond the wall");
  assert.ok(Math.max(...reached) > 1.5, "through the port: " + Math.max(...reached));
  // Aimed at the floor, they stop at the wall under the port.
  reached.length = 0;
  perform(body, { do: "aim", yaw: 0, pitch: -.7 });
  perform(body, { do: "trigger", held: true });
  for (let n = 0; n < 30; n++) world.step(1 / 60);
  perform(body, { do: "trigger", held: false });
  for (let n = 0; n < 60; n++) world.step(1 / 60);
  assert.ok(reached.length && Math.max(...reached) < 2.5, "into the floor of the corridor: " + Math.max(...reached));
  perform(body, { do: "stand" });
  assert.equal(voyage.craft.seats.seat(player.id), undefined);
});

test("a generator carries what its breakers ask for, until they ask too much or the fuel is gone", () => {
  const supply = new Supply(new Drawn(annex.id, blueprint, { x: 0, z: 0 }, 1, 1).power);
  supply.flip(0);
  assert.ok(!supply.emergency && !supply.lit(0) && supply.load === 0, "nothing without the generator");
  supply.flip("generator");
  assert.ok(supply.emergency && supply.lit(0) && !supply.lit(1));
  assert.equal(supply.load, 35);
  // Both floors are more than it can carry. The main breaker opens, and only the emergency lights stay.
  supply.flip(1);
  assert.ok(!supply.main && supply.emergency && !supply.lit(0) && !supply.lit(1));
  assert.equal(supply.load, 5);
  supply.flip("main");
  assert.ok(!supply.main, "it opens again at once while both are closed");
  supply.flip(0);
  supply.flip("main");
  assert.ok(supply.main && supply.lit(1) && !supply.lit(0));
  // Two hours at full load is what the tank holds, so longer at less.
  supply.step(1);
  assert.ok(Math.abs(supply.fuel - (2 - 35 / 50)) < 1e-9);
  supply.step(2);
  assert.ok(!supply.running && supply.fuel === 0 && !supply.lit(1) && !supply.emergency);
  supply.flip("generator");
  assert.ok(!supply.running, "it will not start dry");
});

test("power is worked from in front of its controls, locked doors follow the breakers, and all of it is saved", () => {
  const obstacles = new Obstacles(), world = new World();
  const voyage = world.launch(new Vehicle(new Structure(homeship())), { mapped: false, obstacles });
  // The same building with its office and its ward locked.
  const blueprint = compile({ ...annex, power: { ...annex.power, locks: ["Office", "Ward"] } }, 0);
  assert.throws(() => compile({ ...annex, power: { ...annex.power, locks: ["Vault"] } }, 0), /No room called Vault/);
  const { ground } = voyage, site = new Drawn(annex.id, blueprint, ground.map({ x: 30, z: -16 }), 1, 1);
  obstacles.addSite(site);
  const player = world.join("Ann"), { walker } = voyage.board(player, new Walker({ deck: -2, x: 9, z: 0 }, voyage.craft));
  const body = { player, walker, arms: voyage.arsenal.arms({ player, walker }), journey: voyage.journey, ship: voyage, world,
    navigator: { go() {}, clear() {} }, company: voyage.household.company, yard: { aboard: voyage.aboard, rebuild() {} } };
  const stand = (i, j, storey = 0) => {
    Object.assign(walker.p, ground.scene(site.place(i, j)));
    walker.arrive(storey);
    walker.lift = walker.footing.height;
  };
  const flip = (what) => { perform(body, readCommand({ do: "power", flip: what })); world.step(1 / 60); return world.supplies.of(site.id); };
  assert.equal(readCommand({ do: "power", flip: "everything" }), undefined);
  const [[gi, gj], [pi, pj]] = blueprint.power.controls;
  assert.deepEqual(site.controls.map(c => c.panel), [false, true]);
  // The switch is on the west wall of the office, and worked from the corridor.
  stand(gi - 3, gj + .5);
  assert.equal(flip("generator"), undefined, "not from across the room");
  stand(gi - .5, gj + .5, 1);
  assert.equal(flip("generator"), undefined, "nor from the floor above");
  stand(gi - .5, gj + .5);
  assert.equal(flip(1), undefined, "nor a breaker from the generator");
  assert.ok(flip("generator").running);
  // The ward upstairs is locked. Nobody walks or sees in until its breaker is live.
  const [door0] = [...runs(blueprint.levels[1].edges)].filter(r => r.kind === lock), { i, j } = door0;
  // One short step up to the door from the corridor side.
  const cross = () => ground.pace(ground.scene(site.place(i + .5, j - .49)), ground.scene(site.place(i + .5, j - .15)), .2, 1);
  const eye = (dj) => ({ ...site.place(i + .5, j + dj), y: site.rise + .3 * site.rise });
  const seen = () => site.sight(eye(-.5), eye(.5)) === 1;
  assert.ok(cross() === undefined && !seen() && !site.unlocked(i, j, true, 1));
  stand(pi + .5, pj + .5);
  assert.equal(flip("generator").running, true, "the generator is not stopped from the panel");
  assert.ok(flip(1).lit(1));
  assert.ok(site.unlocked(i, j, true, 1));
  assert.ok(cross() === undefined && !seen(), "shut until something comes up to it");
  // Something standing by it for a moment.
  const open = () => {
    for (let n = 0; n < 30; n++) {
      site.sense(site.place(i + 1, j - .5), site.place(i + 1, j - .5), 1);
      world.step(1 / 60);
    }
  };
  open();
  assert.ok(cross() === 1 && seen());
  // A pursuer upstairs now has a way in to someone in the ward.
  const inside = site.place(i + .5, j + 4.5), outside = site.place(i + .5, j - 1.5);
  const next = site.route(outside, 1, inside, 1);
  assert.ok(next && Math.hypot(next.x - inside.x, next.z - inside.z) < Math.hypot(outside.x - inside.x, outside.z - inside.z));
  // Saved with the world, and read back.
  const save = decode(JSON.stringify(record(world)));
  assert.deepEqual(save.world.supplies[site.id], { running: true, main: true, closed: [false, true], fuel: world.supplies.of(site.id).fuel, plan: site.power,
    auto: true, doors: site.locks.map((_, n) => [site.ajar(n), world.supplies.of(site.id).doors[n].hold]) });
  // Too much opens the main breaker, which locks the ward again.
  assert.ok(!flip(0).main);
  open();
  assert.ok(cross() === undefined && !seen() && !site.unlocked(i, j, true, 1));
  const copy = new World();
  copy.supplies.restore(save.world.supplies);
  assert.ok(copy.supplies.of(site.id).lit(1) && copy.supplies.of(site.id) !== world.supplies.of(site.id));
});

test("a room opens into its own department, and has more doors only where they are drawn", () => {
  // A corridor along the south, a shop with its store behind it, and a cold room that
  // touches both the store and a clinic. The shop is locked.
  const rooms = [["Shop", 0, 3, 6, 6, "shop"], ["Store", 0, 6, 6, 9, "shop"], ["Clinic", 6, 3, 14, 6, "clinic"], ["Cold room", 6, 6, 14, 9, "shop"]];
  const plan = (level) => ({ ...annex, size: [14, 9], stairs: [], posts: [], guns: [],
    power: { ...annex.power, generator: [5.6, 4, 0, "E"], panel: [5.6, 5, 0, "E"], breakers: [["All", 30, { 0: [[0, 0, 14, 9]] }]], locks: ["Shop"] },
    levels: [{ floor: [[[0, 0], [14, 0], [14, 9], [0, 9]]], rooms, doors: [[0, 1, 0, 2]], ...level }] });
  const name = (i, j) => rooms.find(([, x0, y0, x1, y1]) => i >= 2 * x0 && i < 2 * x1 && j >= 18 - 2 * y1 && j < 18 - 2 * y0)?.[0] ?? "corridor";
  const joins = (drawing) => runs(compile(drawing, 0).levels[0].edges).filter(r => (r.kind === door || r.kind === lock) && (r.i || r.top))
    .map(({ i, j, top, kind }) => [name(top ? i : i - 1, top ? j - 1 : j), name(i, j)].sort().join(" ") + (kind === lock ? " locked" : "")).sort();
  // The clinic's wall is the longer, and is there first, but the cold room is the shop's.
  assert.deepEqual(joins(plan()), ["Clinic corridor", "Cold room Store", "Shop Store", "Shop corridor locked"]);
  assert.deepEqual(joins(plan({ through: [[10, 6]] })), ["Clinic Cold room", "Clinic corridor", "Cold room Store", "Shop Store", "Shop corridor locked"]);
  assert.throws(() => compile(plan({ through: [[3, 1]] }), 0), /No wall between two rooms/);
});

// Someone in the annex with its office and its ward locked and everything they do carried
// out, and the ward's door: on the storey above the ground, along the top of its cells.
function locked() {
  const obstacles = new Obstacles(), world = new World();
  const voyage = world.launch(new Vehicle(new Structure(homeship())), { mapped: false, obstacles });
  const plan = compile({ ...annex, power: { ...annex.power, locks: ["Office", "Ward"] } }, 0);
  const { ground } = voyage, site = new Drawn(annex.id, plan, ground.map({ x: 30, z: -16 }), 1, 1);
  obstacles.addSite(site);
  const player = world.join("Ann"), { walker } = voyage.board(player, new Walker({ deck: -2, x: 9, z: 0 }, voyage.craft));
  const body = { player, walker, arms: voyage.arsenal.arms({ player, walker }), journey: voyage.journey, ship: voyage, world,
    navigator: { go() {}, clear() {} }, company: voyage.household.company, yard: { aboard: voyage.aboard, rebuild() {} } };
  const number = site.locks.findIndex((l) => l.storey === 1), ward = site.locks[number], middle = ward.i + ward.length / 2;
  // `off` is how far in front of the ward's door, and minus that is as far inside it.
  const spot = (off, across = 0) => ground.scene(site.place(middle + across, ward.j - off));
  const run = (seconds, each = () => {}) => { for (let n = 0; n < Math.round(seconds * 60); n++) { world.step(1 / 60); each(); } };
  const stand = (p, storey = 1) => {
    Object.assign(walker.p, p);
    walker.arrive(storey);
    walker.lift = walker.footing.height;
    walk();
  };
  const send = (command) => perform(body, readCommand(command));
  const walk = (to) => {
    const dx = to ? to.x - walker.p.x : 0, dz = to ? to.z - walker.p.z : 0, gap = Math.hypot(dx, dz) || 1;
    send({ do: "move", x: dx / gap, z: dz / gap, held: false, run: false, effort: 1, dig: false });
  };
  const off = (p) => ward.j - site.local(...Object.values(ground.map(p))).j;
  const [, [pi, pj]] = plan.power.controls, supply = world.supplies.of(site.id, site.power);
  // Work the panel, then go away from every door.
  const panel = (...flips) => {
    stand(ground.scene(site.place(pi + .5, pj + .5)), 0);
    for (const flip of flips) send({ do: "power", flip });
    stand(spot(-8));
  };
  const eye = (off, across = 0) => ({ ...site.place(middle + across, ward.j - off), y: 1.3 * site.rise });
  const sees = (across = 0) => site.sight(eye(.5, across), eye(-.5, across)) === 1;
  // The ward's breaker is live and its door is in Auto.
  supply.flip("generator");
  supply.flip(1);
  run(.1);
  return { world, voyage, ground, site, number, ward, supply, walker, spot, run, stand, send, walk, off, panel, sees, open: () => site.ajar(number) };
}

test("a door in a building opens for someone who comes up to it, stays open while they are in it, and closes behind them", () => {
  const { run, stand, walk, spot, open, off, walker, sees, ground } = locked();
  stand(spot(5));
  run(1);
  assert.ok(open() === 0 && !sees(), "shut while they are across the corridor");
  let steady = true, before = off(walker.p);
  walk(spot(-5));
  run(2, () => {
    steady &&= off(walker.p) < before;
    before = off(walker.p);
  });
  assert.ok(before < -.5 && steady, "it is out of the way by the time they get there");
  // Stopping in the doorway holds it open, for as long as they like.
  stand(spot(0));
  run(5);
  assert.ok(open() === 1 && sees());
  walk(spot(-8));
  run(1);
  walk();
  run(1);
  assert.equal(open(), 0, "it closes behind them");
  assert.ok(!sees());
  assert.equal(ground.pace(spot(.5), spot(.25), .2, 1), undefined);
});

test("the leaves of a door slide apart, and what is left of them is a wall", () => {
  const { supply, number, ground, spot, sees } = locked(), leaf = supply.doors[number]; // Two cells wide.
  const fits = (across, radius = .2) => ground.pace(spot(.5, across), spot(.1, across), radius, 1) === 1;
  leaf.open = .5;
  assert.ok(sees() && sees(.45) && !sees(.55) && !sees(-.55), "seen between them and not through them");
  assert.ok(fits(.2) && !fits(.3) && !fits(-.3), "and walked through where there is room");
  leaf.open = .1;
  assert.ok(!fits(0));
  leaf.open = 1;
  assert.ok(fits(.7) && fits(-.7) && sees(.95));
});

test("in lockdown a door waits for a press, opens long enough to walk through and closes itself", () => {
  const { run, stand, send, walk, spot, open, panel, supply, site, ground, off, walker } = locked();
  assert.ok(readCommand({ do: "push" }) && readCommand({ do: "power", flip: "lockdown" }));
  stand(spot(1));
  send({ do: "power", flip: "lockdown" });
  assert.ok(supply.auto, "not from a door");
  panel("lockdown");
  assert.ok(!supply.auto);
  stand(spot(1));
  walk(spot(-5));
  run(2);
  assert.ok(open() === 0 && off(walker.p) > .2, "it does not open for someone who walks into it");
  assert.equal(ground.doorway(walker.p, 1).waits, true);
  // From too far off, or the wrong storey, nothing happens.
  stand(spot(3));
  send({ do: "push" });
  stand(spot(1), 0);
  send({ do: "push" });
  run(.5);
  assert.equal(open(), 0);
  stand(spot(1));
  send({ do: "push" });
  run(.5);
  assert.equal(open(), 1);
  walk(spot(-5));
  run(1);
  assert.ok(off(walker.p) < -.5, "through it");
  walk();
  run(2.5);
  assert.equal(open(), 0, "and it closed by itself");
  // It waits for whoever stands in it. Asking for lockdown again shuts one that was pressed.
  stand(spot(.5));
  send({ do: "push" });
  run(.5);
  stand(spot(0));
  run(6);
  assert.equal(open(), 1);
  stand(spot(1));
  send({ do: "push" });
  panel("lockdown");
  run(.6);
  assert.equal(open(), 0);
  panel("auto");
  assert.ok(supply.auto && site.unlocked(site.locks[1].i, site.locks[1].j, true, 1));
});

test("a door without power stays shut, and one that loses it falls shut but not on anyone", () => {
  const { run, stand, send, walk, spot, open, supply, ground, walker, off } = locked();
  supply.flip(1);
  stand(spot(1));
  assert.equal(ground.doorway(walker.p, 1), undefined, "there is nothing to press");
  send({ do: "push" });
  walk(spot(-5));
  run(2);
  assert.ok(open() === 0 && off(walker.p) > .2);
  // In the doorway when the power goes.
  supply.flip(1);
  run(.5);
  assert.equal(open(), 1);
  stand(spot(0));
  supply.flip("generator");
  run(3);
  assert.equal(open(), 1, "it rests against them");
  stand(spot(-5));
  run(1);
  assert.equal(open(), 0);
});

test("the dead come through a door in Auto after someone, and not through one in lockdown", () => {
  for (const auto of [true, false]) {
    const { voyage, run, stand, spot, open, panel, ground, off, site } = locked(), { horde } = voyage.outdoors;
    if (!auto) panel("lockdown");
    stand(spot(-6));
    // In the corridor outside, with someone in the ward to go after.
    voyage.outdoors.enable(true);
    const a = Object.assign(puppet(1, voyage.craft.structure.plan, false), spot(4), { storey: 1 });
    let widest = 0, through = false;
    run(25, () => {
      horde.voices.splice(0, Infinity, a);
      widest = Math.max(widest, open());
      through ||= off(a) < -.5 && a.storey === 1;
    });
    assert.equal(through, auto, auto ? "in after them" : "kept out");
    assert.equal(widest, Number(auto));
    // The way they plan goes by the door, or does not.
    const from = site.place(site.locks[1].i + 1, site.locks[1].j - 1.5), to = ground.map(spot(-6)), next = site.route(from, 1, to, 1);
    assert.equal(next === to, !auto);
  }
});

test("a building's doors are saved as they were, and older saves have them in Auto", () => {
  const { world, stand, send, spot, run, panel, site, number, supply } = locked();
  panel("lockdown");
  stand(spot(1));
  send({ do: "push" });
  run(1);
  const raw = JSON.parse(JSON.stringify(record(world))), saved = decode(JSON.stringify(raw)).world.supplies, past = raw.world.supplies[site.id];
  assert.ok(!saved[site.id].auto && saved[site.id].doors[number][0] === 1 && saved[site.id].doors[number][1] > 1.5);
  // In a world where the building has been loaded, it stays joined to its supply.
  panel("auto");
  run(5);
  world.supplies.restore(saved);
  assert.ok(!supply.auto && site.ajar(number) === 1 && !site.opens(number));
  stand(spot(-8));
  run(1);
  assert.equal(site.ajar(number), 1, "it stays open for as long as it had left");
  run(2);
  assert.equal(site.ajar(number), 0);
  const { auto: _, doors: __, ...older } = past, change = (supply) => JSON.stringify({ ...raw, world: { ...raw.world, supplies: { [site.id]: supply } } });
  assert.deepEqual(decode(change(older)).world.supplies[site.id], { ...past, auto: true, doors: [] });
  for (const bad of [{ auto: 1 }, { doors: [[2, 0]] }, { doors: [[0, 9]] }, { doors: [[0]] }, { doors: {} }])
    assert.throws(() => decode(change({ ...past, ...bad })), JSON.stringify(bad));
  // A save from before anyone started the generator.
  supply.flip("auto");
  world.supplies.restore({});
  run(.1);
  assert.ok(!site.powered(number) && site.ajar(number) === 0);
});

test("a guest's copy leaves the doors to the server, and shows them where it says they are", () => {
  const net = network(), ann = net.join("Ann"), bo = net.join("Bo"), { ship, host, run } = net;
  ship.journey.command("stop");
  run(20);
  const plan = compile({ ...annex, power: { ...annex.power, locks: ["Ward"] } }, 0), origin = ship.ground.map({ x: 30, z: -16 });
  const build = ({ ground }) => {
    const site = new Drawn(annex.id, plan, origin, 1, 1);
    ground.obstacles.addSite(site);
    return site;
  };
  const real = build(ship), copies = [ann, bo].map((me) => build(me.voyage)), join = () => [ann, bo].forEach((me) => me.world.supplies.energise(me.voyage.ground.obstacles));
  const supply = host.world.supplies.of(annex.id, real.power), [{ i, j, length }] = real.locks;
  supply.flip("generator");
  supply.flip(1);
  run(1, join);
  const spot = (off) => ship.ground.scene(real.place(i + length / 2, j - off));
  const place = (off) => {
    for (const walker of [net.real(ann), ann.walker]) {
      Object.assign(walker.p, { deck: -2, ...spot(off) });
      walker.route = undefined;
      walker.arrive(1);
    }
  };
  place(6);
  run(1, join);
  // Ann goes up to the door and through it, and Bo sees it open.
  const to = spot(-5), from = spot(6), gap = Math.hypot(to.x - from.x, to.z - from.z);
  Object.assign(ann.move, { x: (to.x - from.x) / gap, z: (to.z - from.z) / gap });
  let widest = 0;
  run(3, () => {
    join();
    widest = Math.max(widest, copies[1].ajar(0));
  });
  Object.assign(ann.move, { x: 0, z: 0 });
  assert.equal(widest, 1);
  const inside = (me, walker) => j - real.local(...Object.values(me.ground.map(walker.p))).j;
  assert.ok(inside(ship, net.real(ann)) < -1 && inside(ann.voyage, ann.walker) < -1, "through it on both sides");
  run(1.5, join);
  assert.ok(real.ajar(0) === 0 && copies.every((site) => site.ajar(0) === 0));
  // Nothing happens on her own copy until the server has heard.
  supply.flip("lockdown");
  place(1);
  run(1, join);
  assert.ok(copies.every((site) => site.powered(0) && !site.opens(0)));
  ann.mirror.send({ do: "push" });
  assert.equal(ann.world.supplies.of(annex.id).doors[0].hold, 0);
  run(1, join);
  assert.ok(real.ajar(0) === 1 && copies.every((site) => site.ajar(0) === 1));
});

test("a gun from a building is carried off and stood at a railing, on a floor, or out in the open, and saved there", () => {
  const obstacles = new Obstacles(), world = new World();
  const voyage = world.launch(new Vehicle(new Structure(homeship())), { mapped: false, obstacles, posts: [{ site: annex.id, guns: 3 }] });
  const { ground, battery } = voyage, site = new Drawn(annex.id, blueprint, ground.map({ x: 30, z: -16 }), 1, 1);
  obstacles.addSite(site);
  const player = world.join("Ann"), { walker } = voyage.board(player, new Walker({ deck: -2, x: 9, z: 0 }, voyage.craft));
  const body = { player, walker, arms: voyage.arsenal.arms({ player, walker }), journey: voyage.journey, ship: voyage, world,
    navigator: { go() {}, clear() {} }, company: voyage.household.company, yard: { aboard: voyage.aboard, rebuild() {} } };
  const slot = battery.stations[truckGuns.length + 1], [gi, gj] = blueprint.guns[1];
  const stand = (i, j, storey) => {
    Object.assign(walker.p, ground.scene(site.place(i, j)));
    walker.arrive(storey);
    walker.lift = walker.footing.height;
  };
  // The way to turn to face along the map's x or z.
  const toward = (x, z) => {
    const a = ground.scene({ x: 0, z: 0 }), b = ground.scene({ x, z });
    return Math.atan2(a.x - b.x, a.z - b.z);
  };
  const act = (command) => { perform(body, readCommand(command)); world.step(1 / 60); };
  world.step(1 / 60);
  stand(gi + .5, gj - .5, 0);
  act({ do: "carry" });
  assert.equal(battery.carried(player), undefined, "not from the storey below");
  stand(gi + .5, gj - .5, 1);
  act({ do: "carry" });
  assert.equal(battery.carried(player), slot);
  assert.ok(!battery.fitted(slot), "nowhere while it is carried");
  act({ do: "sit", seat: slot.seat });
  assert.equal(voyage.craft.seats.seat(player.id), undefined);
  // Up on the roof, a cell and a half from its east edge. Set down facing east, it goes to the parapet.
  stand(38.5, 24.5, 2);
  act({ do: "emplace", yaw: toward(1, .2) });
  assert.equal(battery.carried(player), undefined);
  assert.deepEqual(slot.moved, { ...site.place(40, 24.5), facing: { x: 1, z: 0 }, lift: walker.lift });
  assert.ok(battery.fitted(slot));
  const there = ground.scene(site.place(40, 24.5));
  assert.ok(Math.hypot(slot.site.x - there.x, slot.site.z - there.z) < 1e-9 && Math.abs(slot.site.y - (-4.39 + walker.lift)) < 1e-9);
  stand(39.5, 24.5, 2);
  act({ do: "sit", seat: slot.seat });
  assert.equal(battery.held(player), slot, "and is used from behind it there");
  act({ do: "stand" });
  // With nothing to stand it at, it goes on the floor a cell ahead of them, squarely.
  act({ do: "carry" });
  stand(30.5, 20.5, 2);
  act({ do: "emplace", yaw: toward(-.3, -1) });
  assert.deepEqual(slot.moved, { ...site.place(30.5, 19), facing: { x: 0, z: -1 }, lift: walker.lift });
  stand(30.5, 19.5, 2);
  // Out in the open it stands just ahead of them, facing as they do.
  act({ do: "carry" });
  stand(-20, 5, 0);
  act({ do: "emplace", yaw: toward(-1, 0) });
  const here = ground.map(walker.p);
  assert.ok(Math.abs(slot.moved.facing.x + 1) < 1e-9 && slot.moved.x < here.x && Math.abs(slot.moved.z - here.z) < 1e-9);
  assert.ok(battery.fitted(slot));
  // All of that is saved, and anything else is refused.
  const raw = JSON.parse(JSON.stringify(record(world))), save = decode(JSON.stringify(raw));
  assert.deepEqual(save.vehicles[0].moved, [{ gun: slot.index, ...slot.moved }]);
  for (const bad of [[{ gun: 99, by: "p1" }], [{ gun: 11, x: 0, z: 0, lift: 0, facing: { x: 3, z: 0 } }], [{ gun: 11, by: "p1" }, { gun: 11, by: "p2" }]])
    assert.throws(() => decode(JSON.stringify({ ...raw, vehicles: [{ ...raw.vehicles[0], moved: bad }] })), JSON.stringify(bad));
  // One carried by someone who is no longer there goes back to where it was drawn.
  act({ do: "carry" });
  assert.equal(battery.carried(player), slot);
  slot.moved = { by: "nobody" };
  world.step(1 / 60);
  assert.ok(slot.moved === undefined && battery.fitted(slot));
});

// The annex with its rooms put to a hospital's uses and fitted out. The other tests walk through it empty.
const uses = { Office: "CT", Ward: "Bed 1", Loft: "Store" };
const ward = { ...annex, furnish: { seed: 3, mess: .4 }, levels: annex.levels.map(l => ({ ...l, rooms: l.rooms.map(([name, ...rest]) => [uses[name] ?? name, ...rest]) })) };

test("the build and the game agree on what each piece of furniture is", () => {
  assert.deepEqual(made, pieces);
  assert.equal(new Set(pieces).size, pieces.length);
});

test("rooms are furnished by their names, the same way for the same seed", () => {
  const furnished = compile(ward, 0), site = new Drawn(annex.id, furnished, { x: 0, z: 0 }, 1, 1);
  assert.ok(blueprint.levels.every(l => !l.furniture.length), "a drawing that asks for none has none");
  // The pieces in a room, given in metres.
  const inside = (storey, x0, y0, x1, y1) => [...site.furniture[storey].values()].filter(({ i, j }) => i >= 2 * x0 && i < 2 * x1 && j >= 32 - 2 * y1 && j < 32 - 2 * y0).map(f => f.piece);
  assert.ok(inside(0, 8, 6, 12, 10).includes("scanner"), "a scanner in the scanning room");
  assert.ok(inside(1, 0, 11, 8, 16).some(p => ["cot", "cotLeft", "cotDown"].includes(p)), "beds where there are patients");
  assert.ok(inside(2, 0, 6, 8, 10).some(p => ["shelf", "shelfDown"].includes(p)), "shelves in the store");
  assert.deepEqual(compile(ward, 0).levels, furnished.levels);
  assert.notDeepEqual(compile({ ...ward, furnish: { seed: 4, mess: .4 } }, 0).levels, furnished.levels);
  const fallen = mess => compile({ ...ward, furnish: { seed: 3, mess } }, 0).levels.flatMap(l => l.furniture.filter((_, n) => n % 4 === 2)).filter(p => /Down|Left|Open/.test(pieces[p])).length;
  assert.equal(fallen(0), 0);
  assert.ok(fallen(.8) > 5, "and more of it lies about where there was more trouble");
});

test("furniture leaves doors, stairs, guns and controls clear, and a way to everywhere", () => {
  for (let seed = 1; seed <= 25; seed++) leavesWay(new Drawn(annex.id, compile({ ...ward, furnish: { seed, mess: .4 } }, 0), { x: 0, z: 0 }, 1, 1));
});

test("a room of any kind five cells by four still has what it is for, and a way through it", () => {
  const kinds = { "Bed 1": "cot", "Exam 1": "gurney", "Resus 1": "gurney", Theatre: "couch", CT: "scanner", "Family waiting": "bench", "Nurse station": "counter|terminal", Admitting: "desk", "Medical records": "shelf",
    Pharmacy: "shelf", Laboratory: "labBench|counter", Store: "shelf", Kitchen: "stove", Chapel: "pew", "Staff lockers": "locker", Morgue: "body", Generator: "engine", "Fuel tank": "tank",
    "Pre-op 1": "gurney", "Recovery 1": "gurney", Toilet: "toilet", Showers: "tub", "Changing room": "locker", "Billing office": "desk", "Doctors' office": "desk", "Interview room": "sofa|chair", "Seminar room": "table|chair",
    "Play room": "shelf|table|bench", Scrub: "sink", "Isolation lobby 1": "sink", "Anaesthetic room 1": "gurney|machine|tank", "Blood draw 1": "chair", "Donor room": "couch", "Cold store": "fridge", "Dry store": "shelf",
    "Wash-up": "sink|machine|counter", Servery: "counter", Kitchenette: "counter", "Therapy room": "couch", "Metal workshop": "labBench|counter|shelf|cabinet", Boilers: "engine" };
  const names = Object.keys(kinds), wide = 2.5 * names.length;
  // All in a row, along one corridor.
  const row = { ...annex, size: [wide, 4], stairs: [], posts: [], guns: [], power: undefined,
    levels: [{ floor: [[[0, 0], [wide, 0], [wide, 4], [0, 4]]], rooms: names.map((name, n) => [name, 2.5 * n, 0, 2.5 * n + 2.5, 2, ""]), doors: [[0, 2.5, 0, 3.5]] }] };
  const found = names.map(() => 0);
  for (let seed = 1; seed <= 20; seed++) {
    const site = new Drawn("row", compile({ ...row, furnish: { seed, mess: .33 } }, 0), { x: 0, z: 0 }, 1, 1);
    leavesWay(site);
    names.forEach((name, n) => {
      const within = [...site.furniture[0].values()].filter(({ i, j }) => j >= 4 && Math.floor(i / 5) === n);
      assert.ok(within.length <= 9, "over half of " + name + " is left to walk in");
      if (within.some(({ piece }) => new RegExp("^(" + kinds[name] + ")").test(piece))) found[n]++;
    });
  }
  names.forEach((name, n) => assert.ok(found[n] >= 16, `${name} has a ${kinds[name]} in ${found[n]} of 20`));
});
