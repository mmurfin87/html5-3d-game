import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { bedOf } from "../src/beds.ts";
import { horde, puppet } from "../src/horde.ts";
import { Crier, follow, highway, read, write } from "../src/march.ts";
import { elevation } from "../src/model.ts";
import { homeship, Structure } from "../src/ship.ts";
import { protocolVersion } from "../src/protocol.ts";
import { network, tick } from "./support/network.mjs";

const groups = () => [{ x: 14, z: 3, count: 20, heading: 0 }, { x: -20, z: -9, count: 12, heading: 2 }];
function history(seed) {
  const h = horde(new Structure(homeship()), groups(), undefined, undefined, undefined, undefined, { seed }), out = [];
  for (let i = 0; i < 1500; i++) {
    h.step(tick, 0, true);
    if (i === 200) h.blast(h.voices[3].centers[0].clone(), 3);
    if (i === 300) for (const a of h.voices.slice(0, 6)) h.hit(a.centers[2].clone().add(new Vector3(0, 0, 3)), a.centers[2].clone());
    if (i % 100 === 0) out.push(h.voices.map(({ id, x, y, z, yaw, phase, missing, speed, sprint, delay }) => [id, x, y, z, yaw, phase, missing, speed, !!sprint, delay]));
  }
  return JSON.stringify(out);
}
test("a horde with the same seed does exactly the same again", () => {
  assert.equal(history(5), history(5));
  assert.notEqual(history(5), history(6));
});

test("nothing is said of a zombie that carries on as expected", () => {
  const crier = new Crier(), a = Object.assign(puppet(1, homeship(), false), { x: 10, y: -4.4, z: 5, yaw: 1 }), said = new Set();
  let distance = 5000;
  // Walking beside a truck that speeds up. On the road, only its own steps matter.
  for (let i = 0; i < 400; i++) {
    const t = i * .05, scroll = Math.min(.5, i * .004);
    distance += scroll;
    a.x -= .02;
    a.z += .03 + scroll;
    a.phase += .2;
    said.add(crier.tell(a, t, highway(distance)));
    const p = follow(read([...said].at(-1)), t, highway(distance));
    assert.ok(Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) < .15);
  }
  assert.ok(said.size < 12, `${said.size} movements`);
  const before = said.size;
  a.x += 3;
  said.add(crier.tell(a, 20, highway(distance)));
  assert.equal(said.size, before + 1);
  const place = { x: -12.34, y: 1.5, z: -98765.43, yaw: -3.1, phase: 77.7 }, speed = { x: -1.2, y: 0, z: 0, phase: 0 };
  const text = write(7200.05, place, speed);
  assert.ok(text.length < 45);
  for (const [k, v] of Object.entries(follow(read(text), 7200.05))) assert.ok(Math.abs(v - place[k]) < .03, k);
});

// Ann and Bo aboard with only zombies about.
function siege() {
  const net = network(6), ann = net.join("Ann"), bo = net.join("Bo"), { ship } = net, { horde } = ship.outdoors, { settings } = ship.surroundings.enemies;
  settings.skitters.enabled = settings.eagles.enabled = false;
  net.run(.4);
  ann.mirror.send({ do: "enemies", on: true });
  net.run(.4);
  const pause = () => {
    for (const me of [ann, bo]) me.mirror.send({ do: "attend", to: "pause" });
    net.run(1);
    assert.ok(net.host.world.paused);
  };
  const resume = () => {
    for (const me of [ann, bo]) me.mirror.send({ do: "attend", to: "ship" });
    net.run(.3);
  };
  return { ...net, ann, bo, horde, pause, resume, there: (me) => net.host.world.players.find((p) => p.id === me.player.id), crowd: (me) => me.voyage.outdoors.horde.voices };
}
// Everyone a browser shows, beside the real one.
function pairs(real, shown) {
  assert.deepEqual(shown.map((a) => a.id).sort(), real.map((a) => a.id).sort());
  return real.map((a) => [a, shown.find((b) => b.id === a.id)]);
}

for (const speed of [0, 9]) test(`browsers work out where zombies are ${speed ? "from a moving" : "around a parked"} truck`, () => {
  const f = siege(), { horde, ann } = f;
  f.ship.journey.autopilot = !!speed;
  f.ship.journey.speed = speed;
  while (horde.voices.length < 60) horde.spawnKind("zombies");
  let messages = 0, bytes = 0, seconds = 0, count = 0;
  const watch = f.host.connect({ send(text) {
    const m = JSON.parse(text), z = m.change?.[1]?.live?.[1]?.vehicles?.[1]?.[0]?.[1]?.menace?.[1]?.zombies;
    if (!z) return;
    messages += Object.keys(z[1]?.movements?.[1] ?? {}).length;
    bytes += JSON.stringify(z).length;
  }, close() {} });
  const past = [], last = new Map(), hops = new Set();
  let worst = 0, total = 0, n = 0, jump = 0;
  watch.receive(JSON.stringify({ t: "hello", version: protocolVersion, key: "correct horse", name: "Cy" }));
  f.run(12, () => {
    seconds += tick;
    count += horde.voices.length * tick;
    past.push({ time: f.ship.outdoors.flock.time, crowd: new Map(horde.voices.filter((a) => !a.carrier).map((a) => [a.id, [a.x, a.y, a.z]])) });
    if (past.length > 60) past.shift();
    // Some really are put somewhere else in an instant, such as onto a stair.
    for (const [id, p] of past.at(-1).crowd) {
      const q = past.at(-2)?.crowd.get(id);
      if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) > .5) hops.add(id);
    }
    const now = ann.voyage.outdoors.flock.time, then = past.reduce((p, q) => Math.abs(q.time - now) < Math.abs(p.time - now) ? q : p);
    for (const a of f.crowd(ann)) {
      const real = then.crowd.get(a.id);
      assert.ok([a.x, a.y, a.z, a.yaw, a.phase, a.pivot, a.fall].every(Number.isFinite));
      if (seconds < 1 || !real || a.delay) {
        last.delete(a.id);
        continue;
      }
      const off = Math.hypot(a.x - real[0], a.y - real[1], a.z - real[2]);
      worst = Math.max(worst, off);
      total += off;
      n++;
      const before = last.get(a.id);
      const moved = before ? Math.hypot(a.x - before[0], a.y - before[1]) : 0;
      if (moved > jump && !hops.has(a.id)) jump = moved;
      last.set(a.id, [a.x, a.y]);
    }
  });
  assert.ok(n > 5000);
  assert.ok(total / n < .1, `off by ${total / n} on average`);
  assert.ok(worst < .8, `off by ${worst} at worst`);
  assert.ok(hops.size < 12, `${hops.size} moved in an instant`);
  assert.ok(jump < .35, `jumps ${jump}`);
  // About one for a walker, and more while it sprints or leaps.
  assert.ok(messages / count < 5, `${messages / count} movements each second`);
  assert.ok(bytes / count < 250, `${bytes / count} bytes each second`);
});

test("wounds, crawling, clubs and death look the same to everyone, even someone who joins late", () => {
  const f = siege(), { horde, ann, ship } = f;
  ship.journey.autopilot = false;
  ship.journey.speed = 0;
  horde.voices.length = 0;
  horde.spawnGroup({ x: 24, z: 3, count: 7, heading: -Math.PI / 2 });
  const [walker, armless, crawler, bearer, club, dying, sprinter] = horde.voices;
  armless.missing = 4;
  crawler.missing = 16 | 32 | 4;
  club.missing = 4 | 8 | 16 | 32;
  bearer.club = club;
  club.carrier = bearer;
  walker.wounded = true;
  horde.hit(sprinter.centers[0].clone().add(new Vector3(0, 0, 2)), sprinter.centers[0].clone());
  f.run(2);
  dying.delay = 9;
  f.run(1.2);
  const late = f.join("Cy");
  f.run(.5);
  late.mirror.send({ do: "attend", to: "pause" });
  f.pause();
  for (const me of [ann, late]) for (const [a, b] of pairs(horde.voices, f.crowd(me))) {
    const who = `${me.player.id} sees ${horde.voices.indexOf(a)}`;
    assert.deepEqual([b.missing, b.crushed, b.wounded, !!b.delay, !!b.sprint, !!b.scream, b.aboard, b.shirt, b.face, b.carrier?.id, b.club?.id],
      [a.missing, a.crushed, a.wounded, !!a.delay, !!a.sprint, !!a.scream, a.aboard, a.shirt, a.face, a.carrier?.id, a.club?.id], who);
    // Whoever is carried or dead is stiff, with no stride of its own.
    for (const k of ["fall", "pivot", "hunch", ...a.carrier || a.delay ? [] : ["lean", "strike"]]) assert.ok(Math.abs(a[k] - b[k]) < .3, `${who}: ${k} ${a[k]} ${b[k]}`);
    // Its head and body are where a shot would find them.
    if (!a.delay) for (const i of [0, 1]) assert.ok(a.centers[i].distanceTo(b.centers[i]) < .25, `${who}: part ${i} is off by ${a.centers[i].distanceTo(b.centers[i])}`);
  }
});

test("a zombie takes hold of a player, who gets loose or does not", () => {
  const f = siege(), { horde, ann, bo, ship } = f;
  horde.voices.length = 0;
  ship.household.crew.members.forEach((m) => { m.down = 1e9; });
  for (const [me, x] of [[ann, 0], [bo, 1]]) for (const p of [f.real(me).p, me.walker.p]) Object.assign(p, { deck: 0, x, z: 0 });
  f.run(.5);
  function grab() {
    const { p } = f.real(ann), a = Object.assign(puppet(5000 + horde.voices.length, ship.craft.structure.plan, false),
      { deck: 0, aboard: true, x: p.x, z: p.z - .8, y: elevation(0), attacking: true, waypoint: { deck: 0, x: 0, z: -1 }, mark: "p1" });
    f.there(ann).struggle.cooldown = 0;
    ship.craft.seats.vacate("p1");
    horde.voices.push(a);
    f.there(ann).struggle.step(tick, [a], true, p, ship.craft.doors);
    assert.ok(a.grabbed);
    f.run(.5);
    return a;
  }
  const a = grab(), { struggle } = ann.player;
  assert.equal(struggle.attacker, f.crowd(ann).find((b) => b.id === a.id));
  assert.ok(!struggle.attacker.skitter && struggle.attacker.grabbed && struggle.attacker.mark === "p1");
  for (let i = 0; i < 8; i++) {
    ann.mirror.send({ do: "resist" });
    f.run(.1);
  }
  f.run(.6);
  assert.ok(!struggle.active && !f.there(ann).struggle.active);
  horde.voices.length = 0;
  grab();
  f.run(4.5);
  assert.ok(struggle.lost?.by === "zombie" && bo.world.players.find((p) => p.id === "p1").struggle.lost);
  assert.ok(bo.events.some((e) => e.is === "lost" && e.by === "zombie"));
  horde.voices.length = 0;
  f.run(5.5);
  assert.ok(bedOf(ann.voyage.craft.seats.seat("p1"), ann.voyage.craft.structure.plan) && !struggle.lost);
});

test("a server keeps the horde to a size it can manage", () => {
  const { horde } = siege();
  while (horde.spawnKind("zombies"));
  assert.equal(horde.voices.length, 420);
});

test("a server short of time lets no more zombies in", () => {
  let strained = true;
  const h = horde(new Structure(homeship()), [], undefined, undefined, undefined, undefined, { seed: 3, strained: () => strained });
  assert.equal(h.spawnKind("zombies"), 0);
  strained = false;
  assert.ok(h.spawnKind("zombies") > 0);
});

test("those far away think less often, walk on as smoothly, and still notice the truck", () => {
  const crowd = (thrifty) => horde(new Structure(homeship()), [{ x: 0, z: 100, heading: Math.PI, count: 30 }, { x: 100, z: 0, heading: 0, count: 20 }],
    undefined, undefined, undefined, undefined, { seed: 11, thrifty });
  const h = crowd(true), full = crowd(false);
  const many = h.voices.map((a) => a);
  let coasted = 0, steps = 0, jump = 0, last = many.map(({ x, z }) => ({ x, z }));
  for (let i = 0; i < 600; i++) {
    for (const each of [h, full]) each.step(1 / 60, 0);
    many.forEach((a, n) => {
      if (a.coasting) coasted++;
      steps++;
      jump = Math.max(jump, Math.hypot(a.x - last[n].x, a.z - last[n].z));
      last[n] = { x: a.x, z: a.z };
    });
  }
  assert.ok(coasted / steps > .85, "coasting " + coasted / steps);
  assert.ok(jump < .1, "never jumps: " + jump);
  // Both crowds have walked about as far.
  const middle = (h) => { const group = h.voices.slice(0, 30); return [group.reduce((s, a) => s + a.x, 0) / 30, group.reduce((s, a) => s + a.z, 0) / 30]; };
  const [a, b] = [middle(h), middle(full)];
  assert.ok(Math.abs(a[1] - b[1]) < 5 && b[1] < 97 && a[1] < 97, JSON.stringify([a, b]));
  // Shot at from here, they come.
  h.gunshot();
  for (let i = 0; i < 600; i++) h.step(1 / 60, 0);
  assert.ok(middle(h)[1] < a[1] - 5, JSON.stringify([a, middle(h)]));
  assert.ok(many.every((z) => !z.coasting || Math.hypot(z.x, z.z) > 45));
});
