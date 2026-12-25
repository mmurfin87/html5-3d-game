import test from "node:test";
import assert from "node:assert/strict";
import { Host } from "../server/host.ts";
import { perform } from "../src/commands.ts";
import { enemyDefaults } from "../src/enemySettings.ts";
import { amend, protocolVersion, readCommand, reasons } from "../src/protocol.ts";
import { Structure, Walker, homeship } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { developerKey, network, tick } from "./support/network.mjs";

const key = "correct horse";
// A browser that only keeps what the server says.
function visitor(host, name, from) {
  const me = { answers: [], n: 0, closed: undefined };
  const link = host.connect({
    send(text) {
      const m = JSON.parse(text);
      if (m.t === "welcome") Object.assign(me, { id: m.you, token: m.token, state: m.state });
      if (m.t === "tick") me.state = amend(me.state, m.change);
      if (m.t === "developer") me.answers.push(m);
    },
    close: (code, reason) => { me.closed = [code, reason]; },
  }, false, from);
  Object.assign(me, link, {
    do: (command) => link.receive(JSON.stringify({ t: "do", n: ++me.n, command })),
    unlock: (password) => { link.receive(JSON.stringify({ t: "developer", key: password })); return me.answers.at(-1); },
  });
  link.receive(JSON.stringify({ t: "hello", version: protocolVersion, key, name, token: me.token }));
  return me;
}
function run(host, seconds) {
  for (let i = 1; i <= Math.round(seconds * 60); i++) {
    host.tick(tick);
    if (i % 3 === 0) host.broadcast();
  }
  host.broadcast();
}
const consoles = [
  { do: "enemyKind", kind: "skitters", enabled: true, size: 3 }, { do: "spawn", kind: "zombies", one: false }, { do: "climateRate", rate: 10 },
  { do: "instrument", id: "scanner", on: false }, { do: "freePower", on: true }, { do: "stormSetting", key: "rain", value: 2 },
  { do: "storm", kind: "Blizzard", x: 0, y: 0 }, { do: "snowfall" }, { do: "season", time: 600 }, { do: "lightning", x: 20, y: -4.4, z: 5, target: "Ground" },
];
// What those leave behind them.
function marks(world) {
  const [{ journey, outdoors }] = world.voyages, { weather } = world;
  return { skitters: outdoors.settings.skitters, rate: world.climateRate, scanner: journey.healthy.scanner, power: journey.infinitePower,
    rain: weather.tuning.rain, powder: weather.powderTicks > 0, struck: weather.strike.time >= 0 };
}
const untouched = { skitters: { enabled: false, size: 7 }, rate: 1, scanner: true, power: false, rain: 1, powder: false, struck: false };

test("a new world has enemies on, and only zombies in groups of 7", () => {
  const host = new Host({ key }), [{ outdoors }] = host.world.voyages;
  assert.ok(outdoors.on);
  assert.deepEqual(outdoors.settings, enemyDefaults());
  assert.deepEqual(outdoors.settings, { zombies: { enabled: true, size: 7 }, skitters: { enabled: false, size: 7 }, eagles: { enabled: false, size: 3 } });
  const ann = visitor(host, "Ann");
  run(host, 30);
  assert.ok(outdoors.horde.count("zombies") > 0);
  assert.deepEqual([outdoors.horde.count("skitters"), outdoors.flock.eagles.members.length], [0, 0]);
  assert.deepEqual(ann.state.live.vehicles[0].enemies, enemyDefaults());
});

test("only the developer password opens the consoles", () => {
  const host = new Host({ key, developerKey }), ann = visitor(host, "Ann"), bo = visitor(host, "Bo");
  host.world.weather.seek(0, 14, 0); // No weather of its own.
  for (const command of consoles) ann.do(command);
  assert.deepEqual(marks(host.world), untouched, "nothing happens for a stranger");
  assert.deepEqual(ann.unlock("battery stapler"), { t: "developer", ok: false, why: "That developer password is not right." });
  for (const command of consoles) ann.do(command);
  assert.deepEqual(marks(host.world), untouched);
  assert.deepEqual(ann.unlock(developerKey), { t: "developer", ok: true });
  const before = host.world.voyages[0].outdoors.horde.count("zombies");
  for (const command of consoles) ann.do(command);
  assert.deepEqual(marks(host.world), { skitters: { enabled: true, size: 3 }, rate: 10, scanner: false, power: true, rain: 2, powder: true, struck: true });
  assert.ok(host.world.voyages[0].outdoors.horde.count("zombies") > before);
  // The password was one player's, not everyone's.
  bo.do({ do: "freePower", on: false });
  assert.ok(host.world.voyages[0].journey.infinitePower);
  assert.equal(ann.closed ?? bo.closed, undefined);
  run(host, .2);
  // Everyone is shown what was set.
  const { enemies, faults, freePower } = bo.state.live.vehicles[0];
  assert.deepEqual([enemies.skitters, faults, freePower, bo.state.live.climateRate], [{ enabled: true, size: 3 }, ["scanner"], true, 10]);
  for (const nonsense of [{ t: "developer" }, { t: "developer", key: 7 }, { t: "developer", key: "x".repeat(300) }]) {
    const cy = visitor(host, "Cy");
    cy.receive(JSON.stringify(nonsense));
    assert.deepEqual(cy.closed, [reasons.protocol, "protocol"]);
  }
});

test("a seeded storm starts a stopped climate, and scrubbing clears it", () => {
  const host = new Host({ key, developerKey }), ann = visitor(host, "Ann"), { world } = host;
  ann.unlock(developerKey);
  world.weather.seek(0, 14, 0);
  ann.do({ do: "climateRate", rate: 0 });
  const cells = world.weather.cells.length;
  ann.do({ do: "storm", kind: "Tornado", x: 500, y: 1000 });
  assert.deepEqual([world.weather.cells.length - cells, world.climateRate], [1, 1]);
  ann.do({ do: "season", time: 1800 });
  assert.equal(Math.floor(world.weather.climateTime), 1800);
  for (const bad of [{ do: "season", time: -1 }, { do: "season", time: 4800 }, { do: "climateRate", rate: 5 }, { do: "stormSetting", key: "seed", value: 2 },
    { do: "storm", kind: "Locusts", x: 0, y: 0 }, { do: "enemyKind", kind: "wolves", enabled: true }, { do: "instrument", id: "toaster", on: false },
    { do: "lightning", x: 900, y: 0, z: 0, target: "Ground" }, { do: "lightning", x: 0, y: 0, z: 0, target: "Zombie", victim: 12345 }]) ann.do(bad);
  assert.deepEqual([Math.floor(world.weather.climateTime), world.climateRate, world.weather.tuning.seed, world.weather.strike.time], [1800, 1, undefined, -1]);
  ann.do({ do: "stormSetting", key: "size", value: 99 });
  ann.do({ do: "enemyKind", kind: "zombies", size: 999 });
  assert.deepEqual([world.weather.tuning.size, world.voyages[0].outdoors.settings.zombies.size], [2, 7]);
  assert.equal(ann.closed, undefined);
});

test("a server without a developer password lets nobody use the consoles", () => {
  const host = new Host({ key }), ann = visitor(host, "Ann");
  assert.deepEqual(ann.unlock(key), { t: "developer", ok: false, why: "This server has no developer password." });
  ann.do({ do: "freePower", on: true });
  assert.ok(!host.world.voyages[0].journey.infinitePower);
});

test("wrong developer passwords run out for an address, and come back slowly", () => {
  const host = new Host({ key, developerKey }), ann = visitor(host, "Ann", "203.0.113.5"), bo = visitor(host, "Bo", "203.0.113.5"), cy = visitor(host, "Cy", "198.51.100.7");
  for (let i = 0; i < 5; i++) assert.equal((i % 2 ? ann : bo).unlock("guess number " + i).why, "That developer password is not right.");
  // Not even the right one, or guessing on would pay.
  for (const me of [ann, bo]) assert.deepEqual(me.unlock(developerKey), { t: "developer", ok: false, why: "Too many wrong passwords. Wait a minute, then try again." });
  assert.ok(cy.unlock(developerKey).ok, "someone elsewhere is not held up");
  run(host, 61);
  assert.ok(ann.unlock(developerKey).ok);
  assert.ok(ann.unlock("anything").ok, "already in");
});

test("a developer who leaves has to give the password again, and the climate goes back to its pace", () => {
  const host = new Host({ key, developerKey }), ann = visitor(host, "Ann"), bo = visitor(host, "Bo");
  ann.unlock(developerKey);
  ann.do({ do: "climateRate", rate: 60 });
  ann.do({ do: "enemyKind", kind: "eagles", enabled: true, size: 2 });
  ann.gone();
  assert.equal(host.world.climateRate, 1);
  run(host, 1);
  // The same player, on a new connection.
  const again = host.connect({ send: (text) => { const m = JSON.parse(text); if (m.t === "welcome") again.id = m.you; }, close() {} });
  again.receive(JSON.stringify({ t: "hello", version: protocolVersion, key, name: "Ann", token: ann.token }));
  assert.equal(again.id, ann.id);
  again.receive(JSON.stringify({ t: "do", n: 1, command: { do: "freePower", on: true } }));
  assert.ok(!host.world.voyages[0].journey.infinitePower);
  // What they set stays, and the server keeps it for next time.
  const stored = JSON.parse(JSON.stringify(host.store()));
  assert.deepEqual(stored.groups.eagles, { enabled: true, size: 2 });
  const next = new Host({ key, developerKey }, stored);
  assert.deepEqual(next.world.voyages[0].outdoors.settings, { ...enemyDefaults(), eagles: { enabled: true, size: 2 } });
  assert.equal(bo.closed, undefined);
});

test("a world from before the kinds of enemy were kept takes up the new ones, turned on", () => {
  const host = new Host({ key });
  visitor(host, "Ann").do({ do: "enemies", on: false });
  const stored = JSON.parse(JSON.stringify(host.store()));
  assert.equal(new Host({ key }, stored).world.voyages[0].outdoors.on, false, "off stays off");
  delete stored.groups;
  const old = new Host({ key }, stored), { outdoors } = old.world.voyages[0];
  assert.ok(outdoors.on);
  assert.deepEqual(outdoors.settings, enemyDefaults());
});

test("a developer's browser shows what they set once the server has done it, and so does everyone's", () => {
  const { host, join, run, ship } = network(), ann = join("Ann"), bo = join("Bo");
  run(.5);
  ann.link.receive(JSON.stringify({ t: "developer", key: developerKey }));
  assert.deepEqual(ann.developer, { t: "developer", ok: true });
  for (const command of [{ do: "enemies", on: true }, { do: "enemyKind", kind: "skitters", enabled: false }, { do: "enemyKind", kind: "zombies", size: 4 },
    { do: "instrument", id: "probe", on: false }, { do: "freePower", on: true }, { do: "climateRate", rate: 10 }, { do: "stormSetting", key: "snow", value: 1.5 }])
    ann.mirror.send(command);
  // Nothing changes here until the server says so.
  assert.deepEqual([ann.voyage.outdoors.settings.zombies.size, ann.voyage.journey.infinitePower, ann.world.climateRate], [15, false, 1]);
  bo.mirror.send({ do: "freePower", on: false });
  run(1);
  for (const me of [ann, bo]) {
    const { journey, outdoors } = me.voyage;
    assert.deepEqual(outdoors.settings, ship.outdoors.settings);
    assert.deepEqual([outdoors.settings.skitters.enabled, outdoors.settings.zombies.size], [false, 4]);
    assert.deepEqual([journey.healthy.probe, journey.healthy.scanner, journey.infinitePower, me.world.climateRate, me.world.weather.tuning.snow], [false, true, true, 10, 1.5]);
  }
  assert.ok(ship.journey.infinitePower && !ship.journey.healthy.probe);
  // A snowfall asked for from one browser lies the same on every copy.
  ann.mirror.send({ do: "snowfall" });
  run(4);
  const depth = (voyage) => voyage.craft.snow.deposits.at(-1).depth;
  assert.ok(depth(ship) > .05, "it snowed: " + depth(ship));
  for (const me of [ann, bo]) assert.ok(Math.abs(depth(me.voyage) - depth(ship)) < .01, `${depth(me.voyage)} is not ${depth(ship)}`);
  assert.ok(host.world.weather.powderTicks < 20);
});

test("a game alone lets its player use the consoles, and nobody without them", () => {
  const world = new World(), voyage = world.launch(new Vehicle(new Structure(homeship())), { mapped: false, enemies: { settings: enemyDefaults(), on: true } });
  const player = world.join("Ann"), rider = voyage.board(player, new Walker(voyage.berth, voyage.craft));
  const body = { player, walker: rider.walker, arms: voyage.arsenal.arms(rider), journey: voyage.journey, ship: voyage, world,
    navigator: { go() {}, clear() {} }, company: voyage.household.company, yard: { aboard: voyage.aboard, rebuild() {} } };
  world.weather.seek(0, 14, 0);
  for (const command of consoles) perform(body, readCommand(command));
  assert.deepEqual(marks(world), untouched);
  for (const command of consoles) perform({ ...body, lab: { world, voyage } }, readCommand(command));
  assert.deepEqual(marks(world), { skitters: { enabled: true, size: 3 }, rate: 10, scanner: false, power: true, rain: 2, powder: true, struck: true });
  assert.ok(voyage.outdoors.horde.count("zombies") > 0);
});
