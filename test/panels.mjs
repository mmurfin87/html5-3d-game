import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
import { lightSites, next, cabLights, thermostatSites } from "../src/panels.ts";
import { Structure, Walker, camperVan, homeship, tile } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { hands } from "./support/hands.mjs";

const nav = { x: -2, z: -8.5, deck: 0 }, solar = { x: -1, z: -8, deck: 0 };
const boards = { x: 0, z: -8.5, deck: -1 }, away = { x: 0, z: 3, deck: 1 };

// Two players aboard one vehicle, ready to drive, starting away from its panels.
function pair(plan = homeship()) {
  const world = new World(), craft = new Vehicle(new Structure(plan));
  const j = new Journey(craft.structure, world.clock);
  j.toggleSteps();
  j.stairLift = 1;
  const [ann, bo] = ["Ann", "Bo"].map((name) => {
    const walker = new Walker({ ...away }, craft);
    return { walker, stand: (at) => Object.assign(walker.p, at), ...hands(walker, world, name, undefined, j) };
  });
  return { j, craft, seats: craft.seats, ann, bo };
}
// A copy of everything the panels can change.
const settings = (j) => structuredClone({ ...j, headlights: j.headlights });

const wishes = [
  { do: "steer", throttle: 1, steering: .5 }, { do: "pilot", on: true }, { do: "steps", up: false },
  { do: "panels", out: false }, { do: "cruise", speed: 2 }, { do: "headlights", to: "On" },
  { do: "cabLight", to: "Red" }, { do: "device", id: "scanner", on: false }, { do: "device", id: "radio", on: false },
  { do: "breaker", id: "radar", closed: false }, { do: "shedFirst", id: "radio" },
  { do: "climate", room: "Cab", target: 25, mode: "Heat", vent: false },
];

test("panels ignore anyone who is not standing at them", () => {
  const { j, ann } = pair(), before = settings(j);
  for (const wish of [...wishes, { do: "stop" }]) ann.send(wish);
  assert.deepEqual(settings(j), before);
});

test("the driver reaches everything in the cab, but not the switchboards", () => {
  const { j, seats, ann } = pair();
  seats.take("driver", "p1");
  ann.stand(nav);
  for (const wish of wishes.filter((w) => w.do !== "pilot" && w.do !== "steps")) ann.send(wish);
  assert.deepEqual([j.throttle, j.steering, j.requested, j.cruise, j.headlights, j.lights.cab], [1, .5, false, 2, "On", "Red"]);
  assert.deepEqual([j.switches.scanner, j.switches.radio, j.circuits.radar, j.firstShed], [false, false, true, "radar"]);
  ann.send({ do: "pilot", on: true });
  assert.ok(j.autopilot && !j.throttle);
  ann.send({ do: "stop" });
  ann.send({ do: "steps", up: false });
  assert.deepEqual([j.autopilot, j.stepsRequestedUp], [false, false]);
});

test("each station works only its own controls", () => {
  const { j, ann } = pair();
  ann.stand(solar);
  ann.send({ do: "panels", out: false });
  ann.send({ do: "pilot", on: true });
  assert.deepEqual([j.requested, j.autopilot], [false, false]);
  ann.stand(nav);
  ann.send({ do: "panels", out: true });
  ann.send({ do: "pilot", on: true });
  assert.deepEqual([j.requested, j.autopilot], [false, true]);
  ann.walker.route = {};
  ann.send({ do: "stop" });
  assert.ok(j.autopilot, "not while climbing stairs");
});

test("two people asking for the same thing at once do not undo each other", () => {
  const { j, ann, bo } = pair();
  for (const p of [ann, bo]) p.stand(nav);
  for (const p of [ann, bo]) p.send({ do: "pilot", on: true });
  assert.ok(j.autopilot);
  for (const p of [ann, bo]) p.stand(boards);
  for (const p of [ann, bo]) p.send({ do: "breaker", id: "radar", closed: false });
  assert.equal(j.circuits.radar, false);
});

test("only the driver steers, and whoever pushed the controls can let go", () => {
  const { j, seats, ann, bo } = pair(), push = { do: "steer", throttle: 1, steering: 0 }, rest = { ...push, throttle: 0 };
  bo.stand(nav);
  bo.send(push);
  assert.equal(j.throttle, 1, "nobody is in the driver's seat");
  bo.stand(away);
  bo.send(push);
  bo.send(rest);
  assert.equal(j.throttle, 0);
  seats.take("driver", "p1");
  ann.stand(nav);
  bo.stand(nav);
  ann.send(push);
  bo.send(rest);
  bo.send({ ...push, throttle: -1 });
  assert.equal(j.throttle, 1);
  ann.send({ do: "stand" });
  assert.equal(j.throttle, 0, "the controls spring back when the driver gets up");
  bo.send(push);
  bo.me.struggle.seize({ clutching: true, p: { x: 0, y: 0, z: 0 }, letGo() {} });
  bo.send({ ...push, throttle: .5 });
  assert.equal(j.throttle, 1);
  bo.send(rest);
  assert.equal(j.throttle, 0);
});

test("breakers and load shedding are worked from Engineering", () => {
  const { j, ann } = pair();
  ann.stand(boards);
  ann.send({ do: "breaker", id: "radar", closed: false });
  j.trips.weather = "surge";
  ann.send({ do: "resetBreaker", id: "weather" });
  ann.send({ do: "shedFirst", id: "cameras" });
  assert.deepEqual([j.circuits.radar, j.trips.weather, j.firstShed], [false, "", "cameras"]);
  ann.send({ do: "climate", room: "Greenhouse", target: 25 });
  assert.equal(j.controls.Greenhouse.target, 25, "the cabinet sets every room");
});

test("each room's thermostat is set beside it", () => {
  const { j, ann } = pair();
  for (const [room, { deck, x, z }] of Object.entries(thermostatSites)) {
    if (room === "Engineering") continue;
    const side = room === "Cab" ? -.5 : .5;
    ann.stand({ deck, x, z: z + side });
    for (const other of Object.keys(thermostatSites)) ann.send({ do: "climate", room: other, target: 9, vent: false });
    assert.deepEqual(Object.entries(j.controls).filter(([, c]) => c.target === 9).map(([r]) => r), [room]);
    assert.equal(j.controls[room].vent, false);
    ann.stand({ x: x + 4 });
    ann.send({ do: "climate", room, target: 20 });
    assert.equal(j.controls[room].target, 9);
    j.controls[room].target = 15;
  }
});

test("Habitat lights answer beside their switch", () => {
  const { j, craft, ann } = pair(), { plan } = craft.structure;
  const { main, kitchen } = lightSites;
  let bed;
  for (let x = -4; x <= 4; x++) for (let z = -7; z <= 7; z++) if (tile(1, x, z, plan) === "bedS") bed ??= [x, z];
  const lamp = { do: "light", name: bed.join(), on: true };
  ann.stand({ ...away, x: 0, z: -3 });
  ann.send({ do: "light", name: "kitchen", on: true });
  ann.stand({ x: main.x, z: main.z + 1 });
  ann.send(lamp);
  assert.deepEqual([j.lights.kitchen, j.lights.bunks], [false, []]);
  ann.send({ do: "light", name: "ceiling", on: true });
  ann.stand({ x: kitchen.x, z: kitchen.z + 1 });
  ann.send({ do: "light", name: "kitchen", on: true });
  ann.stand({ x: bed[0], z: bed[1] });
  ann.send(lamp);
  ann.send(lamp);
  ann.send({ ...lamp, name: "0,99" });
  assert.deepEqual([j.lights.ceiling, j.lights.kitchen, j.lights.bunks], [true, true, [lamp.name]]);
  ann.send({ ...lamp, on: false });
  assert.deepEqual(j.lights.bunks, []);
});

test("settings that do not exist are ignored or kept in range", () => {
  const { j, seats, ann } = pair();
  seats.take("driver", "p1");
  ann.stand(nav);
  const before = settings(j);
  for (const wish of [{ do: "steer", throttle: NaN, steering: 0 }, { do: "cruise", speed: NaN }, { do: "headlights", to: "Blue" },
    { do: "cabLight", to: "Blue" }, { do: "device", id: "toString", on: false }, { do: "nonsense" }]) ann.send(wish);
  seats.vacate("p1");
  ann.stand(boards);
  for (const wish of [{ do: "breaker", id: "constructor", closed: false }, { do: "resetBreaker", id: "constructor" },
    { do: "shedFirst", id: "hvac" }, { do: "climate", room: "Attic", target: 9 }, { do: "climate", room: "Cab", target: NaN, mode: "Hot" }]) ann.send(wish);
  assert.deepEqual(settings(j), before);
  ann.send({ do: "climate", room: "Cab", target: 90 });
  ann.stand(nav);
  ann.send({ do: "cruise", speed: 90 });
  assert.deepEqual([j.controls.Cab.target, j.cruise], [30, 5]);
  assert.deepEqual(["Off", "White", "Red"].map((c) => next(cabLights, c)), ["White", "Red", "Off"]);
});

test("a van has no front steps to lower", () => {
  const { j, seats, ann } = pair(camperVan());
  seats.take("driver", "p1");
  ann.stand(nav);
  ann.send({ do: "steps", up: false });
  assert.ok(j.stepsRequestedUp);
});

test("headlights stay out of the saved journey, which keeps them with the settings", () => {
  const { j } = pair();
  j.headlights = "Off";
  assert.ok(!("headlights" in { ...j }));
});
