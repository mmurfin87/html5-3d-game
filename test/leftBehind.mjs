import test from "node:test";
import assert from "node:assert/strict";
// Beatty has bends and turns. The highway runs straight.
globalThis.location = { search: "?route=beatty" };
const { GroundTracks } = await import("../src/groundTracks.ts");
const { Obstacles } = await import("../src/obstacles.ts");
const { corner } = await import("../src/outline.ts");
const { plots } = await import("../src/roadside.ts");
const { camperVan, homeship, semiLayout, Structure, Walker } = await import("../src/ship.ts");
const { Vehicle } = await import("../src/vehicle.ts");
const { World } = await import("../src/world.ts");

const known = new Map(), plotsAt = (n) => known.get(n) ?? known.set(n, plots(n)).get(n);
// A vehicle ready to go, with a visitor on foot whose home is somewhere else.
function visit(at, { plan = homeship(), mapped = false } = {}) {
  const obstacles = new Obstacles();
  if (!mapped) obstacles.roadside = (_, z) => { const n = Math.round(z / 160); return [n - 1, n, n + 1].flatMap(plotsAt); };
  const world = new World(), ship = world.launch(new Vehicle(new Structure(plan)), { mapped, obstacles, tracks: new GroundTracks() });
  world.weather.seed = 7;
  world.weather.cells.length = 0;
  // A storm would blow them about.
  const { step } = Walker.prototype;
  Object.assign(ship.journey, { stepsRequestedUp: true, stairLift: 1, requested: false, extension: 0 });
  const player = world.join("Cy");
  player.home = "v9";
  const { walker } = ship.board(player, new Walker({ deck: -2, x: 0, z: 0, ...at }, ship.craft));
  walker.step = (x, z, dt, parked, run, wind, snow) => step.call(walker, x, z, dt, parked, run, undefined, snow);
  const where = () => ship.ground.map(walker.p);
  const run = (seconds) => { for (let i = 0; i < seconds * 60; i++) world.step(1 / 60); };
  return { world, ship, journey: ship.journey, player, walker, where, run };
}
const near = (a, b, gap = 1e-6) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < gap, JSON.stringify([a, b]));

test("someone on foot stays where they are when a vehicle drives away", () => {
  for (const plan of [homeship(), camperVan(), semiLayout()]) {
    const f = visit({ x: 12, z: 2 }, { plan }), start = f.where();
    f.journey.manual(1, .4);
    f.run(4);
    assert.ok(f.journey.distance > 5 && f.journey.yaw);
    near(f.where(), start);
    assert.ok(Math.hypot(f.walker.p.x - 12, f.walker.p.z - 2) > 5, "the vehicle left them behind");
  }
});

test("they stay put at eight times speed, in reverse and around the bends of a town", () => {
  for (const throttle of [1, -1]) {
    const f = visit({ x: 14, z: 2 }, { mapped: true });
    f.world.fast = true;
    Object.assign(f.journey, { distance: 300 });
    f.world.refresh();
    f.walker.arrive();
    const start = f.where(), { distance } = f.journey;
    if (throttle > 0) f.journey.autopilot = true;
    else f.journey.manual(-1);
    f.run(4);
    assert.ok(Math.abs(f.journey.distance - distance) > 20);
    near(f.where(), start, 1e-4);
  }
});

test("they can walk while it leaves", () => {
  const f = visit({ x: 12, z: 2 }), start = f.where();
  Object.assign(f.player.controls.move, { x: 1 });
  f.journey.autopilot = true;
  f.run(2);
  const now = f.where();
  assert.ok(now.x - start.x > 3 && Math.abs(now.z - start.z) < .1, JSON.stringify([start, now]));
});

test("someone upstairs in a building stays on that floor", () => {
  const site = plotsAt(0).find((p) => p.site.design.storeys > 1).site, f = visit({});
  Object.assign(f.walker.p, f.ship.ground.scene(corner(site.outline, ...site.plan(1).start.map((n) => n + .5))));
  f.walker.arrive(1);
  const start = f.where(), { lift } = f.walker;
  f.journey.autopilot = true;
  f.run(5);
  near(f.where(), start);
  assert.deepEqual([f.walker.site, f.walker.footing.storey], [site, 1]);
  assert.ok(Math.abs(f.walker.lift - lift) < 1e-6);
});

test("a vehicle pushes along anyone in its way, and does not trap them", () => {
  const f = visit({ x: 3, z: -14 }), start = f.where();
  f.journey.autopilot = true;
  f.run(4);
  assert.ok(start.z - f.where().z > 3);
  assert.ok(f.walker.p.z < -10.3, "still in front of it");
  Object.assign(f.player.controls.move, { x: 1 });
  f.run(3);
  assert.ok(f.walker.p.x > 6);
});

test("a semi waits for someone on its trailer, but not for someone beside it", () => {
  for (const [at, leaves] of [[{ x: 0, z: 12 }, false], [{ x: 12, z: 12 }, true]]) {
    const f = visit(at, { plan: semiLayout() });
    f.journey.autopilot = true;
    f.run(2);
    assert.equal(f.journey.distance > 1, leaves);
  }
});
