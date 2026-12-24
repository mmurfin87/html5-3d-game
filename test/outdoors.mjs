import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { enemyDefaults } from "../src/enemySettings.ts";
import { GroundTracks } from "../src/groundTracks.ts";
import { truckGuns } from "../src/gunSites.ts";
import { eyeScale } from "../src/model.ts";
import { Obstacles } from "../src/obstacles.ts";
import { Structure, Walker, homeship } from "../src/ship.ts";
import { requiredPresses } from "../src/struggle.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { perform } from "../src/commands.ts";

const tick = 1 / 60;
// A parked homeship with two players aboard, and only the enemies a test puts there.
function aboard(settings = enemyDefaults()) {
  const world = new World(), craft = new Vehicle(new Structure(homeship()));
  const voyage = world.launch(craft, { mapped: false, obstacles: new Obstacles(), tracks: new GroundTracks(), enemies: { settings, on: false } });
  world.weather.seed = 7;
  world.weather.cells.length = 0;
  const { household, outdoors, battery, arsenal, journey } = voyage;
  for (const m of household.crew.members) m.down = 1e9; // Leave it to the players.
  const [ann, bo] = ["Ann", "Bo"].map((name) => {
    const me = world.join(name), walker = new Walker({ x: 0, z: -7, deck: 0 }, craft), arms = arsenal.arms(voyage.board(me, walker));
    return { me, walker, send: (command) => perform({ player: me, walker, arms, journey, world, company: household.company,
      ship: voyage, navigator: { go() {}, clear() {} }, yard: { aboard: voyage.aboard, rebuild(plan) { voyage.install(plan); } } }, command) };
  });
  const run = (seconds, until) => {
    const events = [];
    for (let i = 0; i < Math.round(seconds * 60) && !until?.(); i++) events.push(...world.step(tick));
    return events;
  };
  return { world, craft, voyage, outdoors, horde: outdoors.horde, flock: outdoors.flock, battery, arsenal, ann, bo, run,
    // Turn enemies on, but have none turn up by themselves.
    unleash(...groups) {
      settings.zombies.enabled = settings.skitters.enabled = true;
      settings.eagles.enabled = false;
      outdoors.enable(true);
      outdoors.horde.voices.length = 0;
      for (const group of groups) outdoors.horde.spawnGroup({ count: 1, heading: 0, ...group });
      return outdoors.horde.voices;
    } };
}
const stand = (p, site) => Object.assign(p.walker.p, { deck: site.deck, x: site.x - Math.sign(site.x) * .8, z: site.z + (site.z < -10 ? .8 : 0) });

test("enemies come for the ship with no browser, and stop with the world", () => {
  const f = aboard();
  assert.equal(typeof document, "undefined");
  f.run(1);
  assert.equal(f.horde.voices.length, 0, "none unless they are on");
  f.outdoors.enable(true);
  const seen = JSON.stringify(f.horde.voices.map((a) => [a.x, a.z]));
  assert.ok(f.horde.voices.length && f.flock.eagles.live.length);
  f.run(1);
  const at = () => JSON.stringify([f.horde.voices.map((a) => [a.x, a.z]), f.flock.eagles.members.map((e) => e.p), f.flock.time]);
  const moved = at();
  assert.ok(!moved.includes(seen));
  for (const p of f.world.players) p.controls.attention = "pause";
  assert.deepEqual(f.run(1), []);
  assert.equal(at(), moved);
  for (const p of f.world.players) p.controls.attention = "ship";
  f.outdoors.enable(false);
  assert.equal(f.horde.voices.length + f.flock.eagles.live.length, 0);
});

test("two players fire two guns at once, each on their own trigger", () => {
  const f = aboard(), { ann, bo, battery } = f, [a, b] = [1, 3].map((i) => battery.stations[i]);
  for (const [who, s] of [[ann, a], [bo, b]]) {
    stand(who, s.site);
    who.send({ do: "sit", seat: s.seat });
    assert.equal(battery.held(who.me), s);
  }
  ann.send({ do: "aim", yaw: .4, pitch: .2, auto: false });
  assert.deepEqual([a.aim.y, a.aim.x, b.aim.y, b.aim.x], [.4, .2, 0, 0]);
  ann.send({ do: "trigger", held: true });
  let events = f.run(.5).filter((e) => e.is === "fired");
  assert.ok(events.length >= 4 && events.every((e) => e.gun === a.index));
  assert.ok(a.weapon.rounds < 120 && b.weapon.rounds === 120);
  assert.equal(battery.shots.filter((s) => s.live).length, events.length);
  bo.send({ do: "trigger", held: true });
  ann.send({ do: "trigger", held: false });
  events = f.run(.5).filter((e) => e.is === "fired");
  assert.ok(events.length >= 4 && events.every((e) => e.gun === b.index));
});

test("flak bursts are reported where they go off", () => {
  const f = aboard(), { ann, battery } = f, s = battery.stations.find((s) => s.weapon.aa === "flak");
  Object.assign(ann.walker.p, { deck: 3, x: 0, z: -7 });
  ann.send({ do: "sit", seat: s.seat });
  ann.send({ do: "trigger", held: true });
  f.run(tick);
  ann.send({ do: "trigger", held: false });
  const [burst] = f.run(1).filter((e) => e.is === "blast");
  assert.equal(burst.by, "flak");
  const range = new Vector3().copy(burst.at).distanceTo(s.post.origin);
  assert.ok(range > 40 && range < 45, "at the end of its range: " + range);
});

test("each player carries and fires their own weapon, and grenades say whose they were", () => {
  const f = aboard(), { ann, bo } = f;
  ann.send({ do: "draw", weapon: "shotgun" });
  bo.send({ do: "draw", weapon: "rifle" });
  ann.send({ do: "trigger", held: true });
  bo.send({ do: "trigger", held: true });
  const shots = f.run(.5).filter((e) => e.is === "shot");
  assert.equal(shots.filter((e) => e.who === ann.me.id && e.weapon === "shotgun").length, 1);
  assert.ok(shots.filter((e) => e.who === bo.me.id && e.weapon === "rifle").length > 3);
  assert.deepEqual([ann.me.loadout.ammo.shells, ann.me.loadout.ammo.rifle], [5, 30]);
  bo.send({ do: "trigger", held: false });
  bo.send({ do: "launch" });
  assert.equal(f.arsenal.rounds[0].by, bo.me.id);
  const events = f.run(4);
  assert.equal(events.filter((e) => e.is === "shot" && e.weapon === "grenade" && e.who === bo.me.id).length, 1);
  assert.equal(events.filter((e) => e.is === "blast" && e.by === "grenade").length, 1);
  assert.equal(f.arsenal.rounds.length, 0);
});

test("a skitter drags a player off a gun and stops them walking, and leaves the other alone", () => {
  const f = aboard(), { ann, bo, craft } = f;
  stand(ann, truckGuns[1]);
  ann.send({ do: "sit", seat: "gun:1" });
  ann.me.controls.trigger = true;
  Object.assign(bo.walker.p, { deck: 1, x: 0, z: 0 });
  const { x, z } = ann.walker.p, [a] = f.unleash({ x, z: z + .4, skitter: true });
  Object.assign(a, { aboard: true, attacking: true, surface: Math.PI, tuck: 1, y: 1.68, deck: 0, waypoint: { deck: 0, x: Math.round(x), z: Math.round(z) } });
  f.run(5, () => ann.me.struggle.active);
  assert.ok(ann.me.struggle.active && !bo.me.struggle.active);
  assert.equal(a.mark, ann.me.id);
  assert.equal(craft.seats.seat(ann.me.id), undefined);
  ann.send({ do: "move", x: 0, z: 1, held: false, run: false, effort: 1, dig: false });
  f.run(1);
  assert.deepEqual([ann.walker.p.x, ann.walker.p.z], [x, z]);
  for (let i = 0; i < requiredPresses; i++) ann.send({ do: "resist" });
  f.run(1);
  assert.ok(!ann.me.struggle.active);
  assert.deepEqual([ann.walker.p.x, ann.walker.p.z], [x, z], "they do not set off by themselves");
});

test("a club knocks back only the player it hits", () => {
  const f = aboard(), { ann, bo } = f;
  Object.assign(ann.walker.p, { deck: 0, x: 0, z: -3 });
  Object.assign(bo.walker.p, { deck: 0, x: 0, z: 5 });
  const [a, club] = f.unleash({ x: 0, z: -4 }, { x: 0, z: -4 });
  for (const b of [a, club]) Object.assign(b, { aboard: true, deck: 0, y: 0, waypoint: { deck: 0, x: 0, z: -4 } });
  Object.assign(club, { missing: 60, carrier: a, fall: 0 });
  Object.assign(a, { club, hoist: 1, attacking: true, swing: .05 });
  const events = f.run(3, () => ann.walker.p.z !== -3), blow = events.find((e) => e.is === "blow");
  assert.deepEqual([blow.hit, blow.dazed], [true, ann.me.id]);
  assert.ok(ann.walker.p.z > -3);
  assert.equal(bo.walker.p.z, 5);
});

test("an eagle lands on the player it caught", () => {
  const f = aboard(), { ann, bo, flock } = f;
  Object.assign(bo.walker.p, { deck: 3, x: 0, z: 2 });
  f.unleash();
  flock.eagles.setEnabled(true);
  const [eagle] = flock.eagles.live, feet = new Vector3(0, 7, 2);
  Object.assign(eagle, { phase: "grip", catch: { victim: bo.walker.p, kind: "player", feet } });
  f.run(tick);
  assert.equal(bo.me.struggle.attacker, eagle);
  assert.ok(!ann.me.struggle.active);
  f.outdoors.enable(false);
  assert.ok(!bo.me.struggle.active, "turning enemies off lets go");
});

test("a shot lands on the head as the shooter sees it, in either view", () => {
  for (const scale of [1, eyeScale]) {
    const f = aboard(), [a] = f.unleash({ x: 30, z: 0 });
    f.run(tick);
    const { x, z } = a.centers[1], top = a.y + (a.centers[1].y - a.y) * scale;
    const fire = (as) => f.horde.hit(new Vector3(x, top, z + 5), new Vector3(x, top, z - 5), as);
    if (scale > 1) assert.ok(!fire(1), "over its head from above");
    assert.ok(fire(scale));
    assert.match(f.horde.status, /HEADSHOT/);
  }
});

test("what is reported can be sent to another browser", () => {
  const f = aboard(), [a] = f.unleash({ x: 30, z: 0 });
  f.run(tick);
  f.horde.strikeVictim(a);
  f.horde.blast(a.centers[0], 4);
  const events = f.run(2);
  assert.ok(events.some((e) => e.is === "burst") && events.some((e) => e.is === "erupt"));
  for (const e of events) for (const value of Object.values(e))
    assert.ok(typeof value !== "object" || Object.values(value).every((v) => typeof v !== "object"), JSON.stringify(e).slice(0, 100));
});
