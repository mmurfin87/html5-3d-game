import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { by, stream } from "../src/chance.ts";
import { roadHeight } from "../src/exterior.ts";
import { gather, heed, join, leave, tell, where } from "../src/herd.ts";
import { live } from "../src/live.ts";
import { Follower, highway } from "../src/march.ts";
import { Haunting, posesOf } from "../src/menace.ts";
import { protocolVersion } from "../src/protocol.ts";
import { network, tick } from "./support/network.mjs";

// Where each of them stands, which near a building or scenery is not quite its place.
const members = (b) => [...b.out.keys()].filter((i) => !b.out[i]).map((i) => ({ id: b.ids[i], ...where(b, i) }));
const wire = (value) => JSON.parse(JSON.stringify(value));
// A browser has the truck a hair off where the server has it. So one of a herd who stands
// on the very middle of a barrier, or of a parked car beside it, may be shown at the other
// side or the other end of it, and get there in one hop. In hundreds of runs that was three
// in a thousand of them at the most, 7.4 out of place and 10.5 in a hop.
const across = 12, hop = 15;

test("a herd is told a few dozen places at a time, and comes out the same at the other end", () => {
  const b = by(stream(4), () => gather({ x: 10, z: 60 }, 1, 500, 300, .56));
  Object.assign(b, { turn: .4, slopeX: .031, slopeZ: -.12 });
  let news = wire(tell(b, .25));
  assert.equal(news.places.length, 5);
  assert.ok(JSON.stringify(news).length < 300 * 17, "a few letters for each");
  const copy = heed(news, b.id);
  // It is put where the server says before it is shown.
  Object.assign(copy, { x: b.x, z: b.z, turn: b.turn });
  assert.equal(copy.left, 300);
  assert.deepEqual([...copy.ids], [...b.ids]);
  assert.ok(Math.abs(copy.radius - b.radius) < .01 && copy.size === b.size && copy.slopeX === .03 && copy.slopeZ === -.12);
  assert.ok(Math.abs(news.lie[0] - .65) < 1e-9, "how its places lie on the map");
  const same = () => members(b).forEach((m, n) => {
    const c = members(copy)[n];
    assert.equal(c.id, m.id);
    assert.ok(Math.hypot(c.x - m.x, c.z - m.z) < .011);
  });
  same();
  for (const i of [3, 70, 71, 299]) {
    assert.ok(Math.abs(copy.beat[i] - b.beat[i]) < .026 && Math.abs(copy.sway[i] - b.sway[i]) < .011);
  }
  // Nothing new to say of it costs nothing to say.
  assert.equal(tell(b, .25).places, tell(b, .25).places);
  // One leaves: only which places are empty changes.
  const drawn = copy.changes;
  leave(b, 70);
  const next = wire(tell(b, .25));
  assert.deepEqual(next.places, news.places);
  assert.equal(next.out.filter((bits, n) => bits !== news.out[n]).length, 1);
  assert.equal(heed(next, b.id, copy), copy);
  assert.equal(copy.left, 299);
  assert.equal(copy.out[70], 1);
  assert.ok(copy.changes > drawn, "so that it is drawn again");
  same();
  // One falls in where that one stood: one line of places is told again.
  join(b, { id: 9001, x: 12, z: 63, yaw: 1.1, phase: 2, speed: 1 });
  news = next;
  const after = wire(tell(b, .25));
  assert.deepEqual(after.places.map((text, n) => text === news.places[n]), [true, false, true, true, true]);
  heed(after, b.id, copy);
  assert.equal(copy.left, 300);
  same();
  // With no place free the herd makes room, and its copy is made again to fit.
  join(b, { id: 9002, x: 14, z: 58, yaw: 1, phase: 0, speed: 1 });
  const larger = heed(wire(tell(b, .25)), b.id, copy);
  assert.notEqual(larger, copy);
  assert.equal(larger.out.length, b.out.length);
  assert.deepEqual([larger.x, larger.z, larger.left], [copy.x, copy.z, 301]);
  assert.ok(members(larger).some((m) => m.id === 9002));
  // Standing still for whoever draws it, when nothing has changed.
  const still = larger.changes;
  heed(wire(tell(b, .25)), b.id, larger);
  assert.equal(larger.changes, still);
});

// Ann aboard a truck on a server with herds, and only zombies about.
function herded(speed = 0, count = 300, at = { x: 0, z: 90, heading: Math.PI }) {
  const net = network(6, undefined, 6000), ann = net.join("Ann"), { ship } = net, { horde } = ship.outdoors, { settings } = ship.surroundings.enemies;
  settings.skitters.enabled = settings.eagles.enabled = false;
  net.run(.4);
  ann.mirror.send({ do: "enemies", on: true });
  net.run(.4);
  horde.herds.length = horde.voices.length = 0;
  // Only the herd a test asks for.
  net.host.strained = true;
  const group = (g) => {
    net.host.strained = false;
    try { return horde.spawnGroup(g); } finally { net.host.strained = true; }
  };
  ship.journey.autopilot = !!speed;
  ship.journey.speed = speed;
  group({ ...at, count });
  // What the server had at each moment, to set beside what a browser shows of it later.
  const past = [];
  const note = () => {
    net.host.strained = true;
    past.push({ time: ship.outdoors.flock.time, zombies: horde.count("zombies"),
      herds: new Map(horde.herds.map((h) => [h.id, { left: h.left, heading: h.heading, at: new Map(members(h).map((m) => [m.id, m])) }])),
      own: new Set(horde.voices.map((a) => a.id)) });
    if (past.length > 90) past.shift();
  };
  const then = (me) => {
    const now = me.voyage.outdoors.flock.time;
    return past.reduce((p, q) => Math.abs(q.time - now) < Math.abs(p.time - now) ? q : p);
  };
  const around = (me) => past.filter((p) => Math.abs(p.time - me.voyage.outdoors.flock.time) < .15);
  return { ...net, ann, horde, group, note, then, around, shown: (me) => me.voyage.outdoors.horde };
}

for (const speed of [0, 9]) test(`browsers see a herd where it is, ${speed ? "from a moving" : "around a parked"} truck`, () => {
  const f = herded(speed, 300, speed ? { x: 30, z: 160, heading: Math.PI } : undefined), { ann, horde } = f;
  let bytes = 0, first = 0, seconds = 0;
  const watch = f.host.connect({ send(text) {
    const m = JSON.parse(text), told = m.change?.[1]?.live?.[1]?.vehicles?.[1]?.[0]?.[1]?.menace?.[1]?.herds;
    if (!told) return;
    if (seconds < 1) first += JSON.stringify(told).length;
    else bytes += JSON.stringify(told).length;
  }, close() {} });
  watch.receive(JSON.stringify({ t: "hello", version: protocolVersion, key: "correct horse", name: "Cy" }));
  let worst = 0, total = 0, n = 0, jump = 0, astray = 0, hops = 0;
  const last = new Map();
  f.run(8, () => {
    seconds += tick;
    f.note();
    if (seconds < 1) return;
    const real = f.then(ann), shown = f.shown(ann).herds;
    assert.deepEqual(shown.map((h) => h.id).sort(), [...real.herds.keys()].sort());
    for (const h of shown) {
      const r = real.herds.get(h.id);
      assert.ok([h.x, h.z, h.turn, h.heading, h.phase, h.rise].every(Number.isFinite));
      for (const m of members(h)) {
        const at = r.at.get(m.id);
        if (!at) continue;
        const off = Math.hypot(m.x - at.x, m.z - at.z);
        worst = Math.max(worst, off);
        if (off > .6) astray++;
        total += off;
        n++;
        const before = last.get(m.id);
        // Going round a barrier or a parked car, one of them now and then gets there in a hop.
        if (before && Math.hypot(m.x - before.x, m.z - before.z) > (speed ? .5 : .2)) hops++;
        if (before) jump = Math.max(jump, Math.hypot(m.x - before.x, m.z - before.z));
        last.set(m.id, m);
      }
    }
  });
  assert.ok(n > 50000);
  assert.ok(total / n < .12, `off by ${total / n} on average`);
  assert.ok(astray / n < .01 && worst < across, `${astray} of ${n} astray, by ${worst} at worst`);
  assert.ok(hops / n < .008 && jump < hop, `${hops} hops in ${n}, of ${jump} at most`);
  assert.ok(first < 300 * 20, `${first} bytes to begin with`);
  assert.ok(bytes / 7 < 300, `${bytes / 7} bytes each second after that`);
  assert.equal(f.shown(ann).count("zombies"), horde.count("zombies"));
});

test("everyone sees each zombie step out of a herd once, where it stood", () => {
  const f = herded(0, 300, { x: 0, z: 62, heading: Math.PI }), { ann, horde } = f;
  const all = [...horde.herds[0].ids];
  f.run(1, f.note);
  // They hear the truck, and come for it.
  let both = 0, neither = 0, checked = 0, stepped = 0, astray = 0;
  const was = new Map();
  f.run(14, () => {
    horde.gunshot();
    f.note();
    const shown = f.shown(ann), real = f.then(ann);
    const inHerd = new Map(shown.herds.flatMap((h) => members(h)).map((m) => [m.id, m])), own = new Map(shown.voices.map((a) => [a.id, a]));
    for (const id of own.keys()) if (inHerd.has(id)) both++;
    // Leaving aside whoever stepped out between then and what the browser has heard.
    for (const id of all) if (real.own.has(id) === own.has(id) && !own.has(id) && !inHerd.has(id)) neither++;
    // Where it was a moment ago as one of the herd is where it is now as itself.
    for (const [id, a] of own) {
      const before = was.get(id);
      if (before) {
        stepped++;
        const moved = Math.hypot(a.x - before.x, a.z - before.z);
        // But for one who stood on the very middle of a barrier, and was shown on the other side of it.
        if (moved >= .6) astray++;
        assert.ok(moved < across, `${id} moved ${moved} as it stepped out`);
      }
    }
    was.clear();
    for (const [id, m] of inHerd) was.set(id, m);
    checked++;
  });
  assert.ok(horde.voices.length > 15 && horde.herds[0].left > 40, "some are their own by now, and some not");
  assert.ok(stepped > 10 && astray <= 2, `seen as it happened, with ${astray} of ${stepped} somewhere else`);
  assert.equal(both, 0, "nobody is shown twice");
  assert.equal(neither, 0, "and nobody is missing");
  // The browser is a moment behind, and has what the server had then.
  const agrees = (me) => {
    // Who is in the herd is as of the last it heard, a tick or two from what it shows.
    const shown = f.shown(me), [h] = shown.herds, real = f.around(me).find((p) => p.own.size === shown.voices.length && p.herds.get(h.id)?.left === h.left);
    assert.equal(shown.herds.length, 1);
    assert.ok(real, "as the server had it at one moment");
    const was = real.herds.get(h.id);
    assert.deepEqual(members(h).map((m) => m.id), [...was.at.keys()]);
    const off = members(h).map((m) => Math.hypot(m.x - was.at.get(m.id).x, m.z - was.at.get(m.id).z));
    // Three of some 250 at the most, in hundreds of runs.
    const astray = off.filter((d) => d >= .5).length;
    assert.ok(astray <= Math.ceil(off.length / 50) && Math.max(...off) < across, `${astray} of ${off.length} astray, by ${Math.max(...off)} at worst`);
    assert.equal(shown.count("zombies"), 300);
  };
  agrees(ann);
  // Someone who joins now sees the same.
  const bo = f.join("Bo");
  f.run(1, f.note);
  agrees(bo);
  agrees(ann);
});

test("a blast in a herd on the server leaves the same hole and the same dead for everyone", () => {
  const f = herded(), { ann, horde } = f, [b] = horde.herds;
  f.run(1);
  horde.blast(new Vector3(b.x, roadHeight + .6, b.z), 5);
  const dead = horde.voices.filter((a) => a.delay > 0).length;
  assert.ok(dead > 10);
  f.run(.5);
  const shown = f.shown(ann);
  assert.equal(shown.herds[0].left, b.left);
  assert.equal(shown.voices.filter((a) => a.delay > 0).length, horde.voices.filter((a) => a.delay > 0).length);
  assert.equal(shown.count("zombies"), 300 - dead);
  // And when the herd is gone, it is gone for them too.
  horde.herds.length = 0;
  f.run(.5);
  assert.equal(shown.herds.length, 0);
});

test("a server without herds shows none, and one from before there were any is understood", () => {
  const net = network(6), ann = net.join("Ann");
  net.run(.5);
  assert.equal(net.ship.outdoors.horde.herding, false);
  assert.deepEqual(ann.voyage.outdoors.horde.herds, []);
  // An older server has no word of herds at all.
  const { menace } = wire(live(net.host.world)).vehicles[0];
  assert.deepEqual(menace.herds, {});
  delete menace.herds;
  const poses = {};
  posesOf("v1", menace, poses, highway(0), new Follower());
  new Haunting(ann.voyage).sync(menace);
  assert.deepEqual(ann.voyage.outdoors.horde.herds, []);
});
