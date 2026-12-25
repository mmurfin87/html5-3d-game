import test from "node:test";
import assert from "node:assert/strict";
import { Fog, Matrix4, Scene, Vector3 } from "three";
import { by, stream } from "../src/chance.ts";
import { develop } from "../src/developer.ts";
import { everyEnemy, largestHerd, readEnemySettings } from "../src/enemySettings.ts";
import { carry, edge, gather, join, leave, parting, place, ring } from "../src/herd.ts";
import { herdView } from "../src/herdView.ts";
import { horde } from "../src/horde.ts";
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
