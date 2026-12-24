import { test } from "node:test";
import assert from "node:assert/strict";
import { Group, Scene, Vector3 } from "three";
import { Pack } from "../src/dogs.ts";
import { Crew } from "../src/crew.ts";
import { horde } from "./support/staged.mjs";
import { nearestTarget } from "../src/autoAim.ts";
import { Struggle, requiredPresses } from "../src/struggle.ts";
import { underside } from "../src/skitter.ts";
import { Structure, Walker, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { Company } from "../src/company.ts";
import { Hunt } from "../src/hunt.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { Henhouse } from "../src/henhouse.ts";
import { hands } from "./support/hands.mjs";
import { stepDoors } from "./support/walk.mjs";

// How pets and crew treat more than one player.
const structure = new Structure(homeship());
const player = (n, x, z, deck = 0) => ({ name: `p${n}`, x, z, deck });
const flat = (a, b) => a.deck === b.deck ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
const advance = (pack, seconds, players) => {
  for (let i = 0; i < seconds * 60; i++) {
    pack.step(1 / 60, players, 1);
    for (const p of players) stepDoors(pack.doors, p, 0, 0, 1 / 60);
  }
};

test("pets come to whoever called, wherever they are in the list", () => {
  for (const [caller, other] of [[0, 1], [1, 0]]) {
    const pack = new Pack(new CabDoors(structure)), players = [player(1, 0, -5), player(2, 0, 5)];
    pack.sound("Call", 1, undefined, players[caller].name);
    let met = false;
    for (let i = 0; i < 40 && !met; i++) {
      advance(pack, 0.25, players);
      met = pack.dogs.some((d, k) => pack.tasks[k].target === "Call" && pack.tasks[k].arrived > 0 && flat(d, players[caller]) < 1.6);
      assert.ok(!pack.dogs.some((d, k) => pack.tasks[k].target === "Call" && pack.tasks[k].arrived > 0 && flat(d, players[other]) < 1.6));
    }
    assert.ok(met, players[caller].name);
  }
});

test("a pet that came to a call follows its caller, not the other player", () => {
  const pack = new Pack(new CabDoors(structure)), players = [player(1, 0, -5), player(2, 0, 5)];
  pack.sound("Call", 1, undefined, "p2");
  let i = -1;
  for (let n = 0; n < 60 && i < 0; n++) {
    advance(pack, 0.25, players);
    i = pack.tasks.findIndex((t) => t.target === "Call" && t.arrived > 0);
  }
  assert.ok(i >= 0);
  // The first player pacing about does not lead it away.
  for (let n = 0; n < 4; n++) {
    players[0].x += n % 2 ? 0.5 : -0.5;
    advance(pack, 0.25, players);
  }
  assert.notEqual(pack.tasks[i].target, "p1");
  for (let n = 0; n < 8; n++) {
    players[1].z -= 0.25;
    advance(pack, 0.25, players);
  }
  assert.deepEqual([pack.tasks[i].action, pack.tasks[i].target], ["Follow", "p2"]);
  // Someone who leaves is forgotten, and the pet finds something else to do.
  players.pop();
  advance(pack, 0.5, players);
  assert.notEqual(pack.tasks[i].target, "p2");
});

test("pets get to know each player they spend time with, and one player's absence changes nothing for the other", () => {
  const pack = new Pack(new CabDoors(structure)), d = pack.dogs[0];
  const beside = (n) => ({ ...player(n, d.x + (n === 1 ? 0.5 : -0.5), d.z), deck: d.deck });
  const players = [beside(1), beside(2), player(3, 0, -13, -2)];
  for (let i = 0; i < 20; i++) pack.interactions(players);
  assert.ok(pack.tasks[0].contact.p1 > 1 && pack.tasks[0].contact.p2 > 1);
  assert.equal(pack.tasks[0].contact.p3, 0);
});

// Everyone but one crew member is out cold.
function crewed(name, x, z) {
  const pack = new Pack(new CabDoors(structure)), crew = new Crew(pack), said = [], notices = [];
  crew.cue = (i, key) => said.push(key);
  crew.notice = (m) => notices.push(m);
  crew.reset(undefined, 14);
  const i = crew.members.findIndex((m) => m.name === name), m = crew.members[i];
  crew.members.forEach((o, k) => { if (k !== i) o.down = 1e9; });
  Object.assign(m, { x, z, deck: 0, anchor: x + "," + z, transit: "", fear: 0 });
  Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null, arrived: 0, paused: 0 });
  return { crew, pack, i, m, said, notices };
}
const passenger = (n, x, z) => ({ id: `p${n}`, at: { x, z, deck: 0 }, struggle: new Struggle() });

test("crew walk over to talk with each player, and remember them separately", () => {
  const f = crewed("Mara", 0, -4), players = [passenger(1, 1, -5), passenger(2, 0, 0)], greeted = [];
  f.crew.onGreet = (i, id) => greeted.push(id);
  for (let k = 0; k < 60 * 60 && new Set(greeted).size < 2; k++) {
    Object.assign(f.m, { social: 1, energy: 1, duty: 0, play: 0, explore: 0 });
    f.crew.step(1 / 60, { players, hour: 14, jobs: () => [] });
    for (const { at } of players) stepDoors(f.pack.doors, at, 0, 0, 1 / 60);
  }
  assert.deepEqual([...new Set(greeted)].sort(), ["p1", "p2"]);
  assert.ok(f.m.bonds.p1.affection > 0.5 && f.m.bonds.p2.affection > 0.5);
});

// Two players, with a skitter on each one named.
function mauled(name, ...held) {
  const f = crewed(name, 0, -4), h = horde(new Scene(), structure, []);
  const players = [passenger(1, 0, 0), passenger(2, 0, 3)];
  const attackers = held.map((n) => {
    h.spawnSkitter();
    const a = h.voices.at(-1), { at, struggle } = players[n - 1];
    Object.assign(a, { x: at.x, z: at.z + 0.3, deck: 0, aboard: true, attacking: true, mark: `p${n}`, y: underside(0, 0), surface: Math.PI, tuck: 1, waypoint: { deck: 0, x: 0, z: at.z } });
    struggle.step(1 / 60, [a], true, at, f.pack.doors);
    assert.ok(struggle.active);
    return a;
  });
  const run = (seconds, done) => {
    for (let k = 0; k < seconds * 60; k++) {
      h.step(1 / 60, 0, false, undefined, undefined, undefined, players.map((p) => ({ ...p.at, id: p.id, guarded: true })), 0, f.pack.doors);
      for (const p of players) p.struggle.step(1 / 60, [], true, p.at, f.pack.doors);
      f.crew.step(1 / 60, { players, hour: 14, jobs: () => [], defense: h });
      for (const { at } of players) stepDoors(f.pack.doors, at, 0, 0, 1 / 60);
      if (done?.()) return true;
    }
  };
  return { ...f, h, players, attackers, run };
}

test("crew pull attackers off any player, and are thanked by the right one", () => {
  const f = mauled("Dez", 2);
  assert.ok(f.run(20, () => !f.players[1].struggle.active), "freed");
  f.run(0.2);
  assert.ok(f.notices.includes("Dez got the skitter off p2"), f.notices.join());
  assert.equal(f.m.journal.counts["Dez / Rescued / p2"], 1);
  assert.equal(f.m.bonds.p1, undefined);

  const g = mauled("Dez", 1, 2);
  assert.ok(g.run(40, () => g.players.every((p) => !p.struggle.active)), "both let go");
  g.run(0.2);
  // There is only time to reach one of them.
  const [lost] = g.players.filter((p) => p.struggle.lost), [saved] = g.players.filter((p) => !p.struggle.lost);
  assert.ok(lost && saved);
  assert.deepEqual(g.notices.filter((n) => n.includes("got the")), ["Dez got the skitter off " + saved.id]);
});

test("one player can pull an attacker off another within reach", () => {
  const f = mauled("Dez", 2);
  f.m.down = 1e9;
  const [ann, bo] = f.players, hands = () => ({ ...ann.at, name: "p1" });
  f.run(0.3);
  assert.equal(f.crew.aidable(hands()).length, 0, "too far away");
  ann.at.z = 2;
  assert.deepEqual(f.crew.aidable(hands()), [bo]);
  assert.equal(f.crew.aidable({ ...bo.at, name: "p2" }).length, 0, "nobody helps themselves this way");
  bo.struggle.press();
  for (let n = 1; n < requiredPresses; n++) f.crew.aid(hands(), "p2");
  assert.ok(f.run(1, () => !bo.struggle.active));
  assert.deepEqual(f.notices, ["p1 got the skitter off p2"]);
});

test("an attacker is hidden only from the player it holds, and others can shoot it off", () => {
  const f = mauled("Dez", 2), [a] = f.attackers;
  f.m.down = 1e9;
  const drawn = () => {
    let n = 0;
    f.h.step(0, 0);
    f.h.mesh.traverse((o) => { if (o.isInstancedMesh) n += o.count; });
    return n;
  };
  f.h.eye.viewer = "p2";
  assert.equal(drawn(), 0);
  f.h.eye.viewer = "p1";
  assert.ok(drawn() > 0);
  const hand = new Vector3(0, 0.75, 1), p = f.players[0].at;
  Object.assign(p, { z: 1 });
  const aim = nearestTarget(hand, { p, doors: f.pack.doors, structure }, f.h.voices);
  assert.equal(aim, a.centers[1]);
  const end = hand.clone().add(aim.clone().sub(hand).multiplyScalar(1.5));
  for (let n = 0; n < 12 && !a.delay; n++) {
    f.h.step(0, 0);
    const c = a.centers.find((_, j) => !(a.missing & (1 << j)));
    f.h.hit(hand, hand.clone().add(c.clone().sub(hand).multiplyScalar(1.5)));
  }
  assert.ok(a.delay, "killed");
  assert.ok(f.run(0.1, () => !f.players[1].struggle.active));
});

// Two players sending commands to the same crew and animals.
function visitors(name = "Dez") {
  const f = crewed(name, 0, -4), animals = [], events = [];
  const hunt = new Hunt(() => animals);
  const flock = new Henhouse(structure);
  const company = new Company(f.pack, flock, f.crew, hunt);
  company.onPet = (who, name) => events.push(who.name + " pets " + name);
  company.onTalk = (who, name) => events.push(who.name + " talks to " + name);
  company.onPull = (who, name) => events.push(who.name + " pulls at " + name);
  company.onOrder = (who, on) => events.push(who.name + (on ? " holds fire" : " frees fire"));
  const world = new World(), craft = new Vehicle(structure);
  const [ann, bo] = ["Ann", "Bo"].map((name) => {
    const walker = new Walker({ x: 0, z: 5, deck: 0 }, craft);
    return { walker, ...hands(walker, world, name, company) };
  });
  return { ...f, animals, hunt, flock, company, events, ann, bo };
}

test("players pet and talk only within reach, and each is remembered by ID", () => {
  const f = visitors(), { ann, bo, events } = f, dog = f.pack.dogs[0];
  Object.assign(dog, { x: 0, z: -5, deck: 0 });
  const wishes = [{ do: "pet", name: dog.name }, { do: "talk", to: "Dez" }, { do: "pet", name: "Poppy" }, { do: "pet", name: "Nobody" }, { do: "talk", to: "Nobody" }];
  for (const w of wishes) ann.send(w);
  assert.deepEqual(events, [], "too far away, or no such name");
  Object.assign(bo.walker.p, { x: 0, z: -4.5 });
  for (const w of wishes) bo.send(w);
  assert.deepEqual(events, ["p2 pets " + dog.name, "p2 talks to Dez"]);
  assert.ok(dog.bonds.p2 && !dog.bonds.p1);
  assert.ok(f.m.bonds.p2 && !f.m.bonds.p1);
  // A pet wants a rest before the next one.
  bo.send(wishes[0]);
  assert.equal(events.length, 2);
  Object.assign(ann.walker.p, { x: 1, z: 3, deck: 2 });
  ann.send(wishes[2]);
  ann.send(wishes[2]);
  assert.deepEqual(events.slice(2), ["p1 pets Poppy"]);
  assert.equal(f.flock.save().sounds.cluck, 1);
});

test("a call brings the pets to whoever made it, unless they are on the road", () => {
  const f = visitors();
  Object.assign(f.ann.walker.p, { x: 0, z: -13, deck: -2 });
  f.ann.send({ do: "call" });
  assert.ok(f.pack.tasks.every((t) => t.signal !== "Call"));
  f.bo.send({ do: "call" });
  assert.ok(f.pack.tasks.some((t) => t.signal === "Call"));
  assert.ok(f.pack.tasks.every((t) => t.caller === "p2"));
});

test("any player can order the crew to hold fire, even with something on their face", () => {
  const f = visitors();
  f.ann.me.struggle.seize({ clutching: true, p: { x: 0, y: 0, z: 0 }, letGo() {} });
  f.ann.send({ do: "holdFire", on: true });
  f.bo.send({ do: "holdFire", on: true });
  assert.ok(f.crew.holdFire);
  f.bo.send({ do: "holdFire", on: false });
  assert.deepEqual([f.crew.holdFire, f.events], [false, ["p1 holds fire", "p2 frees fire"]]);
  // But they have no hands free for anyone else.
  Object.assign(f.ann.walker.p, { x: 0, z: -4.5 });
  f.ann.send({ do: "talk", to: "Dez" });
  assert.equal(f.events.length, 2);
});

test("players pull attackers off animals and each other within reach", () => {
  const f = visitors(), { ann, bo, events } = f;
  const hold = { latched: true, meal: 0, victim: { name: "Miso", x: 0, z: -4, deck: 0 }, pulls: [], loosen(n, by) { this.pulls.push(by); } };
  f.hunt.holds.push(hold);
  ann.send({ do: "pull", from: "Miso" });
  assert.deepEqual([hold.pulls, events], [[], []]);
  Object.assign(ann.walker.p, { x: 0, z: -5 });
  ann.send({ do: "pull", from: "Miso" });
  ann.send({ do: "pull", from: "Dez" });
  assert.deepEqual([hold.pulls, events], [["p1"], ["p1 pulls at Miso"]], "nothing has Dez");
  hold.meal = 1;
  ann.send({ do: "pull", from: "Miso" });
  assert.equal(hold.pulls.length, 1, "too late");

  const s = bo.me.struggle, at = bo.walker.p;
  Object.assign(at, { x: 0, z: -4 });
  s.seize({ clutching: true, p: { x: 0, y: 0, z: 0 }, letGo() {} });
  s.elapsed = 1;
  f.crew.players = [{ id: "p1", at: ann.walker.p, struggle: ann.me.struggle }, { id: "p2", at, struggle: s }];
  ann.send({ do: "pull", from: "p2" });
  ann.send({ do: "pull", from: "p1" });
  bo.send({ do: "pull", from: "p2" });
  assert.deepEqual([s.pried, s.helper], [1, "p1"]);
});
