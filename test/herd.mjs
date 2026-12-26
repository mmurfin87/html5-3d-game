import test from "node:test";
import assert from "node:assert/strict";
import { Color, Fog, Matrix4, Scene, Vector3 } from "three";
import { by, stream } from "../src/chance.ts";
import { develop } from "../src/developer.ts";
import { everyEnemy, largestHerd, readEnemySettings } from "../src/enemySettings.ts";
import { carry, edge, gather, join, leave, parting, place, ring, survey, walk, where } from "../src/herd.ts";
import { Obstacles } from "../src/obstacles.ts";
import { gridOutline } from "../src/outline.ts";
import { herdView } from "../src/herdView.ts";
import { hordeView } from "../src/hordeView.ts";
import { roadHeight } from "../src/exterior.ts";
import { horde, zombieScale } from "../src/horde.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship()), tick = 1 / 60;
// Only zombies, and only those a test asks for, walking as herds until someone is near.
function herded(options = {}) {
  const settings = everyEnemy();
  settings.skitters.enabled = settings.eagles.enabled = false;
  // Groups of its own would only get in the way, so it takes none but these.
  let closed = false;
  const h = horde(structure, [], undefined, undefined, settings, () => {}, { seed: 5, herds: 6000, strained: () => closed, ...options });
  const { spawnGroup } = h;
  h.spawnGroup = (group) => {
    closed = false;
    try { return spawnGroup(group); } finally { closed = true; }
  };
  const step = (seconds, scroll = 0, each = () => {}) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      each(i);
      h.step(tick, scroll);
    }
  };
  return { h, step };
}
const members = (b) => [...b.out.keys()].filter((i) => !b.out[i]).map((i) => ({ i, id: b.ids[i], ...place(b, i) }));
// How far off the truck's hull is.
const out = (p) => Math.hypot(Math.max(0, Math.abs(p.x) - 6), Math.max(0, -10.6 - p.z, p.z - 8));

test("a herd stands as a crowd does, with nobody on top of anybody", () => {
  const stand = () => by(stream(3), () => gather({ x: 10, z: -4 }, 1, 100, 400, .56));
  const b = stand(), all = members(b);
  assert.equal(b.left, 400);
  assert.deepEqual(all.map((m) => m.id), Array.from({ length: 400 }, (_, i) => 100 + i));
  let nearest = Infinity;
  for (const p of all) for (const q of all) if (p !== q) nearest = Math.min(nearest, Math.hypot(p.x - q.x, p.z - q.z));
  assert.ok(nearest >= .6 - 1e-4, "nobody is closer than a body's width");
  // Packed in knots: most have someone within a pace, and it is far from even.
  const close = all.map((p) => all.filter((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1.5).length - 1);
  assert.ok(close.reduce((a, c) => a + c) / 400 > 3);
  assert.ok(Math.max(...close) - Math.min(...close) >= 6);
  assert.ok(all.every((p) => Math.hypot(p.x - 10, p.z + 4) <= b.radius + 1e-4));
  assert.deepEqual([...stand().ox], [...b.ox], "the same from the same seed");
});

test("a herd goes along with the ground under the truck", () => {
  const b = by(stream(1), () => gather({ x: 30, z: 20 }, .4, 1, 50, .56)), before = members(b);
  carry(b, 2.5);
  assert.deepEqual(members(b).map((m) => m.z - 2.5), before.map((m) => m.z));
  carry(b, -2.5);
  const motion = new Matrix4().makeRotationY(.3).setPosition(1.5, 0, -4);
  carry(b, 99, motion);
  members(b).forEach((m, i) => {
    const p = new Vector3(before[i].x, 0, before[i].z).applyMatrix4(motion);
    assert.ok(Math.hypot(m.x - p.x, m.z - p.z) < 1e-4);
  });
  assert.ok(Math.abs(b.heading - .7) < 1e-9);
});

test("without herds, every zombie is its own from the start", () => {
  const h = horde(structure, [], undefined, undefined, everyEnemy(), () => {}, { seed: 5 });
  assert.equal(h.spawnGroup({ x: 0, z: 90, heading: 0, count: 30 }), 30);
  assert.equal(h.voices.length, 30);
  assert.equal(h.herds.length, 0);
  assert.equal(h.herding, false);
});

test("a group comes as a herd, and nobody in it is a zombie until someone is near", () => {
  const { h, step } = herded();
  assert.equal(h.spawnGroup({ x: 0, z: 90, heading: Math.PI / 2, count: 300 }), 300);
  const [b] = h.herds;
  assert.ok(Math.abs(edge(b, { x: 0, z: 0 }) - 90) < 1e-4, "its near edge is where a group would have been");
  step(5);
  assert.equal(h.voices.length, 0);
  assert.equal(b.left, 300);
  assert.equal(h.count("zombies"), 300);
  assert.ok(b.x > 5, "and it walks on the way it was going");
});

test("whoever comes within the ring steps out of the herd where it stood", () => {
  const { h } = herded();
  h.spawnGroup({ x: 0, z: ring + 5, heading: Math.PI, count: 60 });
  const [b] = h.herds, before = members(b), inside = before.filter((m) => out(m) < ring);
  assert.ok(inside.length > 3 && inside.length < 60);
  const phase = b.phase;
  h.step(tick, 0);
  assert.deepEqual(h.voices.map((a) => a.id).sort((p, q) => p - q), inside.map((m) => m.id));
  for (const a of h.voices) {
    const was = inside.find((m) => m.id === a.id);
    assert.ok(Math.hypot(a.x - was.x, a.z - was.z) < 1e-4);
    assert.ok(Math.abs(a.phase - phase - b.beat[was.i]) < 1e-4, "in mid stride");
    assert.ok(Math.abs(a.yaw - Math.PI) <= .31, "facing the way they were all walking");
    assert.equal(b.out[was.i], 1);
  }
  assert.equal(b.left, 60 - inside.length);
  assert.equal(h.count("zombies"), 60);
});

test("with no room for more, the nearest are their own and the rest wait at the ring", () => {
  const { h, step } = herded({ most: 25 });
  h.spawnGroup({ x: 0, z: 60, heading: Math.PI, count: 300 });
  // Shots bring the herd in.
  step(60, 0, (i) => { if (i % 120 === 0) h.gunshot(); });
  const [b] = h.herds, waiting = members(b).map(out);
  assert.equal(h.voices.length, 25);
  assert.equal(b.left, 275);
  assert.ok(b.held && b.moving < .05, "the herd has stopped");
  assert.ok(Math.min(...waiting) > ring - .5 && Math.min(...waiting) < ring + .5);
  assert.ok(Math.max(...h.voices.map(out)) < Math.min(...waiting), "whoever is its own is nearer than anyone waiting");
  // Each one that dies makes room for the next.
  for (const a of h.voices.slice(0, 10)) h.blast(a.centers[0], .1);
  step(40, 0, (i) => { if (i % 120 === 0) h.gunshot(); });
  assert.equal(b.left, 265);
  assert.equal(h.voices.filter((a) => !a.delay).length, 25);
});

test("when the truck drives in among them, whoever is furthest off makes way for whoever is nearest", () => {
  const { h, step } = herded({ most: 30 });
  h.spawnGroup({ x: 0, z: -60, heading: 0, count: 500 });
  // Seventy units along the road, into the middle of the herd.
  step(7, 1 / 6);
  const [b] = h.herds, own = h.voices.filter((a) => !a.delay);
  assert.equal(own.length, 30);
  const furthest = Math.max(...own.map(out)), nearest = Math.min(...members(b).map(out));
  assert.ok(furthest < nearest + 8.5, `${furthest} against ${nearest}`);
  assert.ok(furthest < 6, "they are the ones around the truck");
  // Those under the wheels are the only ones gone.
  assert.equal(h.count("zombies") + h.voices.length - own.length, 500);
});

test("one that wanders off with nothing on its mind goes back to being part of a herd", () => {
  const { h, step } = herded();
  h.spawnGroup({ x: 0, z: 20, heading: 0, count: 12 });
  step(.5);
  assert.equal(h.voices.length, 12);
  assert.equal(h.herds.length, 0, "a herd with nobody left in it is gone");
  const ids = h.voices.map((a) => a.id).sort((p, q) => p - q);
  // The truck leaves them a long way behind.
  step(1.5, 1);
  assert.equal(h.voices.length, 0);
  assert.equal(h.count("zombies"), 12);
  assert.deepEqual(h.herds.flatMap((b) => members(b).map((m) => m.id)).sort((p, q) => p - q), ids);
  assert.ok(h.herds.every((b) => edge(b, { x: 0, z: 0 }) > parting - 10));
  // And they are zombies again when it comes back for them.
  step(1.5, -1);
  step(.2);
  assert.deepEqual(h.voices.map((a) => a.id).sort((p, q) => p - q), ids);
});

test("a wounded one stays its own, and a herd too far from everyone is forgotten", () => {
  const { h, step } = herded();
  h.spawnGroup({ x: 0, z: 20, heading: 0, count: 6 });
  step(.5);
  const [hurt] = h.voices;
  hurt.wounded = true;
  step(1.5, 1);
  assert.deepEqual(h.voices, [hurt]);
  assert.equal(h.herds.reduce((n, b) => n + b.left, 0), 5);
  step(4, 1);
  assert.equal(h.herds.length, 0);
  assert.equal(h.count("zombies"), 0);
});

test("turning zombies off sends the herds away with them", () => {
  const { h } = herded();
  h.spawnGroup({ x: 0, z: 90, heading: 0, count: 40 });
  h.setEnemies(false);
  assert.equal(h.herds.length, 0);
  assert.equal(h.count("zombies"), 0);
  h.setEnemies(true);
  assert.equal(h.spawnGroup({ x: 0, z: 90, heading: 0, count: 40 }), 40);
});

test("all the herds together hold no more than there is room for", () => {
  const { h } = herded({ herds: 100 });
  assert.equal(h.spawnGroup({ x: 0, z: 90, heading: 0, count: 70 }), 70);
  assert.equal(h.spawnGroup({ x: 90, z: 0, heading: 0, count: 70 }), 30);
  assert.equal(h.spawnGroup({ x: -90, z: 0, heading: 0, count: 70 }), 0);
  assert.equal(h.count("zombies"), 100);
});

test("a straggler falls in where it stands, and the herd makes room", () => {
  const b = by(stream(2), () => gather({ x: 0, z: 50 }, 0, 1, 3, .56));
  b.phase = 2;
  leave(b, 1);
  join(b, { id: 77, x: 4, z: 52, yaw: .1, phase: 3.5, speed: 1.9 });
  assert.equal(b.ids[1], 77, "in the place someone left");
  assert.deepEqual(place(b, 1), { x: 4, z: 52 });
  assert.ok(Math.abs(b.beat[1] - 1.5) < 1e-6);
  for (let id = 80; id < 100; id++) join(b, { id, x: id - 90, z: 50, yaw: 0, phase: 0, speed: 1 });
  assert.equal(b.left, 23);
  assert.ok(b.out.length >= 23 && b.radius >= 9);
  assert.deepEqual(members(b).map((m) => m.id), [1, 77, 3, ...Array.from({ length: 20 }, (_, i) => 80 + i)]);
});

// A herd of this many, far up the road, and whoever in it stands nearest the truck.
function distant(count, options) {
  const { h, step } = herded(options);
  h.spawnGroup({ x: 0, z: 90, heading: Math.PI, count });
  const [b] = h.herds, all = members(b);
  // The nearest who has nobody else within a body's width of a shot at them.
  const nearest = (p, q) => Math.hypot(q.x, q.z) < Math.hypot(p.x, p.z) ? q : p;
  const alone = all.filter((p) => {
    const far = Math.hypot(p.x, p.z);
    return all.every((q) => q === p || Math.abs(p.x * q.z - p.z * q.x) / far > .6 || (p.x * q.x + p.z * q.z) / far > far + 2.6);
  }).reduce(nearest);
  return { h, step, b, all, front: all.reduce(nearest), alone };
}
// From the roof of the truck to that high up one of them.
function shoot(h, m, up) {
  const eye = new Vector3(0, roadHeight + 3, 0), at = new Vector3(m.x, roadHeight + up * zombieScale, m.z);
  return h.hit(eye, at.clone().add(at.clone().sub(eye).setLength(2)));
}

test("a shot at one of a herd lands as it would on any zombie", () => {
  const { h, b, alone: front } = distant(300);
  assert.equal(shoot(h, front, 5), false, "over their heads");
  assert.equal(h.voices.length, 0, "and nobody is disturbed");
  assert.equal(shoot(h, front, 1), true);
  const [a] = h.voices;
  assert.equal(h.voices.length, 1, "only the one it reached is its own");
  assert.equal(a.id, front.id);
  assert.ok(a.wounded && a.sprint, "wounded, and off at whoever shot it");
  assert.match(h.status, /HIT/);
  assert.equal(shoot(h, front, 1.55), true);
  assert.ok(a.delay > 0);
  assert.match(h.status, /KILLS 1 · HEADSHOT/);
  assert.equal(b.left, 299);
  assert.equal(h.count("zombies"), 299);
});

test("a shot does not reach through whoever stands in front", () => {
  const { h, b, all, front } = distant(300);
  // Aimed at someone well back in the crowd, along the ground.
  const back = all.find((m) => m.z > front.z + 6 && Math.abs(m.x - front.x) < 3);
  const eye = new Vector3(0, roadHeight + .6, 0), at = new Vector3(back.x, roadHeight + .6, back.z);
  assert.equal(h.hit(eye, at), true);
  assert.ok(h.voices.length <= 3, "no more step out than it could have reached");
  const [hurt] = h.voices.filter((a) => a.wounded || a.missing || a.delay);
  assert.ok(Math.hypot(hurt.x, hurt.z) < Math.hypot(back.x, back.z) - 1, "someone nearer took it");
  assert.equal(b.left + h.voices.length, 300);
});

test("one that is hurt sets off those around it, and they all come out of the herd", () => {
  const { h, step, b, front } = distant(300);
  shoot(h, front, 1);
  const near = members(b).filter((m) => Math.hypot(m.x - front.x, m.z - front.z) <= 3).length;
  assert.ok(near > 0);
  step(.5);
  assert.ok(h.voices.length > near, "and those around them in turn");
  assert.ok(h.voices.filter((a) => a.sprint).length > near);
  assert.equal(b.left + h.voices.length, 300);
  // With no room for more, it is only the one.
  const full = distant(300, { most: 1 });
  shoot(full.h, full.alone, 1);
  full.step(.5);
  assert.equal(full.h.voices.length, 1);
});

test("a blast kills whoever in a herd it reaches", () => {
  const { h, b } = distant(300);
  const centre = new Vector3(b.x, roadHeight + .6, b.z);
  const within = (r) => members(b).filter((m) => Math.hypot(m.x - b.x, m.z - b.z) < r).length;
  const close = within(4), reached = within(5);
  assert.ok(close > 10);
  h.blast(centre, 5);
  const dead = h.voices.filter((a) => a.delay > 0).length;
  assert.ok(dead >= close && dead <= reached);
  assert.equal(within(5), 0, "nobody that near is left in the herd");
  assert.equal(h.count("zombies"), 300 - dead);
  assert.match(h.status, new RegExp(`KILLS ${dead} · GRENADE`));
});

test("lightning throws whoever in a herd it lands among", () => {
  const { h, b } = distant(300);
  const reached = members(b).filter((m) => Math.hypot(m.x - b.x, m.z - b.z) < 6).length;
  h.groundStrike({ target: "Ground", x: b.x * 1.8, y: -b.z * 1.8 }, 0);
  assert.equal(h.voices.length, reached);
  assert.ok(h.voices.every((a) => a.flight));
  assert.equal(b.left, 300 - reached);
});

test("a tornado takes a herd up, and those there is no room for are gone", () => {
  const storm = { distance: 300, cars: [], impact() {}, funnel: { x: 0, y: 0, depth: 1, power: 1 } };
  const blow = (h) => h.step(tick, 0, true, undefined, undefined, undefined, undefined, 0, undefined, storm);
  const { h } = distant(300);
  blow(h);
  assert.equal(h.herds.length, 0);
  assert.equal(h.voices.length, 300);
  blow(h);
  assert.ok(h.voices.every((a) => a.flight), "each of them in the air, as any zombie would be");
  const few = distant(300, { most: 20 });
  blow(few.h);
  assert.equal(few.h.herds.length, 0);
  assert.equal(few.h.voices.length, 20);
  // Aloft but short of touching down, it takes nobody.
  const calm = distant(300);
  storm.funnel.depth = .9;
  blow(calm.h);
  assert.equal(calm.b.left, 300);
});

test("a gale carries a herd downwind", () => {
  const walked = (gust) => {
    const { h, b } = distant(100);
    const storm = { distance: 2000, cars: [], impact() {}, gust };
    for (let i = 0; i < 120; i++) h.step(tick, 0, true, undefined, undefined, undefined, undefined, 0, undefined, storm);
    assert.equal(b.left, 100);
    return b.x;
  };
  assert.ok(walked({ east: 120, forward: 0 }) - walked({ east: 0, forward: 0 }) > 2);
  assert.ok(walked({ east: -120, forward: 0 }) - walked({ east: 0, forward: 0 }) < -2);
});

// Flat ground that is its own map, with these things standing on it.
const footing = (...solids) => ({ onMap: ({ x, z }) => ({ x, z }), solids: () => solids });
const wall = (x, z, toX, toZ, radius = .3) => ({ x, z, toX, toZ, radius });
// How near a point is to the outside of something solid.
const clear = (p, part) => {
  const dx = part.toX - part.x, dz = part.toZ - part.z, t = Math.max(0, Math.min(1, ((p.x - part.x) * dx + (p.z - part.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - part.x - t * dx, p.z - part.z - t * dz) - part.radius;
};
// Whether going from one place to another crosses the middle of a wall.
const crosses = (a, b, part) => {
  const side = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x), from = { x: part.x, z: part.z }, to = { x: part.toX, z: part.toZ };
  return side(a, b, from) * side(a, b, to) < 0 && side(from, to, a) * side(from, to, b) < 0;
};
// A herd going straight on, looking about as it goes. `each` is told where everyone stands, and stood.
function march(b, ground, seconds, each = () => {}) {
  b.turnIn = 1e9;
  let before;
  for (let i = 0; i < seconds * 60; i++) {
    b.turnIn = 1e9;
    survey(b, ground, tick);
    walk(b, tick);
    survey(b, ground, tick);
    const now = [...b.out.keys()].map((k) => ({ ...where(b, k) }));
    each(now, before ?? now);
    before = now;
  }
}

test("a herd parts round what stands in its way and closes up behind it", () => {
  const b = by(stream(2), () => gather({ x: 0, z: 0 }, 0, 1, 300, .56)), car = wall(.5, 34, -.5, 39, 1.1), ground = footing([car]);
  const went = new Map();
  let pressed = 0, furthest = 0;
  march(b, ground, 50, (now, before) => now.forEach((p, i) => {
    assert.ok(clear(p, car) > .3, "nobody stands in it");
    assert.ok(Math.hypot(p.x - before[i].x, p.z - before[i].z) < .5, "or gets anywhere in a hop");
    // Whichever side of it they pass, they keep to.
    if (p.z > 34 && p.z < 39) went.set(i, (went.get(i) ?? new Set()).add(Math.sign(p.x)));
    const from = place(b, i), off = Math.hypot(p.x - from.x, p.z - from.z);
    if (off > .3) pressed++;
    furthest = Math.max(furthest, off);
  }));
  assert.ok(went.size > 250 && [...went.values()].every((sides) => sides.size === 1));
  assert.ok([...went.values()].filter((sides) => sides.has(1)).length > 100 && [...went.values()].filter((sides) => sides.has(-1)).length > 100, "about half each side");
  assert.ok(pressed > 1000 && furthest > 1.2 && furthest < 6);
  assert.ok(b.z > 65);
  for (const i of b.out.keys()) {
    const p = where(b, i), from = place(b, i);
    assert.ok(Math.hypot(p.x - from.x, p.z - from.z) < 1e-6, "past it, everyone is back in place");
  }
  // With nothing near, nothing is worked out.
  const free = by(stream(2), () => gather({ x: 0, z: 0 }, 0, 1, 300, .56));
  march(free, footing(), 1);
  assert.equal(free.lanes.drawn, undefined);
  assert.deepEqual({ ...where(free, 7) }, { ...place(free, 7) });
});

test("members slide along a wall met aslant, and none goes through it", () => {
  const b = by(stream(6), () => gather({ x: 0, z: 0 }, 0, 1, 300, .56)), fence = wall(-7, 30, 7, 44), ground = footing([fence]);
  let slid = 0;
  march(b, ground, 55, (now, before) => now.forEach((p, i) => {
    assert.ok(clear(p, fence) > .3);
    assert.ok(!crosses(before[i], p, fence));
    if (Math.abs(p.x - place(b, i).x) > 3) slid++;
  }));
  assert.ok(slid > 1000);
});

test("things too near each other to pass between are gone round as one", () => {
  const b = by(stream(6), () => gather({ x: 0, z: 0 }, 0, 1, 300, .56)), posts = [wall(-1.6, 34, -1.6, 34, .8), wall(.4, 35, .4, 35, .8), wall(4, 34, 4, 34, .8)];
  let between = 0, apart = 0;
  march(b, footing(...posts.map((p) => [p])), 45, (now) => now.forEach((p) => {
    for (const post of posts) assert.ok(clear(p, post) > .3);
    if (Math.abs(p.z - 34.5) < .4 && p.x > -1.6 && p.x < .4) between++;
    if (Math.abs(p.z - 34) < .4 && p.x > .4 && p.x < 4) apart++;
  }));
  assert.equal(between, 0, "nobody squeezes through where a body would not fit");
  assert.ok(apart > 20, "but they do go between those with room");
});

test("a herd turns along a wall too wide to go round, and nobody is left in it", () => {
  const b = by(stream(8), () => gather({ x: 0, z: 0 }, .3, 1, 300, .56)), long = wall(-80, 40, 80, 40, .5), ground = footing([long]);
  march(b, ground, 40, (now) => {
    assert.ok(b.z + b.radius < 41.5, "it stops short");
    for (const p of now) assert.ok(p.z < 39.2);
  });
  assert.ok(Math.sin(b.heading) > .95 && b.x > 20, "and walks along it, the way it was leaning");
  // One spread across a wall, as where a group first comes, keeps out of it all the same.
  const astride = by(stream(8), () => gather({ x: 0, z: 40 }, 0, 1, 300, .56));
  march(astride, ground, 2, (now) => now.forEach((p) => assert.ok(clear(p, long) > .3)));
  assert.ok(Math.abs(Math.sin(astride.heading)) > .95);
});

test("after someone on the far side of a wall, a herd goes round by the shorter way", () => {
  const b = by(stream(9), () => gather({ x: 0, z: 0 }, 0, 1, 120, .56)), long = wall(-70, 40, 22, 40, .5), ground = footing([long]);
  b.target = { x: 5, z: 90 };
  let east = 0;
  march(b, ground, 110, (now, before) => {
    now.forEach((p, i) => assert.ok(!crosses(before[i], p, long) || Math.hypot(p.x - before[i].x, p.z - before[i].z) < 1.5, "no further through than over the top of it"));
    east = Math.max(east, b.x);
  });
  assert.ok(east > 22 && b.z > 45, `round the end at ${east}, to ${b.z}`);
  assert.ok(Math.hypot(b.x - 5, b.z - 90) < 30);
});

test("a crowd is told of each building whole, and of each thing standing by itself", () => {
  const obstacles = new Obstacles(), ring = [{ x: 100, z: 100 }, { x: 112, z: 100 }, { x: 112, z: 108 }, { x: 100, z: 108 }, { x: 100, z: 100 }];
  const outline = gridOutline(ring, 1);
  // Its walls are only what a vehicle can run into: none where it stands over a road.
  obstacles.add(100, 100, .35, 106, 100, true);
  obstacles.deferSite({ center: { x: 106, z: 104 }, reach: 8 }, () => undefined, outline);
  obstacles.add(130, 104, 1.5);
  obstacles.add(90, 90, .4, 90, 96);
  const near = obstacles.solids(106, 104, 30);
  assert.equal(near.length, 3);
  const building = near.find((parts) => parts.length > 1);
  assert.equal(building.length, outline.edges.length);
  for (const corner of ring) assert.ok(building.some((part) => Math.hypot(part.x - corner.x, part.z - corner.z) < 1e-6), "all the way round");
  building.forEach((part, k) => assert.deepEqual([part.toX, part.toZ], [building[(k + 1) % building.length].x, building[(k + 1) % building.length].z]));
  assert.deepEqual(near.filter((parts) => parts.length === 1).map(([p]) => [p.x, p.z, p.toX, p.toZ, p.radius]).sort(), [[130, 104, 130, 104, 1.5], [90, 90, 90, 96, .4]].sort());
  assert.equal(obstacles.solids(106, 104, 10).length, 1);
  assert.equal(obstacles.solids(300, 300, 30).length, 0);
  // Along the endless highway, what stands by the road comes round again.
  const highway = new Obstacles(160);
  highway.add(12, 40, 1, 12, 44);
  assert.deepEqual(highway.solids(0, 360, 30).map(([p]) => [p.z, p.toZ]), [[360, 364]]);
});

test("each herd is drawn as one mesh, showing only whoever is still in it", () => {
  const scene = new Scene(), herds = [by(stream(4), () => gather({ x: 20, z: 30 }, 1, 1, 9, .56))], view = herdView(scene, { herds });
  view.step();
  const [mesh] = view.meshes, there = () => [...mesh.geometry.getAttribute("shirt").array].filter((_, i) => i % 4 === 3);
  assert.equal(scene.children.length, 1);
  assert.equal(mesh.geometry.instanceCount, 9);
  assert.deepEqual([mesh.position.x, mesh.position.z], [20, 30]);
  assert.deepEqual(there(), Array(9).fill(1));
  leave(herds[0], 4);
  herds[0].turn = .5;
  view.step(1.4);
  assert.deepEqual(there(), [1, 1, 1, 1, 0, 1, 1, 1, 1]);
  assert.equal(mesh.rotation.y, .5);
  // Lost in the haze, to whoever looks from far enough away.
  scene.fog = new Fog(0, 20, 135);
  view.step(1, { x: 20, y: 0, z: 30 + 130 });
  assert.equal(mesh.visible, true);
  view.step(1, { x: 20, y: 0, z: 30 + 150 });
  assert.equal(mesh.visible, false);
  herds.length = 0;
  view.step();
  assert.equal(scene.children.length, 0);
});

test("a tick with no picture after it poses nobody, while what has come off them falls on", () => {
  const h = horde(structure, [], undefined, undefined, everyEnemy(), () => {}, { seed: 5 });
  h.spawnGroup({ x: 0, z: 90, heading: 0, count: 30 });
  const view = hordeView(new Scene(), structure, h), { mesh } = view, boxes = () => [...mesh.instanceMatrix.array.subarray(0, mesh.count * 16)];
  view.step(1 / 60);
  const count = mesh.count, before = boxes(), [first] = h.voices;
  assert.ok(count > 300);
  assert.deepEqual([...mesh.instanceColor.array.subarray(0, 3)], [...new Float32Array(new Color(first.shirt).toArray())], "each in its own colours");
  view.burst({ is: "burst", at: { x: 3, y: 2, z: 3 }, dir: new Vector3(0, 1, 0), count: 5 });
  for (const a of h.voices) a.x += 1;
  view.step(1 / 60, 0, [], undefined, undefined, false);
  assert.equal(mesh.count, count);
  assert.deepEqual(boxes(), before);
  view.step(1 / 60);
  assert.equal(mesh.count, count + 5, "and the next one shows it all");
  assert.notDeepEqual(boxes().slice(0, 16), before.slice(0, 16));
  // Nothing that has come off them lasts ten seconds, seen or not.
  for (let i = 0; i < 600; i++) view.step(1 / 60, 0, [], undefined, undefined, false);
  view.step(0);
  assert.equal(mesh.count, count);
});

test("a herd is drawn with everyone where they stand, round whatever is in the way", () => {
  const scene = new Scene(), b = by(stream(2), () => gather({ x: 0, z: 0 }, 0, 1, 300, .56)), view = herdView(scene, { herds: [b] });
  const ground = footing([wall(.5, 6, -.5, 11, 1.1)]), drawn = () => [...view.meshes[0].geometry.getAttribute("member").array];
  view.step();
  assert.ok([...b.out.keys()].every((i) => drawn()[4 * i] === b.ox[i] && drawn()[4 * i + 1] === b.oz[i]));
  survey(b, ground, tick);
  view.step();
  const shown = drawn();
  let moved = 0;
  for (const i of b.out.keys()) {
    // The herd is not turned, so its own frame is the ground's.
    const p = where(b, i);
    assert.ok(Math.hypot(shown[4 * i] - p.x, shown[4 * i + 1] - p.z) < 1e-4);
    if (Math.hypot(shown[4 * i] - b.ox[i], shown[4 * i + 1] - b.oz[i]) > .3) moved++;
  }
  assert.ok(moved > 10);
  // And back in their places once there is nothing there.
  survey(b, footing(), tick);
  b.x = 500;
  survey(b, footing(), tick);
  view.step();
  assert.ok([...b.out.keys()].every((i) => drawn()[4 * i] === b.ox[i] && drawn()[4 * i + 1] === b.oz[i]));
});

test("only where zombies walk as herds can a group of them be a great many", () => {
  const big = JSON.stringify({ zombies: { enabled: true, size: largestHerd } });
  assert.equal(readEnemySettings(big).zombies.size, 7);
  assert.equal(readEnemySettings(big, true).zombies.size, largestHerd);
  const lab = (h) => ({ world: {}, voyage: { journey: {}, outdoors: { horde: h, settings: everyEnemy(), on: true, enable() {} } } });
  const plain = lab(horde(structure, [], undefined, undefined, everyEnemy(), () => {}, { seed: 1 })), wide = lab(herded().h);
  for (const l of [plain, wide]) develop(l, { do: "enemyKind", kind: "zombies", size: 900 });
  assert.equal(plain.voyage.outdoors.settings.zombies.size, 15);
  assert.equal(wide.voyage.outdoors.settings.zombies.size, 900);
  develop(wide, { do: "enemyKind", kind: "skitters", size: 900 });
  assert.equal(wide.voyage.outdoors.settings.skitters.size, 7);
});
