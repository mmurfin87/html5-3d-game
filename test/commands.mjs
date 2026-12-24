import { test } from "node:test";
import assert from "node:assert/strict";
import { canReach } from "../src/commands.ts";
import { truckGuns } from "../src/gunSites.ts";
import { nearbySofa } from "../src/lounge.ts";
import { sofaSeat } from "../src/seats.ts";
import { Structure, Walker, camperVan, homeship } from "../src/ship.ts";
import { eyes } from "../src/stance.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { hands } from "./support/hands.mjs";

// Two players aboard one vehicle, each with their own commands.
function pair(at = { x: 0, z: -5, deck: 0 }, plan = homeship()) {
  const craft = new Vehicle(new Structure(plan)), world = new World();
  const [ann, bo] = ["Ann", "Bo"].map((name) => {
    const walker = new Walker({ ...at }, craft);
    return { walker, ...hands(walker, world, name) };
  });
  return { craft, world, ann, bo, seats: craft.seats, doors: craft.doors };
}
const patio = `gun:${truckGuns.findIndex((s) => s.deck === 0 && s.z < -8)}`;
// Somewhere to stand from which the driver's seat can be reached.
function byDriver(craft) {
  for (let x = -3.4; x < 0.5; x += 0.1) for (let z = -9.4; z < -7.5; z += 0.1) {
    const p = { x, z, deck: 0 };
    if (canReach(new Walker(p, craft), "driver")) return p;
  }
}

test("players sit only within reach, and never on each other", () => {
  const { ann, bo, seats, craft } = pair();
  ann.send({ do: "sit", seat: patio });
  ann.send({ do: "sit", seat: "driver" });
  for (const seat of ["gun:99", "gun:x", "gun:-1", "sofa:0,0,0", "sofa:"]) ann.send({ do: "sit", seat });
  assert.equal(seats.seat("p1"), undefined, "too far away, or no such seat");
  Object.assign(ann.walker.p, { x: 4, z: -10 });
  Object.assign(bo.walker.p, { x: 4, z: -10 });
  ann.send({ do: "sit", seat: patio });
  bo.send({ do: "sit", seat: patio });
  assert.deepEqual([seats.seat("p1"), seats.seat("p2")], [patio, undefined]);
  bo.send({ do: "stand" });
  assert.equal(seats.seat("p1"), patio, "nobody can turn another player out");
  ann.send({ do: "stand" });
  bo.send({ do: "sit", seat: patio });
  assert.deepEqual([seats.seat("p1"), seats.seat("p2")], [undefined, patio]);
  Object.assign(ann.walker.p, byDriver(craft));
  ann.send({ do: "sit", seat: "driver" });
  assert.equal(seats.occupant("driver"), "p1");
});

test("a van has no guns to sit at", () => {
  const { ann, seats } = pair({ x: 4, z: -10, deck: 0 }, camperVan());
  ann.send({ do: "sit", seat: patio });
  assert.equal(seats.seat("p1"), undefined);
});

test("a sofa is taken by whoever stands at it, and lowers their eyes", () => {
  const { ann, seats, craft } = pair(), { plan } = craft.structure;
  let sofa;
  for (let deck = 0; deck < 3 && !sofa; deck++) for (let x = -4; x <= 4 && !sofa; x++) for (let z = -7; z <= 7 && !sofa; z++) {
    Object.assign(ann.walker.p, { x, z, deck });
    sofa = nearbySofa(ann.walker.p, plan);
  }
  const standing = eyes(ann.walker, "p1").y;
  ann.send({ do: "sit", seat: sofaSeat(sofa) });
  assert.equal(seats.seat("p1"), sofaSeat(sofa));
  const lying = eyes(ann.walker, "p1");
  assert.ok(lying.y < standing);
  assert.equal(lying.x, sofa.x);
});

test("doors answer to someone beside them or at the security panel", () => {
  const { ann, bo, doors, craft } = pair({ x: 0, z: 0, deck: 0 });
  doors.setAuto(false);
  const door = doors.leaf("Cockpit");
  ann.send({ do: "door", name: "Cockpit" });
  ann.send({ do: "door", name: "Nowhere" });
  assert.ok(!door.manualOpen, "too far away");
  Object.assign(ann.walker.p, { x: door.x, z: door.z + 1, deck: door.deck });
  ann.send({ do: "door", name: "Cockpit" });
  assert.ok(door.manualOpen);
  bo.send({ do: "doors", auto: true });
  assert.ok(!doors.auto, "the panel is out of reach");
  // The driver can reach every door from the seat.
  Object.assign(bo.walker.p, byDriver(craft));
  bo.send({ do: "sit", seat: "driver" });
  bo.send({ do: "door", name: "Greenhouse" });
  assert.ok(doors.leaf("Greenhouse").manualOpen);
  bo.send({ do: "doors", auto: true });
  assert.ok(doors.auto);
  bo.send({ do: "doors", auto: false });
  assert.ok(!doors.auto && doors.leaves.every((d) => !d.manualOpen));
});

test("whoever is held can only fight back", () => {
  const { ann, bo, seats, doors } = pair({ x: 4, z: -10, deck: 0 });
  ann.me.struggle.seize({ clutching: true, p: { x: 0, y: 0, z: 0 }, letGo() {} });
  const calls = [];
  Object.assign(ann.arms, { trigger: (held) => calls.push("trigger " + held), launch: () => calls.push("launch"), reload: () => calls.push("reload") });
  const before = JSON.stringify(doors.leaves);
  for (const command of [{ do: "sit", seat: patio }, { do: "draw", weapon: "rifle" }, { do: "launch" }, { do: "reload" },
    { do: "trigger", held: true }, ...doors.leaves.map((d) => ({ do: "door", name: d.name }))]) ann.send(command);
  assert.deepEqual([calls, seats.seat("p1"), ann.me.loadout.drawn], [[], undefined, undefined]);
  assert.equal(JSON.stringify(doors.leaves), before);
  // Letting go of a trigger always works.
  ann.send({ do: "trigger", held: false });
  assert.deepEqual(calls, ["trigger false"]);
  ann.send({ do: "resist" });
  bo.send({ do: "resist" });
  assert.deepEqual([ann.me.struggle.presses, bo.me.struggle.presses], [1, 0]);
});

test("movement and aim last until changed, and nonsense is ignored", () => {
  const { ann, bo } = pair({ x: 4, z: -10, deck: 0 });
  const move = { x: 1, z: 0, held: false, run: true, effort: 0.5, dig: false };
  ann.send({ do: "move", ...move });
  ann.send({ do: "aim", yaw: 1, pitch: 0.5, auto: false });
  ann.send({ do: "move", ...move, x: NaN });
  ann.send({ do: "aim", yaw: Infinity, pitch: 0, auto: true });
  assert.deepEqual(ann.me.controls.move, move);
  assert.deepEqual(ann.me.controls.look, { yaw: 1, pitch: 0.5, auto: false });
  assert.equal(bo.me.controls.move.x, 0);
  ann.send({ do: "move", ...move, effort: 40 });
  assert.equal(ann.me.controls.move.effort, 1, "nobody walks faster than full effort");
  // Sitting down stops them walking on when they get up.
  ann.send({ do: "trigger", held: true });
  ann.send({ do: "sit", seat: patio });
  assert.deepEqual([ann.me.controls.move.x, ann.me.controls.trigger], [0, false]);
  // At a gun, the angles swing the gun and leave their own view alone.
  const swings = [];
  ann.arms.train = (...angles) => swings.push(angles);
  ann.send({ do: "aim", yaw: 0.2, pitch: 0.1, auto: false });
  assert.deepEqual(swings, [[0.2, 0.1]]);
  assert.equal(ann.me.controls.look.yaw, 1);
});

test("a driver cannot draw a weapon", () => {
  const { ann, craft } = pair();
  ann.send({ do: "draw", weapon: "shotgun" });
  assert.equal(ann.me.loadout.drawn, "shotgun");
  ann.send({ do: "draw" });
  assert.equal(ann.me.loadout.drawn, undefined);
  Object.assign(ann.walker.p, byDriver(craft));
  ann.send({ do: "sit", seat: "driver" });
  ann.send({ do: "draw", weapon: "shotgun" });
  assert.equal(ann.me.loadout.drawn, undefined);
});
