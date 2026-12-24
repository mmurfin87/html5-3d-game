import test from "node:test";
import assert from "node:assert/strict";
import { CameraMount, Monitors, tourSeconds } from "../src/consoles.ts";
import { Navigator } from "../src/navigator.ts";
import { checkRefit } from "../src/refit.ts";
import { Journey } from "../src/power.ts";
import { Structure, Walker, bareChassis, camperVan, homeship } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { hands } from "./support/hands.mjs";

const inCab = { x: -2, z: -8.4, deck: 0 }, atMap = { x: -.2, z: -8, deck: 0 }, away = { x: 0, z: 3, deck: 1 };

// Two players sharing one vehicle's screens, starting away from them.
function pair(plan = homeship()) {
  const world = new World(), craft = new Vehicle(new Structure(plan)), { consoles, seats } = craft;
  const j = new Journey(craft.structure, world.clock), navigator = new Navigator(j, false);
  const aboard = [], built = [];
  const yard = { aboard, rebuild(next) { built.push(next); craft.structure.install(next); } };
  const [ann, bo] = ["Ann", "Bo"].map((name) => {
    const walker = new Walker({ ...away }, craft);
    aboard.push(walker);
    return { walker, stand: (at) => Object.assign(walker.p, at), ...hands(walker, world, name, undefined, j, { navigator, yard }) };
  });
  consoles.monitors.pets = 5;
  return { j, craft, consoles, seats, navigator, aboard, built, ann, bo };
}
const view = ({ channel, radar, mount, monitors }) => structuredClone({ channel, radar, mount: { ...mount },
  units: monitors.units.map(({ mode, feed }) => [mode, feed]) });
const wishes = [{ do: "tune", channel: 6 }, { do: "radar", view: "wind", range: 1500 },
  { do: "monitor", side: 0, mode: "Stay", feed: 9 }, { do: "roofCamera", pan: 1, tilt: 1, zoom: 1 }];

test("shared screens are worked from the cab and look the same to everyone", () => {
  const { consoles, seats, ann, bo } = pair(), before = view(consoles);
  for (const wish of wishes) ann.send(wish);
  assert.deepEqual(view(consoles), before);
  seats.take("driver", "p2");
  bo.stand(inCab);
  for (const wish of wishes) bo.send(wish);
  assert.deepEqual([consoles.channel, consoles.radar, view(consoles).units], [6, { view: "wind", range: 1500 }, [["Stay", 9], ["Motion", 3]]]);
  assert.equal(consoles.mount.zoom, 2);
  assert.ok(ann.walker.vehicle.consoles === bo.walker.vehicle.consoles);
  bo.send({ do: "radar", range: 6000 });
  assert.deepEqual(consoles.radar, { view: "wind", range: 6000 });
});

test("screens ignore settings that do not exist", () => {
  const { consoles, seats, ann } = pair(), before = view(consoles);
  seats.take("driver", "p1");
  ann.stand(inCab);
  for (const wish of [{ do: "tune", channel: 0 }, { do: "tune", channel: 11 }, { do: "tune", channel: 1.5 }, { do: "radar", view: "snow", range: 7 },
    { do: "monitor", side: 2, mode: "Stay" }, { do: "monitor", side: 0, mode: "Loop" }, { do: "monitor", side: 0, mode: "Stay", feed: 10 },
    { do: "monitor", side: 0, mode: "Stay", feed: -1 }]) ann.send(wish);
  assert.deepEqual(view(consoles), before);
});

test("the roof camera turns only with power, while someone watches it and no warning steers it", () => {
  const { j, consoles: { mount, monitors }, seats, ann } = pair(), nudge = wishes[3];
  seats.take("driver", "p1");
  ann.stand(inCab);
  ann.send(nudge);
  assert.equal(mount.zoom, 1, "nobody is watching");
  ann.send(wishes[2]);
  ann.send({ ...nudge, zoom: 50 });
  j.circuits.cameras = false;
  ann.send(nudge);
  j.circuits.cameras = true;
  monitors.warn("Tornado warning");
  ann.send(nudge);
  assert.equal(mount.zoom, 1);
  monitors.warn();
  ann.send(nudge);
  assert.equal(mount.zoom, 2);
  const fresh = new CameraMount();
  for (let i = 0; i < 30; i++) fresh.turn(0, 1, 1);
  assert.deepEqual([fresh.zoom, fresh.pitch <= 1.45], [16, true]);
});

test("monitors tour, follow activity and give way to warnings", () => {
  const m = new Monitors(new Structure(homeship())), [left, right] = m.units;
  m.pets = 2;
  m.activity("Scout chases Miso", 1, 0);
  assert.deepEqual([left.feed, right.feed, m.latest.partner], [0, 5, 0]);
  assert.equal(m.alerts, 1);
  m.activity("Nobody", 9);
  assert.equal(m.alerts, 1);
  for (let i = 0; i < 2; i++) m.warn("Tornado warning");
  m.activity("Chicken fight");
  assert.equal(m.alerts, 2, "one warning, which outranks the fight");
  assert.equal(right.feed, m.roofFeed);
  m.warn();
  assert.deepEqual([right.feed, m.alerts], [3, 2]);
  const seen = [];
  for (let i = 1; i < 9; i++) { m.step(tourSeconds); seen.push(left.feed); }
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6, 0, 1]);
  const turn = left.advance;
  m.step(tourSeconds - 1);
  assert.equal(left.feed, 1);
  m.step(1);
  assert.deepEqual([left.feed, left.advance], [2, turn + tourSeconds]);
  // A van has none of these but the pets.
  const van = new Monitors(new Structure(camperVan()));
  assert.deepEqual([2, 3, van.roofFeed].map((f) => van.available(f)), [false, false, false]);
});

test("anyone at the radar silences the siren for everyone", () => {
  const { consoles: { siren }, seats, ann } = pair();
  const update = (active, ...at) => { siren.watch(active); return siren.glow(...at); };
  assert.equal(update(true, 0, true), 1);
  ann.send({ do: "silence" });
  assert.equal(update(true, 1, true), 1);
  seats.take("driver", "p1");
  ann.send({ do: "silence" });
  assert.equal(update(true, 2, true), 0);
  update(false, 3, true);
  assert.equal(update(true, 4, true), 1, "the next warning sounds again");
});

test("destinations are chosen at the map, and everyone there sees the result", async () => {
  const { j, navigator, ann } = pair(), wish = { do: "destination", road: 0, at: 500 };
  const settle = () => new Promise((done) => setTimeout(done));
  ann.send(wish);
  await settle();
  assert.equal(j.destinationRoad, -1);
  ann.stand(atMap);
  for (const bad of [{ road: 9e9 }, { at: NaN }, { at: -5 }]) ann.send({ ...wish, ...bad });
  await settle();
  assert.equal(j.destinationRoad, -1);
  ann.send(wish);
  assert.equal(navigator.notice.text, "Finding route…");
  await settle();
  assert.deepEqual([j.destinationRoad, j.destinationAt, navigator.notice.text], [0, 500, ""]);
  j.lateral = 400;
  ann.send({ ...wish, at: 900 });
  assert.match(navigator.notice.text, /^Drive onto a road/);
  assert.equal(j.destinationAt, 500);
  j.autopilot = true;
  ann.stand(away);
  ann.send({ do: "clearDestination" });
  assert.equal(j.destinationRoad, 0);
  ann.stand(atMap);
  ann.send({ do: "clearDestination" });
  assert.deepEqual([j.destinationRoad, j.autopilot, navigator.notice.text], [-1, false, ""]);
});

test("the ship can be rebuilt on the move, but not on top of anyone", () => {
  const { j, seats, built, aboard, ann, bo } = pair(), locker = { ...homeship(), "1,0,3": "locker" };
  j.speed = 5;
  bo.stand({ x: 0, z: 0 });
  ann.send({ do: "layout", plan: locker });
  assert.equal(built.length, 0, "Ann is standing there");
  assert.throws(() => checkRefit(locker, aboard), /Leave room/);
  ann.stand({ x: 0, z: 0 });
  bo.stand({ x: 0, z: 3 });
  ann.send({ do: "layout", plan: locker });
  assert.equal(built.length, 0, "Bo is standing there");
  bo.stand({ x: 0, z: 0 });
  seats.take("driver", "p1");
  seats.take("sofa:1,1,-6", "p2");
  ann.send({ do: "layout", plan: locker });
  assert.deepEqual([built.length, ann.walker.structure.plan["1,0,3"]], [1, "locker"]);
  assert.deepEqual([seats.seat("p1"), seats.seat("p2")], ["driver", undefined]);
  for (const plan of [undefined, [], { levels: "9" }, { "1,0,3": "lava" }]) ann.send({ do: "layout", plan });
  assert.equal(built.length, 1);
});

test("changing vehicles sets down everyone who no longer fits, and waits for climbers", () => {
  const { built, ann, bo } = pair();
  bo.stand({ x: 0, z: 0, deck: 2 });
  bo.walker.route = { start: { x: 0, z: 0, deck: 1 }, end: { x: 0, z: 2, deck: 2 }, sign: 1 };
  ann.send({ do: "layout", plan: camperVan() });
  assert.equal(built.length, 0);
  bo.walker.route = undefined;
  ann.send({ do: "layout", plan: camperVan() });
  assert.equal(built.length, 1);
  for (const { walker } of [ann, bo]) assert.deepEqual({ ...walker.p }, { x: 0, z: -7, deck: 0 });
  ann.send({ do: "layout", plan: bareChassis() });
  assert.equal(built.length, 2);
});
