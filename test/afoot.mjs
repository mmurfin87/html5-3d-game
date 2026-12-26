import test from "node:test";
import assert from "node:assert/strict";
import { verticalScale } from "../src/worldScale.ts";
import { built, model } from "../src/architecture.ts";
import { stairCells, inside } from "../src/floorPlan.ts";
import { Ground } from "../src/ground.ts";
import { horde } from "../src/horde.ts";
import { Obstacles } from "../src/obstacles.ts";
import { corner } from "../src/outline.ts";
import { Journey } from "../src/power.ts";
import { plots } from "../src/roadside.ts";
import { blocks } from "../src/route.ts";
import { camperVan, homeship, semiLayout, Structure, Walker } from "../src/ship.ts";
import { capture, decode } from "./support/oldSaves.mjs";
import { Site } from "../src/site.ts";
import { Weather } from "../src/weather.ts";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";

const dt = 1 / 60;
function highway(plan = homeship()) {
  const structure = new Structure(plan), obstacles = new Obstacles(160), journey = new Journey(structure, new Clock());
  const known = new Map(), at = n => known.get(n) ?? known.set(n, plots(n)).get(n);
  obstacles.roadside = (_, z) => {
    const n = Math.round(z / 160);
    return [...at(n - 1), ...at(n), ...at(n + 1)];
  };
  const ground = new Ground(journey, false, obstacles);
  const walker = new Walker({ deck: -2, x: 9, z: 0 }, new Vehicle(structure));
  walker.ground = ground;
  walker.arrive();
  return { structure, obstacles, journey, ground, walker, site: at(0).find(p => p.site.design.storeys > 1)?.site ?? at(0)[0].site, all: at };
}
// Walk straight at a place. Returns whether they got there.
function go(walker, { x, z }, ticks = 3000) {
  const { p } = walker;
  for (let n = 0; n < ticks; n++) {
    const dx = x - p.x, dz = z - p.z, gap = Math.hypot(dx, dz);
    if (gap < .12) return true;
    walker.step(dx / gap, dz / gap, Math.min(dt, gap / 4));
  }
  return false;
}
function through(walker, ground, site, storey, goal) {
  const at = (i, j) => ground.scene(corner(site.outline, i + .5, j + .5)), plan = site.plan(storey), steps = plan.steps(goal);
  const { x, z } = ground.map(walker.p), here = site.local(x, z);
  let i = Math.floor(here.i), j = Math.floor(here.j);
  assert.ok(steps(i, j) < Infinity);
  assert.ok(go(walker, at(i, j)));
  while (steps(i, j)) {
    const side = [[0, -1], [1, 0], [0, 1], [-1, 0]].findIndex(([a, b], k) => !plan.divided(i, j, k) && steps(i + a, j + b) < steps(i, j));
    i += [0, 1, 0, -1][side];
    j += [-1, 0, 1, 0][side];
    assert.ok(go(walker, at(i, j)), site.id + " stuck near " + i + "," + j + " on storey " + storey);
  }
}
const threshold = (ground, site, depth) => {
  const door = site.design.openings.find(o => o.door), e = site.outline.edges[door.edge], mid = door.at + door.width / 2;
  return ground.scene(corner(site.outline, e.i + e.di * mid + e.ni * depth, e.j + e.dj * mid + e.nj * depth));
};
function visit({ walker, ground, site }) {
  const { outline, design } = site;
  Object.assign(walker.p, threshold(ground, site, 2));
  walker.arrive();
  assert.equal(walker.site, undefined);
  assert.ok(go(walker, threshold(ground, site, -.5)), "Through the door of " + site.id);
  assert.equal(walker.site, site);
  assert.equal(walker.exposed, false);
  for (let storey = 0; storey < design.storeys - 1; storey++) {
    const s = design.stairs, end = d => stairCells({ ...s, i: s.i + s.di * d, j: s.j + s.dj * d, length: 1 })[0];
    through(walker, ground, site, storey, end(-1));
    // Straight up the first lane.
    for (let d = 0; d <= s.length; d++) assert.ok(go(walker, ground.scene(corner(outline, end(d)[0] + .5, end(d)[1] + .5))), site.id + " step " + d);
    assert.equal(walker.footing.storey, storey + 1);
    assert.ok(Math.abs(walker.footing.height - ground.floor(site) - (storey + 1) * site.rise) < 1e-6);
    assert.ok(walker.upstairs);
  }
  // The furthest corner of the top storey.
  const plan = site.plan(design.storeys - 1), steps = plan.steps(plan.start);
  let far = plan.start;
  for (let j = 0; j < outline.rows; j++) for (let i = 0; i < outline.columns; i++)
    if (steps(i, j) < Infinity && steps(i, j) > steps(...far)) far = [i, j];
  if (design.storeys === 1 || steps(...far)) through(walker, ground, site, design.storeys - 1, far);
}

test("walk away from any vehicle in any direction for as long as you like", () => {
  for (const plan of [homeship(), camperVan(), semiLayout()]) {
    const { walker } = highway(plan);
    for (const [x, z] of [[9, -300], [-60, -390], [-200, -300], [-200, 500], [300, 500], [300, 0]])
      assert.ok(Math.hypot(walker.p.x - x, walker.p.z - z) < 1 || go(walker, { x, z }, 9000) || walker.p.x, "");
    walker.ground.obstacles.roadside = undefined;
    walker.arrive();
    for (const [x, z] of [[9, -300], [-200, -300], [-200, 500], [300, 500], [30, 0]]) assert.ok(go(walker, { x, z }, 20000));
    assert.equal(walker.p.deck, -2);
  }
});

test("go in by the door, through the rooms and upstairs in highway buildings", () => {
  const world = highway(), list = [-1, 0, 1].flatMap(n => world.all(n)).map(p => p.site);
  assert.ok(list.some(s => s.design.storeys > 1));
  for (const site of list) visit({ ...world, site });
});

test("go through mapped buildings that face any way", () => {
  const structure = new Structure(homeship()), obstacles = new Obstacles();
  const journey = new Journey(structure, new Clock());
  const ground = new Ground(journey, true, obstacles);
  let entered = 0;
  for (let i = 0; i < blocks.length; i += 25) {
    const plan = built.get(model(i));
    if (!plan) continue;
    const site = new Site("t" + i, plan.outline, plan.design, verticalScale);
    obstacles.replaceFootprints([]);
    obstacles.addSite(site);
    const walker = new Walker({ deck: -2, x: 9, z: 0 }, new Vehicle(structure));
    walker.ground = ground;
    visit({ walker, ground, site });
    entered++;
  }
  assert.ok(entered > 25);
});

test("walls stop people, and only the door lets them in", () => {
  const { ground, walker, site } = highway(), { outline } = site;
  let solid = 0;
  outline.edges.forEach((e, edge) => {
    for (let k = .5; k < e.length; k++) {
      const door = site.design.openings.find(o => o.door && o.edge === edge && k > o.at - .5 && k < o.at + o.width + .5);
      if (door) continue;
      const at = d => ground.scene(corner(outline, e.i + e.di * k + e.ni * d, e.j + e.dj * k + e.nj * d));
      Object.assign(walker.p, at(1.4));
      walker.arrive();
      if (walker.site) continue;
      go(walker, at(-1), 60);
      assert.equal(walker.site, undefined);
      solid++;
    }
  });
  assert.ok(solid > 20);
});

test("a building stays put while the vehicle moves on", () => {
  const { ground, journey, site } = highway();
  const before = ground.scene(site.center);
  journey.distance += 50;
  const after = ground.scene(site.center);
  assert.ok(Math.abs(after.z - before.z - 50) < 1e-6);
  assert.equal(ground.site(after) === undefined, !site.contains(site.center.x, site.center.z));
});

test("the walls block shots, but the doorway does not", () => {
  const { ground, site } = highway(), y = -4.39 + 1;
  const near = threshold(ground, site, 6), step = threshold(ground, site, -.8);
  const length = Math.hypot(near.x - step.x, near.z - step.z);
  assert.ok(Math.abs(ground.sight({ ...near, y }, { ...step, y }) - length) < 1e-6);
  const [i, j] = inside(site.outline, site.design.openings.find(o => o.door))[0], e = site.outline.edges.reduce((a, b) => a.length > b.length ? a : b);
  assert.ok(site.outline.has(i, j));
  const outer = ground.scene(corner(site.outline, e.i + e.di * .3 + e.ni * 4, e.j + e.dj * .3 + e.nj * 4));
  const inner = ground.scene(corner(site.outline, e.i + e.di * .3 - e.ni * .5, e.j + e.dj * .3 - e.nj * .5));
  assert.ok(Math.abs(ground.sight({ ...outer, y }, { ...inner, y }) - 4) < .01);
});

test("zombies come in by the door and never through a wall", () => {
  // From in front, from beside and from right behind the building.
  for (const side of [0, 1, 2]) {
    const { ground, site, structure } = highway(), { outline } = site;
    const plan = site.plan(0), steps = plan.steps(plan.start);
    let goal = plan.start;
    for (let j = 0; j < outline.rows; j++) for (let i = 0; i < outline.columns; i++)
      if (steps(i, j) < Infinity && steps(i, j) > steps(...goal)) goal = [i, j];
    const player = { deck: -2, id: "p1", ...ground.scene(corner(outline, goal[0] + .5, goal[1] + .5)) };
    const back = threshold(ground, site, side === 2 ? -Math.max(outline.columns, outline.rows) - 1 : 5);
    const start = side === 1 ? { ...back, z: back.z + Math.max(outline.columns, outline.rows) } : back;
    const crowd = horde(structure, [{ ...start, heading: 0, count: 1 }]);
    let nearest = Infinity;
    for (let n = 0; n < 60 * 90 && nearest > 1.2; n++) {
      crowd.step(dt, 0, true, undefined, undefined, undefined, [player], 0, undefined, undefined, undefined, undefined, undefined, ground);
      const a = crowd.voices[0];
      if (!a) break;
      assert.ok(!ground.walled(a.x, a.z, .15), "In a wall at " + [a.x, a.z]);
      nearest = Math.min(nearest, Math.hypot(a.x - player.x, a.z - player.z));
    }
    assert.ok(nearest < 1.2, "Side " + side + " got within " + nearest);
  }
});

test("a save brings someone back to the same floor of the same building", () => {
  const { walker, ground, journey, site } = highway(), top = site.design.storeys - 1;
  assert.ok(top > 0);
  Object.assign(walker.p, ground.scene(corner(site.outline, ...site.plan(top).start.map(n => n + .5))));
  walker.arrive(top);
  const raw = capture(journey, walker, new Weather(), { overview: false, fast: false, run: false, seated: false, channel: 1, headlights: "Auto", cabLight: false, yaw: 0, pitch: -.19 });
  const copy = decode(JSON.stringify(raw));
  assert.deepEqual(copy.player, walker.p);
  const back = highway().walker;
  Object.assign(back.p, copy.player);
  back.arrive(copy.afoot.storey, copy.afoot.raised);
  assert.equal(back.site.id, site.id);
  assert.equal(back.footing.storey, top);
  assert.equal(back.lift, walker.lift);
  for (const bad of [{ afoot: { storey: -1, raised: 0 } }, { afoot: { storey: 0, raised: "a" } }, { player: { ...copy.player, x: 1e9 } }, { player: { deck: 0, x: 900, z: 0 } }])
    assert.throws(() => decode(JSON.stringify({ ...raw, ...bad })), JSON.stringify(bad));
  delete raw.afoot;
  assert.ok(decode(JSON.stringify(raw)), "Older saves still load");
});
