import test from "node:test";
import assert from "node:assert/strict";
import { GroundTracks } from "../src/groundTracks.ts";
import { Obstacles } from "../src/obstacles.ts";
import { footing, snowLimit } from "../src/snow.ts";
import { Structure, Walker, homeship } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { hands } from "./support/hands.mjs";

const tick = 1 / 60;
const still = { x: 0, z: 0, held: false, run: false, effort: 1, dig: false };
// A parked homeship with its crew and animals, and two players aboard.
function aboard() {
  const world = new World(), craft = new Vehicle(new Structure(homeship()));
  const voyage = world.launch(craft, { mapped: false, obstacles: new Obstacles(), tracks: new GroundTracks() });
  const { household } = voyage;
  world.weather.seed = 7;
  world.weather.cells.length = 0;
  const [ann, bo] = ["Ann", "Bo"].map((name) => {
    const walker = new Walker({ x: 0, z: -7, deck: 0 }, craft);
    const player = hands(walker, world, name, household.company, voyage.journey);
    return { walker, ...player, rider: voyage.board(player.me, walker) };
  });
  return { world, craft, voyage, household, ann, bo,
    run(seconds, threats) {
      const events = [];
      for (let i = 0; i < Math.round(seconds * 60); i++)
        events.push(...world.step(tick), ...world.stepResidents(tick, threats), ...world.stepPlayers(tick));
      return events;
    } };
}

test("the crew, animals and players live in the world with no browser", () => {
  const f = aboard(), { pack, crew, henhouse } = f.household;
  assert.equal(typeof document, "undefined");
  f.run(30);
  assert.ok(Math.abs(pack.time - 30) < 1e-6 && Math.abs(crew.time - 30) < 1e-6 && Math.abs(henhouse.flock.elapsed - 30) < 1e-6);
  assert.ok(crew.tasks.some((t) => t.job));
  assert.ok(pack.dogs.length && henhouse.prey.length);
  const at = JSON.stringify(f.household.save());
  f.world.paused = true;
  assert.deepEqual(f.run(2), []);
  assert.equal(JSON.stringify(f.household.save()), at);
});

test("each player walks where they ask, and anyone at a gun or caught stays put", () => {
  const f = aboard(), { ann, bo, craft } = f;
  let advanced = 0;
  const { advance } = craft.doors;
  craft.doors.advance = function (...a) { advanced++; return advance.apply(this, a); };
  ann.send({ do: "move", ...still, z: 1 });
  bo.send({ do: "move", ...still, z: -1 });
  f.world.stepPlayers(tick);
  assert.equal(advanced, 1, "the doors move once for everyone");
  assert.ok(ann.walker.p.z > -7 && bo.walker.p.z < -7);
  assert.ok(ann.rider.stride.z > 0 && bo.rider.stride.z < 0);
  const annZ = ann.walker.p.z, boZ = bo.walker.p.z;
  craft.seats.take("gun:0", ann.me.id);
  bo.me.struggle.seize({ clutching: true, p: { x: 0, y: 0, z: 0 }, letGo() {} });
  f.world.stepPlayers(tick);
  assert.deepEqual([ann.walker.p.z, bo.walker.p.z], [annZ, boZ]);
  assert.deepEqual(ann.rider.stride, { x: 0, z: 0, climbing: false });
  craft.seats.vacate(ann.me.id);
  f.world.stepPlayers(tick);
  assert.ok(ann.walker.p.z > annZ);
});

test("digging clears the cell in the way, but only with both hands free", () => {
  const f = aboard(), { ann, craft } = f, { deposits } = craft.snow;
  Object.assign(ann.walker.p, { x: 0, z: 0, deck: 3 });
  const cell = { deck: 3, x: 0, z: 1 };
  const drift = deposits.find((d) => { const was = d.depth; d.depth = 2; const hit = footing(deposits, cell) >= snowLimit; if (!hit) d.depth = was; return hit; });
  assert.ok(drift, "snow lies on the roof");
  const dig = () => { ann.walker.snowTarget = { ...cell }; f.world.stepPlayers(tick); };
  const depth = () => footing(deposits, cell);
  ann.send({ do: "move", ...still, dig: true });
  craft.seats.take("driver", ann.me.id);
  let before = depth();
  dig();
  assert.ok(depth() >= before, "seated");
  craft.seats.vacate(ann.me.id);
  before = depth();
  for (let i = 0; i < 20; i++) dig();
  assert.ok(depth() < before);
  assert.equal(ann.rider.stride.z, 0);
  for (let i = 0; i < 6000 && ann.walker.snowTarget; i++) f.world.stepPlayers(tick);
  assert.equal(ann.walker.snowTarget, undefined, "finished");
});

test("the crew speak up for whichever player is nearest", () => {
  const f = aboard(), { voices, crew } = f.household, { ann, bo } = f;
  const i = crew.members.findIndex((m, k) => crew.members.some((o, j) => j !== k && o.deck !== m.deck || j !== k && Math.hypot(o.x - m.x, o.z - m.z) > 2));
  const m = crew.members[i];
  voices.able = () => true;
  const far = { x: 500, z: 500, deck: m.deck };
  assert.equal(voices.witness(far, { x: m.x, z: m.z, deck: m.deck }), i);
  assert.equal(voices.witness({ x: m.x, z: m.z, deck: m.deck }, far), i);
  // Hearing counts either player too.
  const hears = (p, q) => {
    Object.assign(ann.walker.p, p);
    Object.assign(bo.walker.p, q);
    return voices.around.hears(i);
  };
  const here = { x: m.x, z: m.z, deck: m.deck };
  assert.deepEqual([hears(here, far), hears(far, here), hears(far, far)], [true, true, false]);
});

test("what players do to the animals and crew comes back as events with their IDs", () => {
  const f = aboard(), { pack } = f.household, { ann, bo } = f, dog = pack.dogs[0];
  Object.assign(dog, { x: 0, z: -5, deck: 0 });
  Object.assign(bo.walker.p, { x: 0, z: -4.5 });
  bo.send({ do: "pet", name: dog.name });
  ann.send({ do: "holdFire", on: true });
  const events = f.world.take();
  assert.deepEqual(events.find((e) => e.is === "petted"), { is: "petted", who: bo.me.id, name: dog.name });
  assert.ok(events.some((e) => e.is === "notice" && e.about === "crew" && e.text === "Crew holding fire"));
  assert.deepEqual(f.world.take(), [], "each event is handed over once");
  bo.send({ do: "holdFire", on: false });
  assert.ok(f.run(tick).some((e) => e.text === "Crew free to fire"), "or with the next step");
});

test("pets and birds report cries, prints and sounds, and the monitors follow them", () => {
  const f = aboard(), { pack, henhouse } = f.household, { monitors } = f.craft.consoles;
  assert.equal(monitors.pets, pack.dogs.length);
  pack.onPrint({ deck: 0, x: 1, z: 2 }, 0.5, 0.3, true);
  pack.dispute(0, 1, "Guard");
  assert.equal(monitors.latest.title, pack.dogs[0].name + " warns off " + pack.dogs[1].name);
  henhouse.gunshot({ x: 0, z: 0 });
  assert.deepEqual(f.world.take().map((e) => e.is), ["print", "cry", "notice", "poultry"]);
  const { feed } = monitors.units[0];
  f.run(8.1);
  assert.notEqual(monitors.units[0].feed, feed, "the tour runs on world time");
});

test("a changed layout keeps everyone aboard as they were, and a save brings them back", () => {
  const f = aboard(), { household, voyage, world } = f;
  f.run(20);
  household.pack.dogs[0].health = 0.6;
  const save = structuredClone(household.save());
  voyage.install(homeship());
  assert.equal(household.pack.dogs[0].health, 0.6);
  assert.equal(household.henhouse.flock.elapsed, save.flock.elapsed);
  f.run(20);
  household.restore(save, world.clock.hour, world.weather.strike);
  assert.equal(household.pack.dogs[0].health, 0.6);
  assert.equal(household.henhouse.flock.elapsed, save.flock.elapsed);
  assert.deepEqual(household.crew.save().members?.map((m) => m.name), save.crew.members?.map((m) => m.name));
});
