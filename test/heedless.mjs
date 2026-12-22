import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Pack } from "../src/dogs.ts";
import { Crew, validCrew } from "../src/crew.ts";
import { doorJobs } from "../src/crewJobs.ts";
import { Hunt } from "../src/hunt.ts";
import { horde } from "../src/horde.ts";
import { elevation } from "../src/model.ts";
import { CabDoors } from "../src/doors.ts";
import { Structure, homeship } from "../src/ship.ts";
import { stepDoors } from "./support/walk.mjs";

const structure = new Structure(homeship());
const away = { x: 0, z: -13, deck: -2 };
const patio = { x: 3, z: -8 };

// Scout is on the patio in a lockdown, with some of the crew in the cab.
function fixture({ keep = ["Theo"], pet = "Scout", raiders = 5, skitter = true } = {}) {
  const pack = new Pack(new CabDoors(structure)), crew = new Crew(pack), h = horde(new T.Scene(), structure, []);
  const hunt = new Hunt(() => pack.prey.filter((a) => a.name === pet)), { doors } = pack;
  crew.hunt = hunt;
  const jobs = doorJobs(crew), cues = [], log = [];
  crew.cue = (i, key) => cues.push(crew.members[i].name + " " + key);
  crew.notice = (text) => log.push(text);
  const who = (name) => crew.members.findIndex((m) => m.name === name);
  crew.members.forEach((m, i) => { m.down = keep.includes(m.name) ? 0 : 1e9; crew.tasks[i].job = undefined; });
  function put(name, x, z, deck = 0) {
    const i = who(name), id = (deck ? deck + ":" : "") + x + "," + z;
    assert.ok(crew.map.cells.has(id), id);
    Object.assign(crew.members[i], { x, z, deck, anchor: id, transit: "" });
    Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null, arrived: 0 });
    return crew.members[i];
  }
  keep.forEach((name, k) => put(name, 0, -8 + (k ? 1 : 0)));
  const k = pack.dogs.findIndex((d) => d.name === pet);
  Object.assign(pack.dogs[k], { ...patio, deck: 0, anchor: patio.x + "," + patio.z, transit: "" });
  // A swarm at the foot of the hull, and one of them already on the patio.
  for (let i = 0; i < raiders; i++) h.spawnGroup({ x: 9, z: -9 + i, count: 1, heading: 0, skitter: true });
  h.spawnGroup({ x: 0, z: 0, count: 1, heading: 0, skitter });
  const grabber = Object.assign(h.voices.at(-1), {
    x: 4, z: -8, deck: 0, aboard: true, waypoint: { deck: 0, x: 4, z: -8 }, cycle: 0, y: elevation(0),
  });
  const door = (name) => doors.leaves.find((d) => d.name === name);
  function seize() {
    const victim = pack.prey.find((a) => a.name === pet);
    Object.assign(grabber, { prey: victim, attacking: true });
    hunt.step(1 / 60, doors, h);
    assert.equal(hunt.holds.length, 1);
  }
  // Without a horde step the raiders hold their ground.
  function run(seconds, each, live = false) {
    for (let i = 0; i < seconds * 60; i++) {
      if (live) h.step(1 / 60, 0, false, undefined, undefined, undefined, undefined, 0, undefined, doors,
        undefined, undefined, undefined, [...crew.prey, ...hunt.prey]);
      hunt.step(1 / 60, doors, h);
      crew.step(1 / 60, { hour: 14, jobs, defense: h });
      stepDoors(doors, away, 0, 0, 1 / 60);
      if (each?.()) return true;
    }
  }
  doors.lockdown();
  run(0.1);
  return { pack, crew, h, hunt, doors, door, who, put, run, seize, cues, log, grabber,
    dog: pack.dogs[k], outside: (name) => crew.lockdown.outside(crew.map.cells.get(crew.members[who(name)].anchor)) };
}

test("Theo runs out for Scout, leaves the door open, and saves him", () => {
  const f = fixture();
  assert.ok(f.doors.locked && f.crew.lockdown.swarm);
  f.seize();
  assert.ok(f.run(6, () => f.outside("Theo")));
  assert.ok(f.cues.includes("Theo petGrabbed:dog"));
  const open = f.doors.leaves.filter((d) => d.ajar);
  assert.ok(open.length);
  assert.match(f.log.join(), /Theo left the .* door open to save Scout!/);
  assert.ok(f.run(12, () => !f.hunt.holds.length));
  assert.ok(!f.dog.dead);
  assert.ok(open.some((d) => d.ajar), "still open behind him");
  assert.ok(f.crew.members[f.who("Theo")].journal.recent.some((e) => e.kind === "Broke lockdown"));
});

test("Skitters come in through the door he left open", () => {
  const f = fixture();
  f.seize();
  f.run(8, () => f.outside("Theo"));
  assert.ok(f.run(60, () => f.crew.breaches.open.some((b) => b.entered.size), true));
});

test("Mara obeys the lockdown, and love decides for Dez", () => {
  const mara = fixture({ keep: ["Mara"] });
  mara.seize();
  mara.run(5);
  assert.ok(!mara.outside("Mara") && !mara.doors.leaves.some((d) => d.ajar));
  for (const [affection, goes] of [[0.5, false], [0.9, true]]) {
    const f = fixture({ keep: ["Dez"] }), i = f.who("Dez");
    f.crew.bond(f.crew.members[i], "Scout").affection = affection;
    f.seize();
    f.run(6, () => f.outside("Dez"));
    assert.equal(f.outside("Dez"), goes);
  }
});

test("They would do it for a dear friend too, but not for an acquaintance", () => {
  const { crew, who } = fixture(), mara = who("Mara");
  crew.members[mara].down = 0;
  crew.bond(crew.members[mara], "Dez").affection = 0.95;
  assert.ok(crew.heedless(mara, { name: "Dez" }) > 0);
  assert.ok(crew.heedless(mara, { name: "Imogen" }) < 0);
  assert.ok(crew.heedless(mara, { name: "Player" }) < 0);
});

test("A zombie holding a dog is reason enough, in the player's own lockdown", () => {
  const f = fixture({ raiders: 0, skitter: false });
  assert.ok(!f.crew.lockdown.alarm);
  f.seize();
  assert.ok(f.run(6, () => f.outside("Theo")));
  assert.ok(f.doors.leaves.some((d) => d.ajar));
});

test("Someone shuts the door behind him, sooner if they do not trust him", () => {
  const shutAfter = (trust) => {
    const f = fixture({ keep: ["Theo", "Mara"] });
    f.crew.bond(f.crew.members[f.who("Mara")], "Theo").trust = trust;
    f.seize();
    f.run(6, () => f.doors.leaves.some((d) => d.ajar));
    const from = f.crew.time;
    assert.ok(f.run(20, () => !f.doors.leaves.some((d) => d.ajar)), "shut again");
    assert.ok(f.cues.includes("Mara sealed") && !f.outside("Mara"));
    return f.crew.time - from;
  };
  assert.ok(shutAfter(0.05) < shutAfter(0.95));
});

test("One press shuts a door left open, and an alarm's end tidies up", () => {
  const { doors, crew, door } = fixture(), d = door("Patio");
  crew.lockdown.breach(d);
  assert.ok(d.manualOpen);
  d.press();
  assert.ok(!d.manualOpen && !d.ajar && d.mode === "Manual");
  crew.lockdown.breach(d);
  crew.lockdown.reset();
  assert.ok(!d.manualOpen && !d.ajar && !doors.auto);
});

test("Trust falls further than affection, worse outcomes cost more, and saving a loved one softens it", () => {
  const loss = (outcome, saved = true, love = 0.5) => {
    const { crew, who } = fixture(), m = crew.members[who("Mara")];
    crew.bond(m, "Scout").affection = love;
    crew.breaches.judge("Mara", "Theo", "Scout", outcome, saved);
    const b = crew.bond(m, "Theo");
    return [0.5 - b.trust, 0.5 - b.affection];
  };
  const [trust, affection] = loss("close");
  assert.ok(trust > 3 * affection && affection > 0);
  assert.ok(loss("boarded")[0] > trust && loss("hurt")[0] > loss("boarded")[0]);
  assert.ok(loss("hurt", true, 0.9)[0] < loss("hurt")[0] && loss("hurt", false)[0] > loss("hurt")[0]);
});

test("Only witnesses hold it against him until word gets round", () => {
  const f = fixture({ keep: ["Theo", "Mara"] }), { crew } = f;
  const mara = f.who("Mara"), dez = f.who("Dez"), theo = f.who("Theo");
  f.seize();
  f.run(6, () => f.doors.leaves.some((d) => d.ajar));
  assert.ok(f.cues.includes("Mara breach"));
  assert.ok(f.run(95, () => !crew.breaches.open.length));
  const trust = (i) => crew.bond(crew.members[i], "Theo").trust;
  assert.ok(trust(mara) < 0.5);
  assert.equal(trust(dez), 0.5);
  crew.members[dez].down = 0;
  const chat = crew.talks.plan(mara, dez);
  assert.ok(chat.turns.some((t) => t.key === "newsBreach:Theo"));
  chat.learn();
  assert.ok(trust(dez) < 0.5 && trust(dez) > trust(mara));
  // Clearing the air mends some of it, once.
  const before = trust(mara), talk = crew.talks.plan(mara, theo);
  assert.deepEqual(talk.turns.filter((t) => ["scold", "sorry"].includes(t.key)).map((t) => t.key), ["scold", "sorry"]);
  talk.learn();
  assert.ok(trust(mara) > before);
  assert.ok(!crew.talks.plan(mara, theo).turns.some((t) => t.key === "scold"));
  assert.ok(validCrew(crew.save()));
});
