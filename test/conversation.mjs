import { test } from "node:test";
import assert from "node:assert/strict";
import { Pack } from "../src/dogs.ts";
import { Crew, validCrew } from "../src/crew.ts";
import { crewLines } from "../src/crewLines.ts";
import { Voices } from "../src/voices.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";

const structure = new Structure(homeship());

function fixture() {
  const crew = new Crew(new Pack(new CabDoors(structure)));
  crew.reset(undefined, 18);
  for (const t of crew.tasks) t.job = undefined;
  crew.time = 1000;
  const who = (name) => crew.members.findIndex((m) => m.name === name);
  const m = (name) => crew.members[who(name)];
  const plan = (a, b) => crew.talks.plan(who(a), who(b));
  // Carry a whole conversation through, as text.
  const talk = (a, b) => {
    const chat = plan(a, b);
    chat.learn();
    crew.time += 60;
    return chat.turns.map((t) => crew.members[t.i].name + " " + t.key);
  };
  const fond = (a, b, affection) => {
    crew.bond(m(a), b).affection = affection;
    crew.bond(m(b), a).affection = affection;
  };
  return { crew, who, m, plan, talk, fond };
}

test("a death is news to whoever was not there, and passes from person to person", () => {
  const { m, talk, crew } = fixture();
  crew.bond(m("Dez"), "Willow").affection = 0.8;
  crew.bond(m("Theo"), "Willow").affection = 0.8;
  m("Mara").facts = { "lost:Willow": 990 };
  assert.deepEqual(talk("Mara", "Theo").slice(0, 2), ["Mara newsLost:Willow", "Theo shock"]);
  assert.equal(m("Theo").journal.counts["Theo / Lost / Willow"], 1);
  assert.ok(m("Theo").fear > 0);
  m("Theo").fear = 0;
  // Theo was told, and now tells Dez, whichever of them starts.
  assert.ok(talk("Dez", "Theo").includes("Theo newsLost:Willow"));
  assert.ok(m("Dez").facts["lost:Willow"]);
  m("Dez").fear = 0;
  assert.ok(!talk("Mara", "Dez").some((t) => /newsLost/.test(t)), "nobody is told twice");
  assert.equal(m("Imogen").facts?.["lost:Willow"], undefined);
});
test("word of a rescue raises your standing, first hand only", () => {
  const { m, talk } = fixture();
  m("Imogen").facts = { "saved:Imogen:Player": 990, "saved:Imogen:Dez": 991 };
  const heard = talk("Mara", "Imogen");
  assert.ok(heard.includes("Imogen newsDriver") && heard.includes("Imogen newsSavedBy:Dez") && heard.includes("Mara impressed"));
  assert.ok(m("Mara").bonds.Player.affection > 0.5 && m("Mara").bonds.Dez.affection > 0.5);
  assert.ok(!talk("Mara", "Theo").some((t) => /news(Driver|Saved)/.test(t)));
  // Nobody tells their rescuer the news.
  assert.ok(!talk("Imogen", "Dez").includes("Imogen newsSavedBy:Dez"));
});
test("hearing that someone is hurt sends people to see them, until they mend", () => {
  const { crew, m, talk } = fixture();
  Object.assign(m("Dez"), { health: 0.5 });
  m("Mara").facts = { "hurt:Dez": 990 };
  crew.bond(m("Theo"), "Dez").nextVisit = 5000;
  assert.ok(talk("Mara", "Theo").includes("Theo worry"));
  assert.equal(m("Theo").bonds.Dez.nextVisit, 0);
  m("Dez").fear = 0.6;
  const visit = talk("Theo", "Dez");
  assert.deepEqual(visit.slice(0, 3), ["Theo askHurt", "Dez sore", "Theo care"]);
  assert.ok(m("Dez").fear < 0.4 && m("Dez").bonds.Theo.affection > 0.5);
  assert.ok(!talk("Mara", "Theo").some((t) => /Hurt/.test(t)));
  m("Dez").health = 1;
  crew.step(0.25, { hour: 18, jobs: () => [] });
  assert.equal(m("Mara").facts["hurt:Dez"], undefined);
});
test("the knack of getting loose is taught once", () => {
  const { m, talk } = fixture();
  m("Dez").facts = { tip: 500 };
  assert.ok(talk("Dez", "Theo").includes("Theo noted"));
  assert.equal(m("Theo").facts.tip, 500);
  m("Dez").facts.tip = 700;
  assert.ok(!talk("Dez", "Theo").includes("Theo noted"));
});
test("friends ask about each other's day and answer with what really happened", () => {
  const { crew, who, talk } = fixture();
  crew.experience(who("Theo"), "Dez", "Rescued", 0.1);
  const chat = talk("Mara", "Theo");
  assert.deepEqual(chat, ["Mara askDay", "Theo day:hero", "Mara reactGood", "Theo askDay", "Mara day:quiet", "Theo glad"]);
});
test("stories go to friends, once each, with the last kept for close ones", () => {
  const { crew, talk, fond } = fixture();
  const stories = (n) => Array.from({ length: n }, () => talk("Mara", "Dez")).filter((t) => t[0]?.includes("story"));
  assert.equal(stories(10).length, 0, "not to someone they barely know");
  fond("Mara", "Dez", 0.65);
  const told = stories(24).map((t) => t[0]);
  assert.deepEqual([...told].sort(), ["Dez story:1:1", "Dez story:2:1", "Mara story:1:1", "Mara story:2:1"]);
  fond("Mara", "Dez", 0.95);
  const last = stories(12);
  assert.equal(last.length, 2);
  assert.deepEqual(last[0].map((t) => t.split(" ")[1]), ["story:3:1", "prompt", "story:3:2", "prompt", "story:3:3", "moved"]);
  const save = crew.save();
  assert.ok(validCrew(save));
  assert.ok(!validCrew({ ...save, members: save.members.map((m) => ({ ...m, facts: { x: "y" } })) }));
  assert.ok(validCrew({ ...save, members: save.members.map(({ facts, ...m }) => m) }));
});
test("every turn a conversation can take has a line, and all of it is heard in order", () => {
  for (const [name, lines] of Object.entries(crewLines))
    for (const key of ["askHealth", "askHurt", "fine", "sore", "weary", "rattled", "glad", "care", "askDay", "reactGood", "reactBad",
      "shock", "impressed", "proud", "worry", "noted", "prompt", "laugh", "moved", "newsTip", "newsDriver"]) assert.ok(lines[key], name + " " + key);
  const { crew, who, plan, fond } = fixture();
  fond("Imogen", "Theo", 0.7);
  crew.talks.plan(who("Imogen"), who("Theo"));
  const chat = plan("Imogen", "Theo");
  assert.match(chat.turns[0].key, /^story/);
  const voices = new Voices(crew, { alive: () => true, hears: () => true, night: () => false }), spoken = [];
  voices.onSpeak = (s) => spoken.push(s.name);
  assert.ok(voices.converse(who("Imogen"), who("Theo"), chat.turns));
  for (let t = 0; t < chat.seconds + 1; t += 0.05) voices.step(0.05);
  assert.deepEqual(spoken, chat.turns.map((t) => crew.members[t.i].name));
});
test("small talk waits until a conversation is over", () => {
  const { crew, who, plan } = fixture();
  const voices = new Voices(crew, { alive: () => true, hears: () => true, night: () => false }), spoken = [];
  voices.onSpeak = (s) => spoken.push(s.name);
  const chat = plan("Mara", "Theo");
  voices.converse(who("Mara"), who("Theo"), chat.turns);
  voices.step(0.05);
  voices.step(chat.turns.length);
  voices.say(who("Dez"), "new", [], { level: 1 });
  for (let t = 0; t < 4; t += 0.05) voices.step(0.05);
  assert.deepEqual(spoken.slice(0, 2), ["Mara", "Theo"]);
  assert.ok(!spoken.slice(0, 3).includes("Dez"));
});
test("being called away ends the talk before anything is learned", () => {
  const { crew, who, m } = fixture();
  m("Mara").facts = { "lost:Willow": 990 };
  let chatting = 0;
  crew.onTalk = (i, j, chat) => { chatting++; return chat.seconds; };
  const a = who("Mara"), b = who("Theo");
  const [here, there] = ["0,0", "0,-1"].map((k) => crew.map.cells.get(k));
  Object.assign(m("Mara"), { ...here, anchor: "0,0", transit: "" });
  Object.assign(m("Theo"), { ...there, anchor: "0,-1", transit: "" });
  crew.members.forEach((o, i) => { if (i !== a && i !== b) o.down = 1e9; });
  Object.assign(m("Mara"), { social: 1, explore: 0, play: 0, duty: 0 });
  for (let k = 0; k < 60 * 60 && !chatting; k++) crew.step(1 / 60, { hour: 18, jobs: () => [] });
  assert.ok(chatting);
  const alarm = { id: "x", kind: "Watch", label: "Alarm", critical: true, urgency: 9, seconds: 5, at: crew.map.cells.get("0,-7") };
  const alarm2 = { ...alarm, id: "y", at: crew.map.cells.get("0,-8") };
  for (let k = 0; k < 120; k++) crew.step(1 / 60, { hour: 18, jobs: () => [alarm, alarm2] });
  assert.equal(m("Theo").facts?.["lost:Willow"], undefined);
});
