import { door, Drawn, lock, runs } from "../src/blueprint.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// A server whose world is on the Florida map, and browsers playing on it. The map's
// files come from the build, so make them here if the tests are run first.
const folder = fileURLToPath(new URL("../public/", import.meta.url));
if (!existsSync(folder + "maps/i4west/manifest.json"))
  execFileSync(process.execPath, ["scripts/build-i4.mjs"], { cwd: fileURLToPath(new URL("../", import.meta.url)), stdio: "ignore" });
// Before anything else is loaded, as `server/map.ts` does for a server.
const { source } = await import("../src/mapFiles.ts");
source.route = "i4west";
let reads = 0;
source.read = async (path) => {
  reads++;
  try { return new Response(await readFile(folder + path)); } catch { return new Response(null, { status: 404 }); }
};
const { Host, moved } = await import("../server/host.ts");
const { built: drawn, buildingModel, buildingSite, buildingWalls } = await import("../src/architecture.ts");
const { readMap } = await import("../src/binaryMap.ts");
const { openMap } = await import("../src/mapWindow.ts");
const { Obstacles } = await import("../src/obstacles.ts");
const { atlas, region } = await import("../src/region.ts");
const { activeRoute, clearRoute, mapPose, project, requestDestination, roads } = await import("../src/route.ts");
const { decode } = await import("../src/saves.ts");
const { horizontalScale } = await import("../src/worldScale.ts");
const { network } = await import("./support/network.mjs");
const { leavesWay } = await import("./support/furniture.mjs");
const hospital = await import("../scripts/buildings/hospital.mjs");

const key = "correct horse";
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
// A server with someone on it. The battery lasts, so the truck can go a long way.
async function florida() {
  const map = await openMap(), net = network(4, map);
  await net.host.ready;
  const ann = net.join("Ann"), { journey } = net.ship;
  journey.infinitePower = true;
  // The map loads between ticks, as on a real server.
  async function run(seconds, each) {
    for (let left = seconds; left > 1e-9; left -= 1) {
      net.run(Math.min(1, left), each);
      await map.follow(mapPose(journey, true));
    }
  }
  return { ...net, map, ann, journey, run, shown: ann.voyage.journey };
}

test("a new world starts where the map does, on its first trip, and browsers are told which map", async () => {
  const { map, ann, journey, run, shown } = await florida();
  assert.equal(region, "i4west");
  assert.deepEqual(ann.map, { name: "i4west", version: atlas.version });
  assert.equal(journey.street, map.start.street);
  assert.equal(journey.destinationRoad, map.start.goal.road);
  assert.ok(journey.autopilot);
  const began = mapPose(journey, true);
  await run(12);
  const now = mapPose(journey, true), seen = mapPose(shown, true);
  assert.ok(Math.hypot(now.x - began.x, now.z - began.z) > 40, "it drives");
  // A browser is a moment behind.
  assert.ok(Math.hypot(now.x - seen.x, now.z - seen.z) < 1.5);
  assert.ok(turn(now.heading, seen.heading) < .05);
  assert.equal(shown.street, journey.street);
  assert.ok(map.obstacles.count.size > 1000, "there are walls to run into");
});

test("a browser shows the route the server planned, without planning it", async () => {
  const { ann, journey, run, shown } = await florida();
  await run(3);
  const real = activeRoute(journey, true), copy = activeRoute(shown, true);
  assert.ok(real.plan.total > 10000 && real.plan.points.length > 5000);
  // Numbers lose their last places on the way.
  assert.ok(Math.abs(copy.plan.total - real.plan.total) < .01);
  assert.equal(copy.goal.road, real.goal.road);
  assert.ok(Math.abs(copy.goal.at - real.goal.at) < .01);
  assert.equal(copy.plan.turns.length, real.plan.turns.length);
  assert.ok(real.plan.turns.length > 5);
  for (const [i, t] of real.plan.turns.entries()) assert.ok(Math.abs(copy.plan.turns[i].at - t.at) < .01);
  assert.ok(Math.abs(copy.progress - real.progress) < 2);
  // The line is thinned out, but goes the same way.
  assert.ok(copy.plan.points.length > 500 && copy.plan.points.length < real.plan.points.length / 4);
  for (const end of [0, -1]) assert.ok(copy.plan.points.at(end).distanceTo(real.plan.points.at(end)) < .1);
  const before = copy.plan.points;
  await run(2);
  assert.equal(activeRoute(shown, true).plan.points, before, "the same line is not unpacked again");
  assert.ok(ann.mirror);
  // Someone clears it at the map table, and it is gone for everyone.
  clearRoute(journey);
  await run(1);
  assert.equal(shown.destinationRoad, -1);
  assert.equal(activeRoute(shown, true), undefined);
});

test("the vehicle goes from one road onto the next without a jerk", async () => {
  const { map, journey, run, shown, ship } = await florida();
  // Near the end of the first road.
  const first = roads[journey.street], street = journey.street;
  journey.distance = first.curve.getLength() - 30;
  await map.follow(mapPose(journey, true));
  assert.ok(await requestDestination(journey, true, map.start.goal));
  ship.setOff();
  await run(2);
  let last = mapPose(shown, true), worst = 0, swerve = 0;
  await run(14, () => {
    const p = mapPose(shown, true);
    worst = Math.max(worst, Math.hypot(p.x - last.x, p.z - last.z));
    swerve = Math.max(swerve, turn(p.heading, last.heading));
    last = p;
  });
  assert.notEqual(journey.street, street);
  assert.equal(shown.street, journey.street);
  // It does five units a second, sixty times a second.
  assert.ok(worst < .15, `${worst} in one step`);
  assert.ok(swerve < .02, `${swerve} in one step`);
  const now = mapPose(journey, true);
  assert.ok(Math.hypot(now.x - last.x, now.z - last.z) < 1.5);
});

test("zombies stay where they are on the ground while the road bends", async () => {
  const { map, ann, journey, run, ship } = await florida();
  const here = mapPose(journey, true);
  // A ramp nearby that turns.
  const bend = (road) => Math.acos(Math.max(-1, Math.min(1, road.curve.getTangentAt(.1).dot(road.curve.getTangentAt(.9)))));
  const ramp = roads.filter((road) => road.kind === "motorway_link" && road.curve.getLength() > 120 && Math.hypot(road.samples[0].x - here.x, road.samples[0].z - here.z) < 500)
    .sort((a, b) => bend(b) - bend(a))[0];
  assert.ok(bend(ramp) > .1);
  clearRoute(journey);
  Object.assign(journey, { street: ramp.index, distance: 4, lateral: 0, longitudinal: 0, yaw: 0, reversed: false, autopilot: true, speed: 5 });
  await map.follow(mapPose(journey, true));
  const { settings } = ship.surroundings.enemies;
  settings.skitters.enabled = settings.eagles.enabled = false;
  await run(.5);
  ann.mirror.send({ do: "enemies", on: true });
  const began = mapPose(journey, true).heading;
  let worst = 0, seen = 0;
  await run(16, () => {
    const shown = ann.voyage.outdoors.horde.voices;
    for (const a of ship.outdoors.horde.voices) {
      const b = shown.find((b) => b.id === a.id);
      if (!b || a.carrier || a.aboard || a.climbing) continue;
      seen++;
      // Each side sees it from where its own copy of the vehicle is.
      const p = ship.ground.map(a), q = ann.voyage.ground.map(b);
      worst = Math.max(worst, Math.hypot(p.x - q.x, p.z - q.z) * horizontalScale);
    }
  });
  assert.ok(turn(mapPose(journey, true).heading, began) > .1, "the vehicle turned");
  assert.ok(seen > 2000, `${seen} sightings`);
  assert.ok(worst < 1.5, `${worst} apart`);
});

test("a save from when a cell was half a metre starts whoever was on foot in the cab, with buildings as they were found", async () => {
  const { host, map, run } = await florida();
  await run(1);
  const now = JSON.parse(JSON.stringify(host.store().save));
  assert.equal(now.world.cell, 1);
  Object.assign(now.players[0], { at: { deck: -2, x: 31, z: -40 }, afoot: { storey: 2, raised: 0 }, driving: false, route: null });
  now.vehicles[0].moved = [{ gun: 11, x: 5, z: 5, lift: 4, facing: { x: 1, z: 0 } }];
  now.world.supplies = { 191638568: { running: true, main: true, closed: [true], fuel: 3, auto: false, doors: [[1, 0]],
    plan: { capacity: 60, standby: 5, hours: 4, breakers: [{ name: "Wards", load: 20 }] } } };
  // One from today keeps all of that.
  const same = decode(JSON.stringify(now));
  assert.deepEqual([same.players[0].at, same.players[0].afoot, same.vehicles[0].moved, same.world.supplies], [now.players[0].at, now.players[0].afoot, now.vehicles[0].moved, now.world.supplies]);
  const old = structuredClone(now);
  delete old.world.cell;
  const save = decode(JSON.stringify(old)), [who] = save.players;
  assert.deepEqual([who.at, who.afoot, who.route], [{ deck: 0, x: -1, z: -8 }, undefined, null]);
  assert.deepEqual([save.vehicles[0].moved, save.world.supplies, save.world.cell], [[], undefined, 1]);
  assert.deepEqual([who.name, who.ammo, save.vehicles[0].layout, save.vehicles[0].pose], [now.players[0].name, now.players[0].ammo, now.vehicles[0].layout, now.vehicles[0].pose], "the rest is as it was");
  // Someone aboard stays where they were.
  const aboard = structuredClone(old);
  Object.assign(aboard.players[0], { at: { deck: 1, x: 0, z: 0 }, afoot: undefined });
  assert.deepEqual(decode(JSON.stringify(aboard)).players[0].at, { deck: 1, x: 0, z: 0 });
  // A server carries on from it, with nobody in a wall.
  const next = new Host({ key, log() {} }, { ...JSON.parse(JSON.stringify(host.store())), save: old }, map);
  await next.ready;
  next.world.keepsRunning = true;
  for (let i = 0; i < 120; i++) next.tick(1 / 60);
  const [voyage] = next.world.voyages, [{ walker }] = [...voyage.riders, ...voyage.resting];
  assert.deepEqual([walker.p.deck, walker.site], [0, undefined]);
});

test("a world kept on the highway moves to the map, with everyone aboard", async () => {
  const { host, map, ann, journey, run, real } = await florida();
  await run(1);
  // As a server on the highway would have left it, with Ann out on the road.
  const stored = JSON.parse(JSON.stringify(host.store()));
  stored.save.world.map = "highway";
  stored.save.world.roads = { length: 5000 / 1.8, count: 2 };
  Object.assign(stored.save.vehicles[0].journey, { street: 0, distance: 61234.5, lateral: -28, destinationRoad: -1, autopilot: false, speed: 0 });
  stored.save.vehicles[0].roads = { street: "", destination: "" };
  Object.assign(stored.save.players[0], { at: { deck: -2, x: 9, z: 3 }, afoot: { storey: 0, raised: 0 } });
  const said = [];
  const next = new Host({ key, log: (text) => said.push(text) }, stored, map);
  await next.ready;
  assert.deepEqual(said, ["Moving the world from highway to i4west"]);
  const [voyage] = next.world.voyages;
  assert.equal(voyage.journey.street, map.start.street);
  assert.equal(voyage.journey.destinationRoad, map.start.goal.road);
  assert.ok(voyage.journey.autopilot && !voyage.journey.lateral);
  assert.deepEqual(next.world.players.map((p) => p.name), ["Ann"]);
  assert.equal(voyage.layout, undefined);
  assert.deepEqual(voyage.craft.structure.plan, host.world.voyages[0].craft.structure.plan);
  const [rider] = [...voyage.riders, ...voyage.resting];
  assert.deepEqual({ ...rider.walker.p }, { deck: 0, x: -1, z: -8 });
  // It stays there the next time, wherever it has got to by then.
  voyage.journey.infinitePower = true;
  next.world.keepsRunning = true;
  for (let i = 0; i < 300; i++) next.tick(1 / 60);
  const again = JSON.parse(JSON.stringify(next.store()));
  assert.equal(again.save.world.map, "i4west");
  const third = new Host({ key, log: (text) => said.push(text) }, again, map);
  await third.ready;
  assert.equal(said.length, 1);
  assert.ok(Math.abs(third.world.voyages[0].journey.distance - voyage.journey.distance) < 1e-6);
  assert.ok(third.world.voyages[0].journey.distance > map.start.distance + 5);
  // Moving one that was out on a road of the map brings it to the start as well.
  assert.equal(moved(again).save.vehicles[0].journey.distance, 0);
  assert.ok(real(ann) && journey);
});

test("the map is loaded around someone who walks far from the truck", async () => {
  const { map, journey } = await florida(), home = mapPose(journey, true);
  // Along the route, well beyond what is loaded around the truck.
  const { plan } = activeRoute(journey, true), tile = atlas.size / 1.8;
  let far = plan.points[0];
  for (const p of plan.points) if (Math.max(Math.abs(p.x - home.x), Math.abs(p.z - home.z)) > 8 * tile) { far = p; break; }
  const built = () => { while (map.work(1000)); return map.obstacles.count.size; };
  const before = built();
  await map.follow(home, [{ x: far.x, z: far.z }]);
  assert.ok(built() > before, "there are buildings out there too");
  // Stepping over the edge of a tile and back loads nothing new.
  const edge = Math.ceil(far.x / tile) * tile, read = reads;
  for (const x of [edge - 1, edge + 1, edge - 1, edge + 1]) await map.follow(home, [{ x, z: far.z }]);
  assert.equal(reads, read);
  await map.follow(home, [{ x: edge + tile, z: far.z }]);
  assert.ok(reads > read, "further on, it does");
  // Back at the truck, the rest is let go.
  await map.follow(home, [{ x: home.x + 1, z: home.z }]);
  assert.equal(built(), before);
});

test("a building is the same whichever part of the map was loaded first", async () => {
  const map = await openMap(), [x, z] = atlas.keys[Math.floor(atlas.keys.length / 2)].split("_").map(Number), size = atlas.size / 1.8;
  const tile = await readMap(atlas.root, atlas.version, x + "_" + z, new AbortController().signal);
  const buildings = tile.scenery.filter((f) => "building" in f).slice(0, 60);
  assert.ok(buildings.length > 5);
  const points = ({ ring }) => ring.map(([lon, lat]) => project(["", lon, lat]));
  // The way a server works them out: the walls first, and the rest when someone is near.
  function plans() {
    return buildings.map(({ building }) => {
      const walls = new Obstacles(), outline = buildingWalls(building, points(building), walls);
      const site = outline && buildingSite(building, points(building), outline);
      assert.equal(walls.count.sites, 0);
      return JSON.stringify([walls.items, outline?.edges, site?.design]);
    });
  }
  // With this tile in the far corner of what is loaded, and then in the middle.
  await map.follow({ x: (x + 3.5) * size, z: (z + 3.5) * size });
  const far = plans();
  await map.follow({ x: (x + .5) * size, z: (z + .5) * size });
  assert.deepEqual(plans(), far);
  // And a page, which draws each one whole, has the same walls and the same door.
  const whole = buildings.map(({ building }) => {
    const walls = new Obstacles(), plan = drawn.get(buildingModel(building, points(building), walls));
    return JSON.stringify([walls.items, plan?.outline.edges, plan?.design]);
  });
  assert.deepEqual(whole, far);
  assert.ok(far.some((plan) => JSON.parse(plan)[2]?.openings.length > 1), "some have doors and windows");
});

test("the hospital on Oak Street comes with the map, drawn floor by floor", async () => {
  // `scripts/buildings/hospital.mjs` has the drawing. Its two north wings stand out over the drive on columns.
  const map = await openMap(), at = (lon, lat) => project(["", lon, lat]), middle = at(-81.409258, 28.299653);
  await map.follow(middle);
  while (map.work(1000));
  const [site] = map.obstacles.sitesNear(middle.x, middle.z, 5).filter((s) => s.contains(middle.x, middle.z));
  assert.ok(site instanceof Drawn);
  assert.deepEqual([site.id, site.label, site.design.storeys, site.flights.length], ["191638568", "Hospital", 5, 5]);
  const storeys = (lon, lat) => {
    const p = at(lon, lat);
    return [0, 1, 2, 3, 4].filter((s) => site.contains(p.x, p.z, s)).join("");
  };
  assert.equal(storeys(-81.409258, 28.299653), "0123", "the spine, four storeys");
  assert.equal(storeys(-81.4099, 28.29919), "01234", "the tower, five");
  assert.equal(storeys(-81.4092429, 28.29980), "0", "the lobby, open to the storey above");
  assert.equal(storeys(-81.4094318, 28.299985), "123", "the west wing, over the drive");
  assert.equal(storeys(-81.4090539, 28.299985), "123", "and the east");
  assert.equal(storeys(-81.4092429, 28.3000), "", "the court between them");
  assert.equal(storeys(-81.4088, 28.29950), "01", "one storey, with a roof to walk on");
  // A vehicle meets the walls, but not where a road comes close.
  const hit = (lon, lat) => map.obstacles.blocked({ reach: .1, radius: .1 }, at(lon, lat).x, at(lon, lat).z, 0);
  assert.ok(hit(-81.4101601, 28.2994), "the west wall");
  assert.ok(!hit(-81.4094714, 28.2999365), "under the west wing, on the drive");
  // Its mounted guns are in the map's list, which numbers them for everyone.
  assert.deepEqual(atlas.posts, [{ site: site.id, guns: site.posts.length }]);
  assert.equal(site.posts.length, 33);
  for (const post of site.posts) {
    const behind = { x: post.x - post.facing.x * .5 * site.outline.cell, z: post.z - post.facing.z * .5 * site.outline.cell };
    assert.ok(site.contains(behind.x, behind.z, post.storey), "somewhere to stand behind each");
  }
  // Its electricity: seven breakers that ask for nearly twice what the generator carries,
  // a switch and a panel with somewhere to stand in front of each, and eight locked doors.
  const { power } = site;
  assert.equal(power.breakers.length, 7);
  assert.ok(power.breakers.reduce((sum, b) => sum + b.load, power.standby) > 1.5 * power.capacity);
  assert.deepEqual(site.controls.map(c => c.panel), [false, true]);
  for (const c of site.controls) {
    const front = { x: c.x - c.facing.x * .5 * site.outline.cell, z: c.z - c.facing.z * .5 * site.outline.cell };
    assert.ok(site.contains(front.x, front.z, c.storey) && !site.stops(front.x, front.z, .2, c.storey), "somewhere to stand at the controls");
  }
  const locks = [...runs(site.blueprint.levels[0].edges)].filter(r => r.kind === lock);
  assert.equal(locks.length, 8);
  for (const { i, j, top } of locks) assert.notEqual(site.feed(i, j, 0) ?? site.feed(top ? i : i - 1, top ? j - 1 : j, 0), undefined, "every lock is on a breaker");
  assert.ok(site.locks.length === 8 && site.locks.every(l => l.breaker !== undefined));
  // It is furnished, with beds wherever there are patients and a scanner in every scanning room.
  leavesWay(site);
  // Rooms are drawn in metres and rounded to cells, so those on a room's edge count as in it.
  const [across, up] = [site.outline.columns / hospital.size[0], site.outline.rows / hospital.size[1]];
  hospital.levels.forEach(({ rooms }, storey) => {
    for (const [name, x0, y0, x1, y1] of rooms) {
      const within = [...site.furniture[storey].values()].filter(({ i, j }) => i + 1 > x0 * across && i < x1 * across && j + 1 > site.outline.rows - y1 * up && j < site.outline.rows - y0 * up).map(f => f.piece);
      if (/^Bed /.test(name)) assert.ok(within.some(piece => piece.startsWith("cot")), `a bed in ${name} on storey ${storey}`);
      if (/^(Resus|Exam |Triage \d)/.test(name)) assert.ok(within.some(piece => piece.startsWith("gurney")), `a trolley in ${name} on storey ${storey}`);
      if (/^(CT|MRI$)/.test(name)) assert.ok(within.includes("scanner"), "a scanner in " + name);
      if (/^(Pre-op|Recovery)/.test(name)) assert.ok(within.some(piece => piece.startsWith("gurney")), `a trolley in ${name}`);
      if (/^Theatre/.test(name)) assert.ok(within.includes("couch"), "a table in " + name);
      if (/^Toilet/.test(name)) assert.ok(within.includes("toilet"), `a toilet in ${name} at ${x0}, ${y0} on storey ${storey}`);
    }
  });
  // No room is larger than a real one, but for the lobby and what was drawn as a hall or for plant.
  const halls = /^(Lobby|Gallery|Generator|Fuel tank|Breaker room|Chillers|Boilers)$/;
  hospital.levels.forEach(({ rooms }, storey) => {
    for (const [name, x0, y0, x1, y1, , kind] of rooms) if (!["block", "void"].includes(kind) && !halls.test(name))
      assert.ok((x1 - x0) * (y1 - y0) < 82, `${name} on storey ${storey} is ${Math.round((x1 - x0) * (y1 - y0))} square metres`);
  });
  // Nobody gets into any part of the pharmacy but by its locked door.
  const inside = hospital.levels[0].rooms.filter(r => r[5] === "pharmacy"), centre = ([, x0, y0, x1, y1]) => [Math.floor((x0 + x1) / 2 * across), Math.floor(site.outline.rows - (y0 + y1) / 2 * up)];
  assert.ok(inside.length > 10);
  const start = centre(inside.find(r => r[0] === "Passage")), key = ([i, j]) => i + "," + j, reached = new Set([key(start)]), queue = [start];
  for (const [i, j] of queue) [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([x, z], side) => {
    const next = [i + x, j + z], between = site.between(i, j, side, 0);
    if (between && between !== door || reached.has(key(next)) || !site.has(...next, 0)) return;
    reached.add(key(next));
    queue.push(next);
  });
  for (const room of inside) assert.ok(reached.has(key(centre(room))), room[0] + " is joined to the rest of the pharmacy");
  assert.ok(queue.length < 520, "and to nothing else: " + queue.length);
  // Anything after someone finds its way from the street to every part of it and back.
  function chase(from, storey, to, goal) {
    let p = { ...from };
    for (let n = 0; n < 6000; n++) {
      const aim = site.route(p, storey, to, goal), gap = Math.hypot(aim.x - p.x, aim.z - p.z), stride = .25 * site.outline.cell;
      if (aim === to && storey === goal && gap < 2 * stride) return n;
      const next = { x: p.x + (aim.x - p.x) / gap * stride, z: p.z + (aim.z - p.z) / gap * stride };
      for (const to of [next, { x: next.x, z: p.z }, { x: p.x, z: next.z }]) {
        const found = site.step(p, to, storey, .25);
        if (found === undefined) continue;
        [p, storey] = [to, found];
        break;
      }
    }
    assert.fail("stopped at " + JSON.stringify(site.local(p.x, p.z)) + " on storey " + storey);
  }
  const street = at(-81.4092429, 28.30012), places = [
    [at(-81.409258, 28.299653), 3, "the top of the spine"],
    [at(-81.4099, 28.29919), 4, "the top of the tower"],
    [at(-81.4094318, 28.299985), 2, "the west wing"],
    [at(-81.4090539, 28.299985), 1, "the east wing"],
    [at(-81.4088, 28.29950), 1, "the roof"],
    [at(-81.4088, 28.29950), 0, "the rooms under it"],
  ];
  // Wherever furniture stands, nobody does. Take the nearest clear cell.
  for (const place of places) {
    const [p, storey] = place, { i, j } = site.local(p.x, p.z), near = [];
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) near.push([Math.floor(i) + a, Math.floor(j) + b]);
    const [a, b] = near.filter((c) => site.has(...c, storey) && !site.stepped(...c, storey) && !site.furniture[storey].has(site.key(...c)))
      .sort((c, d) => Math.hypot(c[0] + .5 - i, c[1] + .5 - j) - Math.hypot(d[0] + .5 - i, d[1] + .5 - j))[0];
    place[0] = site.place(a + .5, b + .5);
  }
  for (const [p, storey, name] of places) {
    assert.ok(chase(street, 0, p, storey) > 100, name);
    assert.ok(chase(p, storey, street, 0) > 100, "back from " + name);
  }
  assert.ok(chase(places[1][0], 4, places[0][0], 3) > 100, "from the tower to the spine");
});

test("what a building is to walk into is worked out when someone on foot comes near", async () => {
  const { map, journey, run, ship: { ground } } = await florida(), { obstacles } = map, home = mapPose(journey, true), tile = atlas.size / 1.8;
  while (map.work(1000));
  const walls = obstacles.count.size;
  assert.ok(walls > 5000, "there are walls for the truck to run into");
  assert.equal(obstacles.count.sites, 0);
  // Driving past, with nobody out of the truck, leaves them be.
  await run(10);
  assert.equal(obstacles.count.sites, 0);
  // Someone on foot asks what is around them. Look outwards for the nearest buildings.
  let found = [];
  for (let ring = 0; !found.length && ring < 12; ring++) for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++)
    if (Math.max(Math.abs(i), Math.abs(j)) === ring) found.push(...obstacles.sitesNear(home.x + i * 48, home.z + j * 48, 48));
  const [site] = found, { x, z } = site.center;
  assert.ok(site.design.openings.some((o) => o.door));
  assert.ok(obstacles.count.sites < 200, "only those nearby");
  assert.ok(found.some((s) => ground.arrive(ground.scene(s.center)).site === s), "and someone can stand in one");
  // Once worked out it is kept, while the tiles around it change.
  const here = mapPose(journey, true);
  await map.follow({ x: here.x + tile, z: here.z });
  await map.follow(here);
  while (map.work(1000));
  assert.ok(obstacles.sitesNear(x, z).includes(site));
  // The rest are still to be found when someone goes there.
  const before = obstacles.count.sites;
  let more = 0;
  for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) more += obstacles.sitesNear(x + i * 48, z + j * 48, 48).length;
  assert.ok(obstacles.count.sites > before && more > 0);
});

test("the real server starts on the map, lets someone in and saves", { timeout: 120_000 }, async () => {
  const { spawn, execFile } = await import("node:child_process"), { once } = await import("node:events"), { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os"), { join } = await import("node:path"), { promisify } = await import("node:util");
  const { WebSocket } = await import("ws"), { protocolVersion } = await import("../src/protocol.ts");
  const dir = await mkdtemp(join(tmpdir(), "homeship-")), cwd = fileURLToPath(new URL("../", import.meta.url));
  const env = { ...process.env, HOMESHIP_KEY: key, HOMESHIP_WORLD: join(dir, "world.json"), PORT: "0" };
  delete env.HOMESHIP_MAP;
  const server = spawn(process.execPath, ["server/main.ts"], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  const exit = once(server, "exit").then(([code]) => code);
  try {
    const port = await new Promise((resolve) => {
      for (const s of [server.stdout, server.stderr]) s.on("data", (d) => { out += d; const m = /Listening on port (\d+)/.exec(out); if (m) resolve(Number(m[1])); });
      void exit.then(() => resolve(undefined));
    });
    assert.ok(port, out);
    assert.match(out, /Started a new world on i4west/);
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    await once(socket, "open");
    socket.send(JSON.stringify({ t: "hello", version: protocolVersion, key, name: "Ann" }));
    const welcome = JSON.parse((await once(socket, "message"))[0]);
    assert.equal(welcome.t, "welcome");
    assert.deepEqual(welcome.map, { name: "i4west", version: atlas.version });
    const [vehicle] = welcome.state.vehicles;
    assert.equal(vehicle.journey.street, atlas.starts.northbound.street);
    assert.equal(vehicle.journey.destinationRoad, atlas.starts.northbound.goal.road);
    assert.ok(welcome.state.live.vehicles[0].route.line.length > 1000);
    // It is moving by the next few messages.
    let tick;
    do tick = JSON.parse((await once(socket, "message"))[0]); while (tick.t !== "tick" || !tick.change);
    socket.close();
    server.kill("SIGTERM");
    assert.equal(await exit, 0, out);
    assert.match(out, /Saved the world/);
    // The tool reads the world on the same map.
    const players = await promisify(execFile)(process.execPath, ["server/players.ts"], { cwd, env });
    assert.equal(players.stdout, "p1 Ann\n");
    // And the highway is still there for whoever asks.
    const plain = spawn(process.execPath, ["server/main.ts"], { cwd, env: { ...env, HOMESHIP_MAP: "highway", HOMESHIP_WORLD: join(dir, "plain.json") }, stdio: ["ignore", "pipe", "pipe"] });
    let said = "";
    await new Promise((resolve) => {
      plain.stdout.on("data", (d) => { said += d; if (/Listening/.test(said)) resolve(); });
      plain.on("exit", resolve);
    });
    plain.kill("SIGTERM");
    assert.match(said, /Started a new world on highway/);
  } finally {
    server.kill("SIGKILL");
    await rm(dir, { recursive: true, force: true });
  }
});
