import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { Pack } from "../src/dogs.ts";
import { Crew, validCrew } from "../src/crew.ts";
import { horde } from "../src/horde.ts";
import { Struggle } from "../src/struggle.ts";
import { underside } from "../src/skitter.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";
import { stepDoors } from "./support/walk.mjs";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());

// Someone on board, the player in a skitter's jaws and nothing else going on.
function fixture(name, x = 0, z = -4, fear = 0) {
  const pack = new Pack(new CabDoors(structure)), crew = new Crew(pack), h = horde(new Scene(), structure, []);
  const player = { deck: 0, x: 0, z: 0 }, struggle = new Struggle(), said = [], notices = [];
  crew.cue = (i, key) => said.push(crew.members[i].name + " " + key);
  crew.notice = (m) => notices.push(m);
  const i = crew.members.findIndex((m) => m.name === name);
  crew.members.forEach((m, k) => { if (k !== i) m.down = 1e9; });
  Object.assign(crew.members[i], { x, z, deck: 0, anchor: x + "," + z, transit: "", fear });
  Object.assign(crew.tasks[i], { job: undefined, goal: null, waypoint: null, arrived: 0, paused: 0 });
  h.spawnSkitter();
  const a = h.voices[0];
  Object.assign(a, { x: 0, z: 0.4, deck: 0, aboard: true, surface: Math.PI, tuck: 1, y: underside(0, 0), waypoint: { deck: 0, x: 0, z: 0 } });
  let time = 0;
  function run(seconds, each) {
    for (let k = 0; k < seconds * 60; k++) {
      h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, player), 0, pack.doors, undefined, undefined, undefined, []);
      struggle.step(1 / 60, h.voices, true);
      crew.step(1 / 60, { players: [{ id: "p1", at: player, struggle }], hour: 14, jobs: () => [], defense: h });
      stepDoors(pack.doors, player, 0, 0, 1 / 60);
      time += 1 / 60;
      if (each?.()) return true;
    }
  }
  return { crew, struggle, a, i, run, said, notices, time: () => time };
}

for (const name of ["Mara", "Theo", "Imogen", "Dez"])
  test(name + " pulls a skitter off a player who never fights back", () => {
    const f = fixture(name);
    assert.ok(f.run(3, () => f.struggle.active));
    assert.ok(f.run(12, () => !f.struggle.active), "freed");
    assert.ok(!f.a.grabbed && f.a.stun > 0);
    f.run(0.2);
    assert.ok(f.said.includes(name + " rescue:You") && f.said.includes(name + " savedYou"), f.said.join());
    assert.ok(f.notices.includes(name + " got the skitter off p1"));
    assert.equal(f.crew.members[f.i].journal.counts[name + " / Rescued / p1"], 1);
    assert.ok(f.crew.members[f.i].bonds.p1.affection > 0.5);
    assert.ok(validCrew(f.crew.save()));
  });
test("help adds to your own effort, and escaping alone thanks nobody", () => {
  const f = fixture("Mara");
  f.run(3, () => f.struggle.active);
  f.run(0.5);
  f.struggle.pry("Mara");
  f.run(5, () => f.struggle.retries);
  assert.ok(f.struggle.pried >= 3, "a missed escape keeps the help");
  const g = fixture("Mara", 0, -7);
  g.run(3, () => g.struggle.active);
  while (!g.struggle.recoil) g.struggle.press();
  g.run(1);
  assert.ok(!g.struggle.active);
  assert.ok(!g.said.includes("Mara savedYou"));
});
test("someone badly hurt does not try", () => {
  const f = fixture("Dez");
  f.crew.members[f.i].health = 0.3;
  f.run(3, () => f.struggle.active);
  assert.ok(!f.run(5, () => f.struggle.pried));
});
