import { test } from "node:test";
import assert from "node:assert/strict";
import { Struggle } from "../src/struggle.ts";
import { Crew, validCrew } from "../src/crew.ts";
import { petBird, birdResponse, newFlock } from "../src/chickens.ts";
import { Pack, validPack } from "../src/dogs.ts";
import { CabDoors } from "../src/doors.ts";
import { isPlayer, namePlayer } from "../src/player.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Voices } from "../src/voices.ts";
import { World } from "../src/world.ts";

const structure = new Structure(homeship());
const crewed = () => new Crew(new Pack(new CabDoors(structure)));

test("a world hands out IDs once each and puts them into words for the reader", () => {
  const world = new World(), ann = world.join("Ann"), bo = world.join("Bo");
  assert.deepEqual([ann.id, bo.id], ["p1", "p2"]);
  assert.ok(ann.struggle !== bo.struggle && ann.loadout !== bo.loadout);
  const text = "p1 got the skitter off p2";
  assert.equal(world.describe(text, ann), "You got the skitter off Bo");
  assert.equal(world.describe(text, bo), "Ann got the skitter off you");
  assert.equal(world.describe("p12 saved Miso", ann), "someone saved Miso");
  assert.equal(world.describe("Talking with p2", bo), "Talking with you");
  assert.ok(isPlayer("p10") && !["p0", "p", "Player", "Mara", "", undefined].some(isPlayer));
});

test("older saves name their only player p1 wherever they were remembered", () => {
  const old = {
    bonds: { Mara: 1, Player: 2 },
    counts: { "Mara / Rescued by / Player": 3, "Mara / Saw you save / You saved Miso": 1, "Theo / Talked / Player": 1,
      "Dez / Heard / Theo said you had saved Imogen": 1 },
    facts: { "saved:Imogen:Player": 9, "breach:Mara:Player:harm:saved": 4 },
    values: { "Follow Player": 1 },
    recent: [{ other: "Player", time: 5 }, { other: "Left the Kitchen door open for you" }],
  };
  const named = namePlayer(old, "p1");
  assert.deepEqual(named, {
    bonds: { Mara: 1, p1: 2 },
    counts: { "Mara / Rescued by / p1": 3, "Mara / Saw a rescue / p1 saved Miso": 1, "Theo / Talked / p1": 1,
      "Dez / Heard / Theo said p1 had saved Imogen": 1 },
    facts: { "saved:Imogen:p1": 9, "breach:Mara:p1:harm:saved": 4 },
    values: { "Follow p1": 1 },
    recent: [{ other: "p1", time: 5 }, { other: "Left the Kitchen door open for p1" }],
  });
  assert.deepEqual(namePlayer(named, "p1"), named);
});

test("pets and crew keep a separate bond with each player", () => {
  const crew = crewed(), { pack } = crew;
  crew.reset(undefined, 18);
  const [ann, bo] = ["p1", "p2"], dog = pack.dogs[0], mara = crew.members[0];
  pack.pet({ x: dog.x, z: dog.z, deck: dog.deck, name: bo }, 0);
  assert.ok(dog.bonds[bo].affection > 0.5 && !dog.bonds[ann]);
  assert.ok(validPack(pack.save()));
  crew.tasks[0].job = undefined;
  for (const name of [ann, bo, bo]) crew.talk({ x: mara.x, z: mara.z, deck: mara.deck, name }, 0);
  assert.equal(mara.journal.counts["Mara / Talked / p1"], 1);
  assert.equal(mara.journal.counts["Mara / Talked / p2"], 1);
  crew.experience(0, bo, "Rescued by", 0.1);
  assert.ok(mara.bonds[bo].affection > mara.bonds[ann].affection);
  assert.ok(validCrew(crew.save()));
});

test("each player is met and thanked in their own right", () => {
  const crew = crewed(), clips = [];
  crew.reset(undefined, 18);
  crew.tasks.forEach((t) => { t.job = undefined; });
  const voices = new Voices(crew, { alive: () => true, hears: () => true, night: () => false, weather: () => undefined });
  voices.onSpeak = ({ clip }) => clips.push(clip);
  const mara = crew.members.findIndex((m) => m.name === "Mara");
  const greet = (id) => { voices.greet(mara, id, 0); for (let i = 0; i < 480; i++) voices.step(1 / 60); return clips.at(-1); };
  assert.match(greet("p1"), /meet/);
  assert.match(greet("p1"), /new/);
  assert.match(greet("p2"), /meet/);
  for (const id of ["p1", "p2"]) crew.experience(mara, id, "Rescued by", 0);
  assert.match(greet("p1"), /memory-saved/);
  assert.match(greet("p2"), /memory-saved/);
  assert.match(greet("p1"), /new/);
  // p1's history is not p10's.
  crew.experience(mara, "p10", "Rescued by", 0);
  assert.equal(voices.times(mara, "Rescued by", "p1"), 1);
});

test("someone walking over to talk follows the player as they move", () => {
  const crew = crewed(), { pack } = crew;
  crew.reset(undefined, 18);
  crew.members.forEach((m, i) => { if (i) m.down = 1e9; });
  const mara = crew.members[0], at = { x: 0, z: -8, deck: 0 }, away = { x: 0, z: 6, deck: 0 };
  Object.assign(mara, pack.map.cells.get("0,-6"), { anchor: "0,-6", transit: "" });
  const world = { players: [{ id: "p1", at, struggle: new Struggle() }], hour: 18, jobs: () => [] };
  const talking = () => crew.tasks[0].job?.id === "talk:p1";
  Object.assign(mara, { social: 1, energy: 1, duty: 0, play: 0, explore: 0 });
  for (let i = 0; i < 60 * 20 && !talking(); i++) crew.step(1 / 60, world);
  assert.ok(talking() && !crew.tasks[0].arrived);
  Object.assign(at, away);
  for (let i = 0; i < 60 * 30 && talking() && !crew.tasks[0].arrived; i++) crew.step(1 / 60, world);
  assert.ok(crew.tasks[0].arrived > 0 && Math.hypot(mara.x - at.x, mara.z - at.z) < 1.8, mara.x + "," + mara.z);
});

test("a bird warms to petting from any player, but not from the crew", () => {
  const response = (...who) => {
    const flock = newFlock();
    for (const name of who) petBird(flock, -1, name);
    return birdResponse(flock, -1);
  };
  assert.equal(response("p1", "p2"), response("p1", "p1"));
  assert.ok(response("p1", "p2") > response("Mara", "Mara"));
});
