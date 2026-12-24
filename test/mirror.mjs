import test from "node:test";
import assert from "node:assert/strict";
import { Host } from "../server/host.ts";
import { live } from "../src/live.ts";
import { highwayTileLength } from "../src/exterior.ts";
import { terrain } from "../src/highway.ts";
import { Mirror } from "../src/mirror.ts";
import { Navigator } from "../src/navigator.ts";
import { Obstacles } from "../src/obstacles.ts";
import { protocolVersion } from "../src/protocol.ts";
import { record } from "../src/records.ts";
import { camperVan, homeship, Structure, Walker } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";

const key = "correct horse", tick = 1 / 60;

// A server and some browsers, with messages that take a while each way.
function network(delay = 4) {
  const host = new Host({ key }), browsers = [];
  let now = 0, random = 7;
  const jitter = () => (random = random * 16807 % 2147483647) % 3;
  function join(name, token) {
    const me = { rebuilt: 0, events: [], up: [], down: [], sent: 0 };
    const post = (list, text) => list.push({ at: Math.max(list.at(-1)?.at ?? 0, now + delay + jitter()), text });
    const link = host.connect({ send: (text) => {
      const m = JSON.parse(text);
      if (m.t !== "welcome") return post(me.down, text);
      me.token = m.token;
      if (me.mirror) return me.mirror.welcome(m.state);
      const world = me.world = new World(), obstacles = new Obstacles(highwayTileLength);
      terrain([], [], obstacles);
      const voyage = me.voyage = world.launch(new Vehicle(new Structure(homeship())), { mapped: false, obstacles }, m.state.vehicles[0].id);
      const player = me.player = world.join(name, m.you), rider = voyage.board(player, new Walker(voyage.berth, voyage.craft));
      me.walker = rider.walker;
      const arms = voyage.arsenal.arms(rider), navigator = new Navigator(voyage.journey, false);
      const body = () => ({ player, walker: rider.walker, arms, journey: voyage.journey, ship: voyage, navigator, world,
        company: voyage.household.company, yard: { aboard: voyage.aboard, rebuild() {} } });
      me.mirror = new Mirror({ world, voyage, rider, body, rebuilt: () => { me.rebuilt++; }, link: { send: (text) => { me.sent++; post(me.up, text); } } }, m.state);
    }, close() {} });
    Object.assign(me, { link, move: { x: 0, z: 0, held: false, run: false, effort: 1, dig: false } });
    link.receive(JSON.stringify({ t: "hello", version: protocolVersion, key, name, token }));
    browsers.push(me);
    return me;
  }
  function run(seconds, each = () => {}) {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      now++;
      for (const { up, link } of browsers) while (up[0]?.at <= now) link.receive(up.shift().text);
      host.tick(tick);
      if (now % 3 === 0) host.broadcast();
      for (const me of browsers) {
        while (me.down[0]?.at <= now) me.mirror.receive(JSON.parse(me.down.shift().text));
        if (me.asleep) continue;
        me.mirror.send({ do: "move", ...me.move });
        me.events.push(...me.mirror.step(tick));
      }
      each();
    }
  }
  const real = (me) => host.world.voyages[0].riders.find((r) => r.player.id === me.player.id)?.walker;
  return { host, join, run, real, ship: host.world.voyages[0] };
}
const gap = (a, b) => a.deck === b.deck ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;

test("a player walks at once, and stays where the server has them", () => {
  const { join, run, real } = network(), ann = join("Ann");
  run(1);
  const { z } = ann.walker.p;
  ann.move.z = 1;
  run(2 / 60);
  assert.ok(ann.walker.p.z > z + .05, "moves before the server hears");
  assert.equal(real(ann).p.z, z);
  // Through doors, round corners and up and down the stairs.
  let worst = 0, last = { ...ann.walker.p }, decks = new Set();
  const turns = [[0, 1], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [0, 1], [-1, 1], [0, -1]];
  for (const [i, [x, z]] of turns.entries()) {
    Object.assign(ann.move, { x, z, run: i % 3 === 2 });
    run(1.5, () => {
      const { p } = ann.walker;
      decks.add(p.deck);
      if (p.deck === last.deck) worst = Math.max(worst, gap(p, last));
      last = { ...p };
    });
  }
  assert.ok(worst < .25, "never jumps: " + worst);
  Object.assign(ann.move, { x: 0, z: 0 });
  run(1.5);
  assert.ok(gap(ann.walker.p, real(ann).p) < .03, JSON.stringify([ann.walker.p, real(ann).p]));
});

test("friends see each other move smoothly", () => {
  const { join, run, real } = network(), ann = join("Ann"), bo = join("Bo");
  run(1);
  const seen = ann.voyage.riders.find((r) => r.player.id === bo.player.id);
  assert.equal(seen.player.name, "Bo");
  bo.move.x = 1;
  run(.3);
  const steps = [];
  let last = seen.walker.p.x;
  run(.4, () => { steps.push(seen.walker.p.x - last); last = seen.walker.p.x; });
  assert.ok(steps.every((s) => s > .02 && s < .08), steps.map((s) => s.toFixed(3)).join());
  bo.move.x = 0;
  run(1);
  assert.ok(gap(seen.walker.p, real(bo).p) < 1e-3);
  assert.ok(ann.sent < 10, "says little while standing still: " + ann.sent);
});

test("everything aboard ends up as it is on the server", () => {
  const { host, join, run, ship } = network(), ann = join("Ann"), bo = join("Bo");
  bo.move.z = 1;
  run(20);
  bo.move.z = 0;
  for (const command of [{ do: "sit", seat: "driver" }, { do: "cabLight", to: "Red" }, { do: "cruise", speed: 3 }]) ann.mirror.send(command);
  run(5);
  assert.equal(ann.voyage.craft.seats.seat(ann.player.id), "driver");
  // Hold the world still, so that both show the same moment.
  for (const me of [ann, bo]) me.mirror.send({ do: "attend", to: "pause" });
  run(1);
  assert.ok(host.world.paused && ann.world.paused);
  for (const me of [ann, bo]) for (let i = 0; i < 60; i++) me.mirror.play(tick);
  const near = (a, b, at = "") => {
    if (typeof a === "number" && typeof b === "number") return assert.ok(Math.abs(a - b) < 2e-2, `${at}: ${a} is not ${b}`);
    if (typeof a !== "object" || !a || !b) return assert.equal(a ?? undefined, b ?? undefined, at);
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), at);
    for (const k of Object.keys(a)) near(a[k], b[k], at + "/" + k);
  };
  const flat = (v) => JSON.parse(JSON.stringify(v));
  for (const me of [ann, bo]) {
    const [there, here] = [record(host.world), record(me.world)].map(flat);
    for (const r of [there, here]) {
      delete r.savedAt;
      r.players.sort((a, b) => a.id.localeCompare(b.id));
      delete r.vehicles[0].snow; // Footprints and doorways, checked below.
      delete r.world.weather.strike;
    }
    near(there, here);
    const [far, close] = [live(host.world), live(me.world)].map(flat);
    for (const l of [far, close]) {
      l.players.sort((a, b) => a.id.localeCompare(b.id));
      delete l.band; // Radio carries on in the present.
      for (const p of l.players) delete p.move;
      for (const v of l.vehicles) { delete v.monitors.time; delete v.doors; }
    }
    near(far, close);
    assert.equal(me.voyage.journey.state, ship.journey.state);
    near(flat(ship.journey.bus), flat(me.voyage.journey.bus));
    near(flat(ship.craft.doors.leaves.map((d) => [d.name, d.mode, d.manualOpen])), flat(me.voyage.craft.doors.leaves.map((d) => [d.name, d.mode, d.manualOpen])));
    const depths = (v) => v.craft.snow.deposits.map((d) => d.depth);
    near(flat(depths(ship)), flat(depths(me.voyage)));
  }
});

test("a new layout arrives, and events come once", () => {
  const { join, run } = network(), ann = join("Ann"), bo = join("Bo");
  run(1);
  ann.mirror.send({ do: "layout", plan: camperVan() });
  run(1);
  assert.deepEqual([ann.rebuilt, bo.rebuilt], [1, 1]);
  assert.deepEqual(bo.voyage.craft.structure.plan, ann.voyage.craft.structure.plan);
  assert.equal(bo.voyage.craft.structure.plan.levels, camperVan().levels);
  ann.events.length = bo.events.length = 0;
  ann.mirror.send({ do: "holdFire", on: true });
  run(2);
  for (const me of [ann, bo]) assert.equal(me.events.filter((e) => e.is === "notice" && e.about === "crew").length, 1);
});

test("a hidden page catches up without replaying what it missed", () => {
  const { join, run, real } = network(), ann = join("Ann"), bo = join("Bo");
  run(1);
  ann.asleep = true;
  bo.move.z = 1;
  run(20);
  bo.move.z = 0;
  run(5);
  ann.asleep = false;
  const start = performance.now();
  run(1);
  assert.ok(performance.now() - start < 3000);
  assert.ok(gap(ann.voyage.riders.find((r) => r.player === ann.world.players.find((p) => p.id === "p2")).walker.p, real(bo).p) < 1e-3);
  assert.ok(ann.events.length < 200);
});

test("coming back puts a player where the server kept them", () => {
  const { join, run, real } = network(), ann = join("Ann"), bo = join("Bo");
  run(1);
  ann.link.gone();
  run(25);
  assert.deepEqual(bo.voyage.riders.map((r) => r.player.id), ["p2"]);
  assert.deepEqual(bo.voyage.resting.map((r) => r.player.id), ["p1"]);
  const again = join("Ann", ann.token);
  run(1);
  assert.equal(again.player.id, "p1");
  assert.deepEqual(bo.voyage.riders.map((r) => r.player.id).sort(), ["p1", "p2"]);
  assert.ok(gap(again.walker.p, real(again).p) < 1e-3);
  // The same page can also take up a fresh copy of the world.
  again.mirror.welcome({ ...JSON.parse(JSON.stringify(record(bo.world))), live: JSON.parse(JSON.stringify(live(bo.world))) });
  assert.deepEqual(again.voyage.riders.length, 2);
});
