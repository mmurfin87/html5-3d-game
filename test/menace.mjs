import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { bedOf } from "../src/beds.ts";
import { puppet } from "../src/horde.ts";
import { elevation } from "../src/model.ts";
import { Trails } from "../src/trail.ts";
import { Host } from "../server/host.ts";
import { gap, network, tick } from "./support/network.mjs";

const far = 6;
// Ann and Bo beside each other, with enemies on but only those a test puts there.
function besieged() {
  const net = network(far), ann = net.join("Ann"), bo = net.join("Bo"), { ship } = net, { horde, flock } = ship.outdoors;
  net.run(.5);
  ann.mirror.send({ do: "enemies", on: true });
  net.run(.5);
  flock.eagles.setEnabled(false);
  const clear = () => { horde.voices.length = 0; };
  clear();
  // The crew and animals would only get in the way.
  ship.household.crew.members.forEach((m) => { m.down = 1e9; });
  const put = (me, p) => { Object.assign(net.real(me).p, p); Object.assign(me.walker.p, p); };
  put(ann, { deck: 0, x: 0, z: 0 });
  put(bo, { deck: 0, x: 1, z: 0 });
  net.run(.7);
  let id = 1000;
  // One that has just landed on someone.
  function pounce(me) {
    const { p } = net.real(me), a = Object.assign(puppet(++id, ship.craft.structure.plan),
      { deck: p.deck, aboard: true, grounded: true, x: p.x, z: p.z, y: elevation(p.deck) + .95, attacking: true, mark: me.player.id, waypoint: { ...p } });
    net.real(me).vehicle.seats.vacate(me.player.id);
    horde.voices.push(a);
    ship.outdoors.horde.voices.at(-1).stun = 0;
    net.host.world.players.find((q) => q.id === me.player.id).struggle.step(tick, [a], true, p, ship.craft.doors);
    assert.ok(a.grabbed);
    return a;
  }
  const there = (me) => net.host.world.players.find((p) => p.id === me.player.id);
  const seen = (by, me) => by.world.players.find((p) => p.id === me.player.id);
  return { ...net, ann, bo, put, pounce, there, seen, clear };
}
const lost = (me, who) => me.events.filter((e) => e.is === "lost" && e.who === who.player.id).length;

test("anyone can turn enemies on, everyone sees them where they are, and the server remembers", () => {
  const { host, join, run, ship } = network(far), ann = join("Ann"), bo = join("Bo");
  ship.surroundings.enemies.settings.zombies.enabled = false; // They have tests of their own.
  run(.5);
  assert.ok(!ship.outdoors.on && !ann.voyage.outdoors.on);
  bo.mirror.send({ do: "enemies", on: true });
  run(.5);
  for (const me of [ann, bo]) {
    assert.ok(me.voyage.outdoors.on);
    assert.equal(me.events.filter((e) => e.text === "p2 turned enemies on").length, 1);
  }
  const { horde, flock } = ship.outdoors, there = () => [...horde.voices].filter((a) => !a.delay);
  assert.ok(horde.spawnKind("skitters") > 0 && flock.eagles.members.length);
  let worst = 0, last = new Map();
  run(8, () => {
    for (const a of ann.voyage.outdoors.horde.voices) {
      const before = last.get(a.id), at = new Vector3(a.x, a.y, a.z);
      if (before) worst = Math.max(worst, before.distanceTo(at));
      last.set(a.id, at);
      assert.ok([a.x, a.y, a.z, a.yaw, a.phase, ...a.pose].every(Number.isFinite));
    }
  });
  assert.ok(worst < 1, "nothing jumps: " + worst);
  // Hold still, so that both show the same moment.
  for (const me of [ann, bo]) me.mirror.send({ do: "attend", to: "pause" });
  run(1);
  assert.ok(host.world.paused);
  for (let i = 0; i < 60; i++) ann.mirror.play(tick);
  const here = ann.voyage.outdoors;
  assert.deepEqual(here.horde.voices.map((a) => a.id), horde.voices.map((a) => a.id));
  for (const [i, a] of there().entries()) {
    const b = here.horde.voices.filter((b) => !b.delay)[i];
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .02);
    // Every part it still has too, or shots would miss what they seem to hit.
    a.centers.forEach((c, n) => assert.ok(a.missing & 1 << n || c.distanceTo(b.centers[n]) < .06, `part ${n} is off by ${c.distanceTo(b.centers[n])}`));
  }
  flock.eagles.members.forEach((e, i) => {
    const b = here.flock.eagles.members[i];
    assert.deepEqual([b.id, b.phase, b.hp, b.crows.length], [e.id, e.phase, e.hp, e.crows.filter((c) => !c.gone).length]);
    assert.ok(b.p.distanceTo(e.p) < .03);
  });
  assert.ok(new Host({ key: "correct horse" }, JSON.parse(JSON.stringify(host.store()))).world.voyages[0].outdoors.on);
  for (const me of [ann, bo]) me.mirror.send({ do: "attend", to: "ship" });
  bo.mirror.send({ do: "enemies", on: false });
  run(.5);
  assert.ok(!here.on && !here.horde.voices.length && !here.flock.eagles.members.length);
});

test("someone caught fights free, and each press counts at once", () => {
  const f = besieged(), { ann, bo } = f;
  const a = f.pounce(ann);
  f.run(.4);
  assert.ok(ann.player.struggle.active && f.seen(bo, ann).struggle.active);
  assert.equal(ann.player.struggle.attacker.id, a.id);
  assert.ok(ann.voyage.outdoors.horde.voices.find((b) => b.id === a.id).mark === "p1");
  const { x, z } = ann.walker.p;
  ann.move.x = 1;
  let free = 0;
  for (let i = 1; i <= 8; i++) {
    const before = ann.player.struggle.presses;
    ann.mirror.send({ do: "resist" });
    assert.equal(ann.player.struggle.presses, before + 1);
    f.run(.1, () => { assert.ok(i < 8 ? ann.player.struggle.effort >= i : true, "never goes back"); });
  }
  assert.deepEqual([ann.walker.p.x, ann.walker.p.z], [x, z], "held fast");
  f.run(.5, () => { if (!ann.player.struggle.active) free++; else assert.equal(free, 0, "caught again by the same one"); });
  f.run(.3);
  assert.ok(free && !f.there(ann).struggle.active && !f.seen(bo, ann).struggle.active);
  f.run(1);
  assert.ok(ann.walker.p.x > x + .2);
  assert.equal(lost(bo, ann), 0);
});

test("a friend can pull it off", () => {
  const f = besieged(), { ann, bo } = f;
  f.pounce(ann);
  f.run(.5);
  const { crew } = bo.voyage.household;
  assert.deepEqual(crew.aidable({ ...bo.walker.p, name: "p2" }).map((p) => p.id), ["p1"]);
  for (let i = 0; i < 9; i++) {
    bo.mirror.send({ do: "pull", from: "p1" });
    f.run(.1);
    if (i === 3) assert.equal(ann.player.struggle.helper, "p2");
  }
  f.run(.5);
  assert.ok(!f.there(ann).struggle.helpless && !ann.player.struggle.helpless);
  assert.ok(bo.events.some((e) => e.is === "pulled"));
});

test("someone who does not get loose dies, and everyone sees them wake in their bed", () => {
  const f = besieged(), { ann, bo } = f;
  f.pounce(ann);
  let dead = 0, moved = 0;
  const at = { ...ann.walker.p };
  f.run(11, () => {
    if (!ann.player.struggle.lost) return;
    dead += tick;
    moved = Math.max(moved, gap(ann.walker.p, at));
  });
  assert.ok(Math.abs(dead - 5) < .3, "dead for " + dead);
  assert.ok(moved < .1);
  for (const me of [ann, bo]) assert.equal(lost(me, ann), 1);
  const seat = ann.voyage.craft.seats.seat("p1"), bed = bedOf(seat, ann.voyage.craft.structure.plan);
  assert.ok(bed && seat === ann.player.bed && seat === f.there(ann).bed && seat === bo.voyage.craft.seats.seat("p1"));
  for (const p of [ann.walker.p, bo.voyage.riders.find((r) => r.player.id === "p1").walker.p]) assert.ok(gap(p, f.real(ann).p) < .05 && p.deck === bed.deck);
  assert.ok(!f.seen(bo, ann).struggle.helpless);
  ann.mirror.send({ do: "stand" });
  ann.move.x = ann.move.z = 1;
  f.run(1);
  assert.ok(!ann.voyage.craft.seats.seat("p1"));
});

test("an eagle carries someone off in front of their friends", () => {
  const f = besieged(), { ann, bo, ship } = f, { eagles } = ship.outdoors.flock;
  f.put(ann, { deck: 3, x: 0, z: 3 });
  f.run(1);
  assert.ok(f.real(ann).exposed);
  eagles.setEnabled(true);
  eagles.members.length = 1;
  const [e] = eagles.members, { p } = f.real(ann), feet = new Vector3(p.x, elevation(3), p.z);
  Object.assign(e, { phase: "grip", time: 0, catch: { victim: p, kind: "player", feet } });
  e.goal.copy(feet).setY(feet.y + 2.35);
  e.p.copy(e.goal);
  e.v.set(0, 0, 1);
  f.run(.5);
  assert.ok(ann.player.struggle.active && ann.player.struggle.attacker.catch.victim === ann.walker.p);
  let highest = 0, apart = 0;
  f.run(8, () => {
    const mine = ann.player.struggle.lost?.flight, theirs = f.seen(bo, ann).struggle.lost?.flight;
    if (mine?.phase === "lift") {
      highest = Math.max(highest, mine.offset.y);
      const { p } = ann.voyage.outdoors.flock.eagles.members[0];
      apart = Math.max(apart, new Vector3(ann.walker.p.x, feet.y + 2.35, ann.walker.p.z).add(mine.offset).distanceTo(p));
    }
    if (theirs) assert.ok(Number.isFinite(theirs.offset.length()));
  });
  assert.ok(highest > 5, "went up " + highest);
  assert.ok(apart < .6, "stays in its talons: " + apart);
  f.run(1.5);
  assert.equal(ann.voyage.craft.seats.seat("p1"), ann.player.bed);
});

test("the crew and animals are seen in the grip of things, and can be saved", () => {
  const f = besieged(), { ann, bo, ship } = f, { crew, pack, hunt } = ship.household;
  const m = crew.members[0];
  Object.assign(m, { deck: 0, x: 0, z: 1, down: 0, health: 1, anchor: "0,1", transit: "" });
  Object.assign(crew.tasks[0], { waypoint: null, goal: null, job: undefined });
  Object.assign(pack.dogs[0], { deck: 0, x: 1, z: 1, anchor: "1,1", transit: "" });
  Object.assign(pack.tasks[0], { waypoint: null, goal: null, shelter: null });
  const { horde } = ship.outdoors;
  for (const [n, victim] of [[1, m], [2, pack.prey[0]]]) horde.voices.push(Object.assign(puppet(n, ship.craft.structure.plan),
    { deck: 0, aboard: true, grounded: true, x: victim.x, z: victim.z, y: elevation(0) + .9, attacking: true, prey: victim, waypoint: { deck: 0, x: victim.x, z: victim.z } }));
  crew.step(tick, { hour: 14, jobs: () => [], defense: horde });
  hunt.step(tick, ship.craft.doors, horde);
  assert.ok(crew.held(0) && hunt.holds.length);
  f.run(1);
  const here = ann.voyage.household, hold = here.crew.held(0);
  assert.equal(hold.victim, here.crew.members[0]);
  assert.ok(hold.attacker.clasp.wrap > .5 && here.pack.tasks[0].held === here.hunt.holds[0]);
  assert.ok(Math.abs(hold.elapsed - crew.held(0).elapsed) < .3);
  const grip = crew.held(0).grip;
  for (let i = 0; i < 6; i++) {
    ann.mirror.send({ do: "pull", from: m.name });
    bo.mirror.send({ do: "pull", from: pack.dogs[0].name });
    f.run(.15);
  }
  assert.ok(!(crew.held(0)?.grip >= grip));
  f.run(1);
  assert.ok(!here.crew.held(0) && !here.pack.tasks[0].held && !here.hunt.holds.length);
});

test("nothing goes for someone whose connection dropped", () => {
  const f = besieged(), { ann } = f;
  f.pounce(ann);
  f.run(.3);
  ann.link.gone();
  f.run(.2);
  assert.ok(!f.there(ann).struggle.active);
});

test("shots hit what the shooter saw, not where it has got to", () => {
  const trails = new Trails(), a = { x: 0, y: 0, z: 0 };
  for (let i = 0; i <= 60; i++) { a.x = i / 10; trails.note(tick, [[a, a]]); }
  assert.ok(Math.abs(trails.back(a, .2).x + 1.2) < 1e-6);
  assert.equal(trails.back(a, 0).x, 0);
  assert.equal(trails.back({}, .2).x, 0);
  assert.ok(Math.abs(trails.back(a, 9).x + 3.6) < .11, "only so far back");
  const f = besieged(), { ann, ship } = f, { horde } = ship.outdoors;
  f.run(.5);
  assert.ok(f.there(ann).lag > .1 && f.there(ann).lag < .4, String(f.there(ann).lag));
  const runner = Object.assign(puppet(1, ship.craft.structure.plan), { x: 20, y: -4.42, z: 0 });
  const at = (z) => { runner.z = z; for (const [i, c] of runner.centers.entries()) c.set(20, -4 + (i ? 5 : 0), z); };
  horde.voices.push(runner);
  for (let i = 0; i <= 20; i++) { at(i / 5); horde.remember(tick); }
  const shoot = (z, ago) => horde.hit(new Vector3(10, -4, z), new Vector3(30, -4, z), 1, ago);
  assert.ok(!shoot(4 - .2 * 12, 0));
  assert.ok(!shoot(4, .2));
  assert.ok(shoot(4 - .2 * 12, .2));
  assert.ok(shoot(4, 0));
});
