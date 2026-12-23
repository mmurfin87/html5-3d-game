import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { Pack } from "../src/dogs.ts";
import { Crew, roster, validCrew } from "../src/crew.ts";
import { captionOnly, crewLines } from "../src/crewLines.ts";
import { Voices } from "../src/voices.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";

const structure = new Structure(homeship());

function fixture(around = {}) {
  const crew = new Crew(new Pack(new CabDoors(structure)));
  crew.reset(undefined, 18);
  // Everyone is up, calm and well.
  for (const t of crew.tasks) t.job = undefined;
  const spoken = [];
  const voices = new Voices(crew, { alive: () => true, hears: () => true, night: () => false, ...around });
  voices.onSpeak = (s) => spoken.push(s);
  const wait = (seconds) => { for (let i = 0; i < seconds * 20; i++) voices.step(0.05); };
  const who = (name) => crew.members.findIndex((m) => m.name === name);
  const last = () => spoken.at(-1)?.clip;
  return { crew, voices, spoken, wait, who, last };
}
const all = Object.entries(crewLines).flatMap(([who, keys]) =>
  Object.entries(keys).flatMap(([key, lines]) => lines.map((l) => ({ who, key, clip: l[0], text: l[1], seconds: l[2] }))));

test("every line has its own recording and nothing is left over", () => {
  const files = readdirSync(new URL("../public/voices/", import.meta.url)).sort();
  const recorded = all.filter((l) => !captionOnly(l.clip));
  assert.deepEqual(files, recorded.map((l) => l.clip + ".mp3").sort());
  for (const l of recorded) {
    const bytes = readFileSync(new URL("../public/voices/" + l.clip + ".mp3", import.meta.url));
    assert.ok(bytes.length > 1500, l.clip);
    // 48 kbit/s, so size gives the length.
    assert.ok(Math.abs(bytes.length / 6000 - l.seconds) < 0.35, l.clip + " " + bytes.length / 6000 + " " + l.seconds);
  }
});
test("everyone can answer every kind of moment", () => {
  const kinds = new Set(all.map((l) => l.key).filter((k) => !/:|^close$/.test(k)));
  for (const { name } of roster) {
    for (const k of kinds) if (!["breaker", "watch"].includes(k)) assert.ok(crewLines[name][k], name + " " + k);
    for (const other of roster) if (other.name !== name)
      for (const k of ["rescue:", "freedBy:", "grieve:", "newsBreach:"]) assert.ok(crewLines[name][k + other.name], name + " " + k + other.name);
  }
  // Every opening line has its answer.
  for (const { who, key } of all) {
    const [kind, to, n] = key.split(":");
    if (n) if (kind === "pair" || kind === "close") assert.ok(crewLines[to]["reply:" + who + ":" + n], who + " " + key);
  }
});
test("a skitter on your head cuts off small talk, and nothing talks over the scream", () => {
  const { crew, voices, spoken, wait, who } = fixture();
  const dez = who("Dez"), mara = who("Mara");
  voices.say(dez, "new", [], { level: 1 });
  wait(0.1);
  assert.match(spoken.at(-1).clip, /^dez-/);
  crew.held = (i) => i === mara ? {} : undefined;
  voices.say(mara, "pounced");
  wait(0.05);
  assert.equal(spoken.at(-1).clip, "mara-pounced-1");
  voices.say(dez, "rescue:Mara");
  wait(0.3);
  assert.equal(spoken.at(-1).clip, "mara-pounced-1");
  wait(3);
  assert.equal(spoken.at(-1).clip, "dez-rescue-mara-1");
});
test("nobody repeats the same scream with every bite", () => {
  const { crew, voices, spoken, wait, who } = fixture();
  const theo = who("Theo");
  crew.held = (i) => i === theo ? {} : undefined;
  for (let k = 0; k < 6; k++) { voices.say(theo, "bitten"); wait(2); }
  assert.equal(spoken.length, 1);
});
test("a rescue is remembered once, even through a save", () => {
  const { crew, voices, wait, who, last } = fixture();
  const mara = who("Mara");
  const meet = () => { voices.greet(mara, "p1", 0); wait(8); };
  meet();
  assert.equal(last(), "mara-meet-1");
  crew.experience(mara, "p1", "Rescued by", 0.1);
  meet();
  assert.equal(last(), "mara-memory-saved-1");
  meet();
  assert.match(last(), /^mara-new-/);
  const save = crew.save();
  assert.ok(validCrew(save));
  crew.reset(save, 18);
  crew.tasks.forEach((t) => { t.job = undefined; });
  meet();
  assert.match(last(), /^mara-new-/);
  crew.experience(mara, "p1", "Rescued by", 0.1);
  meet();
  assert.equal(last(), "mara-memory-saved-1");
  assert.ok(!validCrew({ ...save, members: save.members.map((m) => ({ ...m, said: { met: -1 } })) }));
  assert.ok(validCrew({ ...save, members: save.members.map(({ said, ...m }) => m) }));
});
test("friendship and state change what you hear", () => {
  const { crew, voices, wait, who, last } = fixture();
  const i = who("Imogen"), m = crew.members[i];
  m.said = { "met:p1": 1 };
  const hear = () => { voices.greet(i, "p1", 0); wait(8); return last(); };
  assert.match(hear(), /-new-/);
  m.bonds.p1 = { affection: 0.7, trust: 0.5, nextVisit: 0 };
  assert.match(hear(), /-friend-/);
  m.bonds.p1.affection = 0.85;
  assert.match(hear(), /-close-/);
  m.fear = 0.6;
  assert.match(hear(), /-shaken-/);
  m.health = 0.3;
  assert.match(hear(), /-hurt-/);
});
test("nobody mentions a pet that is gone, except to mourn it", () => {
  const { crew, voices, spoken, wait, who } = fixture({ alive: (n) => !["Biscuit", "cat", "Miso", "Soot"].includes(n) });
  const theo = who("Theo");
  crew.members[theo].said = { "met:p1": 1 };
  for (let k = 0; k < 6; k++) { voices.greet(theo, "p1", 0); wait(8); voices.reset(); voices.say(theo, "thunder", [], { level: 1 }); wait(8); }
  assert.ok(spoken.length > 8);
  assert.ok(spoken.every((s) => !/Biscuit|cat/i.test(s.text)));
  crew.experience(theo, "Biscuit", "Lost", 0);
  voices.reset();
  wait(50);
  assert.equal(spoken.filter((s) => s.clip === "theo-lost-biscuit-1").length, 1);
});
test("one person starts, the other answers, and sleepers stay silent", () => {
  const { crew, voices, spoken, wait, who } = fixture();
  voices.converse(who("Dez"), who("Mara"));
  wait(10);
  assert.equal(spoken.length, 2);
  assert.notEqual(spoken[0].name, spoken[1].name);
  assert.match(spoken[1].clip, /-reply-/);
  crew.asleep = () => true;
  assert.equal(voices.witness(), -1);
  assert.ok(!voices.say(who("Dez"), "swarm"));
});
test("a long journey stays quiet enough to live with", () => {
  const { voices, spoken, wait } = fixture({ weather: () => "rain" });
  wait(300);
  assert.ok(spoken.length >= 3 && spoken.length <= 8, String(spoken.length));
});
