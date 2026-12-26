import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { Host, rounded } from "../server/host.ts";
import { live } from "../src/live.ts";
import { record } from "../src/records.ts";
import { amend, protocolVersion, reasons } from "../src/protocol.ts";
import { hear } from "../src/snowNews.ts";

const key = "correct horse", tick = 1 / 60;
const hello = (name, token, more) => ({ t: "hello", version: protocolVersion, key, name, token, ...more });
// What a browser does with each message.
function follow(me, m) {
  me.log.push(m);
  if (m.t === "welcome") Object.assign(me, { id: m.you, token: m.token, state: m.state });
  if (m.t === "tick") {
    me.state = amend(me.state, m.change);
    m.snow?.forEach((news, i) => { if (news) hear(me.state.vehicles[i].snow, news); });
    me.done = m.done;
    me.events.push(...m.events);
  }
}
function visitor(host, first) {
  const me = { log: [], events: [], n: 0, closed: undefined };
  const link = host.connect({ send: (text) => follow(me, JSON.parse(text)), close: (code, reason) => { me.closed = [code, reason]; } });
  Object.assign(me, link, { do: (command) => link.receive(JSON.stringify({ t: "do", n: ++me.n, command })), say: (m) => link.receive(typeof m === "string" ? m : JSON.stringify(m)) });
  if (first) me.say(first);
  return me;
}
function run(host, seconds) {
  for (let i = 1; i <= Math.round(seconds * 60); i++) {
    host.tick(tick);
    if (i % 3 === 0) host.broadcast();
  }
  host.broadcast();
}
const spot = (me, id = me.id) => me.state.players.find((p) => p.id === id);
const truth = (host) => host.world.voyages[0];

test("two friends see each other aboard one moving homeship", () => {
  const host = new Host({ key });
  assert.ok(host.world.stopped);
  const ann = visitor(host, hello("Ann")), bo = visitor(host, hello("  Bo\n\u0007 "));
  run(host, 1);
  assert.deepEqual(ann.state.players.map((p) => [p.id, p.name]), [["p1", "Ann"], ["p2", "Bo"]]);
  bo.do({ do: "move", x: 0, z: 1, held: false, run: false, effort: 1, dig: false });
  const { z } = spot(ann, "p2").at;
  run(host, 1);
  assert.notEqual(spot(ann, "p2").at.z, z);
  assert.ok(ann.state.vehicles[0].journey.distance > 5);
  assert.deepEqual(ann.state, bo.state);
  assert.ok(Math.abs(ann.state.vehicles[0].journey.distance - truth(host).journey.distance) < 1e-3);
  assert.deepEqual([ann.done, bo.done], [0, 1]);
  assert.ok(!JSON.stringify(ann.log).includes(bo.token), "nobody sees another's token");
});

test("staying up to date takes little traffic", () => {
  const host = new Host({ key }), ann = visitor(host, hello("Ann"));
  run(host, 5);
  const sent = ann.log.filter((m) => m.t === "tick").reduce((sum, m) => sum + JSON.stringify(m).length, 0) / 5;
  assert.ok(sent < 150_000, Math.round(sent / 1000) + " kB per second");
});

test("what is sent is what JSON would keep of it, with numbers to four places", () => {
  const viaText = (v) => JSON.parse(JSON.stringify(v, (_, n) => typeof n === "number" ? Math.round(n * 1e4) / 1e4 : n));
  const odd = { a: 1.23456789, b: -.00001, c: [1, undefined, () => 1, NaN, Infinity, null, "x", true, [2.00004, { z: -3.99996 }]], d: undefined, e: () => 1,
    f: { g: new Date(0), h: new Float32Array([1.5, 2.25]), i: new Map([[1, 2]]) }, 10: "ten", 2: "two", j: null, k: Object.create(null), l: "" };
  assert.deepEqual(rounded(odd), viaText(odd));
  assert.equal(JSON.stringify(rounded(odd)), JSON.stringify(viaText(odd)), "in the same order");
  assert.ok(Object.is(rounded(-.00001), 0), "nothing is left of a number too small to send");
  // A world with zombies about, as every broadcast copies it.
  const host = new Host({ key, developerKey: "battery staple" }), ann = visitor(host, hello("Ann", undefined, { developer: "battery staple" }));
  run(host, 1);
  ann.do({ do: "enemies", on: true });
  run(host, 1);
  truth(host).outdoors.horde.spawnGroup({ x: 0, z: 25, heading: 0, count: 20 });
  run(host, 2);
  const { savedAt: _, ...rest } = record(host.world, undefined, false), state = { ...rest, live: live(host.world) };
  assert.ok(Object.keys(state.live.vehicles[0].menace.zombies.movements).length >= 20);
  assert.equal(JSON.stringify(rounded(state)), JSON.stringify(viaText(state)));
});

test("only those with the password get in", () => {
  const host = new Host({ key, most: 2 });
  for (const [first, reason] of [[hello("Ann", undefined, { key: "wrong" }), "key"], [hello("Ann", undefined, { key: undefined }), "key"], [hello("Ann", undefined, { version: 0 }), "version"],
    [hello(" \u200b"), "protocol"], ["{", "protocol"], ["null", "protocol"], [{ t: "do", n: 1, command: { do: "stop" } }, "protocol"]]) {
    const me = visitor(host, first);
    assert.deepEqual([me.closed, me.log], [[reasons[reason], reason], []]);
  }
  visitor(host, hello("Ann"));
  visitor(host, hello("Bo"));
  assert.deepEqual(visitor(host, hello("Cy")).closed, [reasons.full, "full"]);
  assert.equal(host.world.players.length, 2);
});

test("a browser that talks nonsense is cut off", () => {
  const host = new Host({ key });
  for (const nonsense of ["{", { t: "do", n: 1, command: { do: "fly" } }, { t: "do", n: "1", command: { do: "stop" } }, hello("Again")]) {
    const me = visitor(host, hello("Ann"));
    me.say(nonsense);
    assert.deepEqual(me.closed, [reasons.protocol, "protocol"]);
  }
  const flood = visitor(host, hello("Bo"));
  for (let i = 0; i < 1000; i++) flood.do({ do: "resist" });
  assert.deepEqual(flood.closed, [reasons.protocol, "protocol"]);
  // Twice the pace of a real browser is fine.
  const busy = visitor(host, hello("Cy"));
  for (let i = 0; i < 600; i++) {
    for (let k = 0; k < 4; k++) busy.do({ do: "resist" });
    host.tick(tick);
  }
  assert.equal(busy.closed, undefined);
});

test("the ship waits for a dropped connection, then goes on without them, and they come back aboard", () => {
  const host = new Host({ key, patience: 5 }), ann = visitor(host, hello("Ann")), bo = visitor(host, hello("Bo")), ship = truth(host);
  Object.assign(ship.riders[1].walker.p, { deck: -2, x: 20, z: 0 });
  run(host, 1);
  const parked = ship.journey.distance;
  assert.deepEqual(ann.events.filter((e) => e.is === "overboard"), [{ is: "overboard", vehicle: "v1", missing: ["p2"] }]);
  bo.gone();
  run(host, 4);
  assert.equal(ship.riders.length, 2, "still there for a moment");
  run(host, 2);
  assert.deepEqual([ship.riders.length, spot(ann, "p2").away], [1, true]);
  Object.assign(ship.riders[0].walker.p, { deck: 0, x: -2, z: -8.5 });
  ann.do({ do: "pilot", on: true });
  run(host, 4);
  assert.ok(ship.journey.distance > parked + 5);
  const back = visitor(host, hello("Bo", bo.token));
  assert.deepEqual([back.id, spot(back).at, spot(back).away, host.world.players.length], ["p2", ship.berth, undefined, 2]);
  run(host, 1);
  assert.deepEqual(ann.state, back.state);
});

test("a quick reconnection carries on in the same place, and takes over from the old one", () => {
  const host = new Host({ key }), ann = visitor(host, hello("Ann"));
  ann.do({ do: "move", x: 0, z: 1, held: false, run: false, effort: 1, dig: false });
  run(host, 1);
  const { at } = spot(ann);
  const again = visitor(host, hello("Ann", ann.token));
  assert.deepEqual([ann.closed, again.id, spot(again).at, host.connected], [[reasons.replaced, "replaced"], "p1", at, 1]);
  ann.do({ do: "pace", fast: true });
  ann.gone();
  run(host, 1);
  assert.deepEqual([host.world.fast, host.connected], [false, 1], "the old one has no say");
  assert.deepEqual(spot(again).at, at, "and nobody is left walking");
  assert.notEqual(visitor(host, hello("Ann", "made up")).id, "p1");
});

test("nothing a player sends can leave a world that will not load again", () => {
  const host = new Host({ key }), ann = visitor(host, hello("Ann")), { walker } = truth(host).riders[0];
  Object.assign(walker.p, { deck: 0, x: -.5, z: -7.9 });
  for (const command of [{ do: "destination", road: 0, at: 1e9 }, { do: "destination", road: 1, at: 5 }, { do: "destination", road: 0, at: -1 }, { do: "cruise", speed: 1e9 },
    { do: "sit", seat: "driver" }, { do: "steer", throttle: 1e9, steering: -1e9 }, { do: "layout", plan: { "0,0,0": "lava" } }]) {
    ann.do(command);
    run(host, .5);
    new Host({ key }, JSON.parse(JSON.stringify(host.store())));
  }
  assert.equal(ann.closed, undefined);
  host.world.clock.day = -1;
  assert.throws(() => host.store(), "a damaged world never replaces a good file");
});

test("someone who drops out at the wheel lets go of it", () => {
  const host = new Host({ key, patience: 1 }), ann = visitor(host, hello("Ann")), { journey, craft } = truth(host);
  ann.do({ do: "sit", seat: "driver" });
  ann.do({ do: "steer", throttle: 1, steering: 0 });
  run(host, 1);
  assert.ok(journey.throttle === 1 && journey.speed > 0);
  assert.equal(ann.state.live.vehicles[0].seats.find(([, seat]) => seat === "driver")?.[0], "p1");
  ann.gone();
  assert.equal(journey.throttle, 0);
  run(host, 2);
  assert.equal(craft.seats.occupant("driver"), undefined);
});

test("the world stops when nobody is there, and a new server carries on from what it stored", () => {
  const host = new Host({ key, patience: 1 }), ann = visitor(host, hello("Ann")), bo = visitor(host, hello("Bo"));
  run(host, 3);
  ann.gone();
  bo.gone();
  run(host, 2);
  assert.ok(host.world.stopped);
  const { distance } = truth(host).journey, { hour } = host.world.clock;
  run(host, 5);
  assert.deepEqual([truth(host).journey.distance, host.world.clock.hour], [distance, hour]);
  const stored = JSON.parse(JSON.stringify(host.store()));
  assert.ok(!JSON.stringify(stored).includes(ann.token));
  const next = new Host({ key }, stored);
  assert.ok(next.world.stopped);
  const back = visitor(next, hello("Ann", ann.token));
  assert.equal(back.id, "p1");
  assert.ok(Math.abs(back.state.vehicles[0].journey.distance - distance) < 1e-3);
  run(next, 2);
  assert.ok(truth(next).journey.distance > distance);
  // Even from a store made while people were playing.
  const crashed = new Host({ key }, JSON.parse(JSON.stringify(next.store())));
  assert.ok(crashed.world.stopped);
  assert.equal(visitor(crashed, hello("Bo", bo.token)).id, "p2");
});

test("the server runs by itself, keeps its world in a file and picks it up again", { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "homeship-")), file = join(dir, "world.json");
  const running = [];
  async function start(env = {}) {
    const server = spawn(process.execPath, ["server/main.ts"], { env: { ...process.env, HOMESHIP_KEY: key, HOMESHIP_WORLD: file, PORT: "0", ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    running.push(server);
    const exit = once(server, "exit").then(([code]) => code);
    const port = await new Promise((resolve) => {
      for (const s of [server.stdout, server.stderr]) s.on("data", (d) => { out += d; const m = /Listening on port (\d+)/.exec(out); if (m) resolve(Number(m[1])); });
      void exit.then(() => resolve(undefined));
    });
    return { port, exit, said: () => out, stop() { server.kill("SIGTERM"); return exit; } };
  }
  async function browser(port, name, token) {
    const socket = new WebSocket(`ws://localhost:${port}`), me = { log: [], events: [], socket };
    const closed = once(socket, "close").then(([code]) => code);
    await once(socket, "open");
    const until = (done) => new Promise((resolve) => {
      const look = () => { if (done(me)) { socket.off("message", look); resolve(me); } };
      socket.on("message", look);
      look();
    });
    socket.on("message", (text) => follow(me, JSON.parse(text)));
    socket.send(JSON.stringify(hello(name, token)));
    return Object.assign(me, { closed, until, do: (command) => socket.send(JSON.stringify({ t: "do", n: 1, command })) });
  }
  try {
    const refused = await start({ HOMESHIP_KEY: "short" });
    assert.deepEqual([refused.port, await refused.exit], [undefined, 1]);
    const first = await start();
    assert.equal(await (await fetch(`http://localhost:${first.port}/health`)).text(), "ok\n");
    assert.equal((await fetch(`http://localhost:${first.port}/data/world.json`)).status, 404);
    const [ann, bo] = await Promise.all([browser(first.port, "Ann"), browser(first.port, "Bo")]);
    await ann.until((me) => me.state?.players.length === 2 && me.state.vehicles[0].journey.distance > 3);
    bo.do({ do: "pace", fast: true });
    await ann.until((me) => me.state.world.fast);
    assert.equal(await first.stop(), 0);
    await Promise.all([ann.closed, bo.closed]);
    const { distance } = JSON.parse(await readFile(file, "utf8")).save.vehicles[0].journey;
    assert.ok(distance > 3);
    const second = await start(), again = await browser(second.port, "Ann", ann.token);
    await again.until((me) => me.state?.vehicles[0].journey.distance > distance);
    assert.equal(again.id, ann.id);
    assert.equal(await second.stop(), 0);
    // A damaged file stops the server instead of being replaced.
    await writeFile(file, "{");
    const third = await start();
    assert.deepEqual([third.port, await third.exit, await readFile(file, "utf8")], [undefined, 1, "{"]);
    await rm(file);
    const fourth = await start();
    assert.deepEqual([fourth.port, await fourth.exit], [undefined, 1], "the copy beside it means one is missing");
    assert.match(fourth.said(), /world\.json\.bak/);
  } finally {
    for (const server of running) if (server.exitCode === null) server.kill("SIGKILL");
    await rm(dir, { recursive: true, force: true });
  }
});
