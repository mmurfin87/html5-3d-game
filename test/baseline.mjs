// Replays fixed journeys through the simulation and compares them with a
// recording. Run RECORD=1 node --test test/baseline.mjs after an intended change.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync, existsSync} from "node:fs";
import {Scene} from "three";
import {Walker, Structure, camperVan, semiLayout, isVan, isSemi, levelCount} from "../src/ship.ts";
import {Journey} from "../src/power.ts";
import {Weather} from "../src/weather.ts";
import {Pack} from "../src/dogs.ts";
import {Crew} from "../src/crew.ts";
import {Hunt} from "../src/hunt.ts";
import {lockdownJobs, breakerJobs} from "../src/crewJobs.ts";
import {newFlock, settle, stepFlock} from "../src/chickens.ts";
import {pens} from "../src/pen.ts";
import {horde} from "../src/horde.ts";
import {Struggle} from "../src/struggle.ts";
import {GroundTracks} from "../src/groundTracks.ts";
import {envelope, advanceRooms} from "../src/thermal.ts";
import {sectionCover, wingLoad, leaveTracks} from "../src/snow.ts";
import {allLevels} from "../src/layout.ts";
import {Obstacles} from "../src/obstacles.ts";
import {driveStep, routeSpeed} from "../src/route.ts";
import {elevation} from "../src/model.ts";
import { stepAlone, stepDoors } from "./support/walk.mjs";
import { snowfall } from "./support/snow.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { stepJourney } from "./support/journey.mjs";
import { Clock } from "../src/clock.ts";

const file = new URL("./fixtures/baseline.json", import.meta.url);
const recording = !!process.env.RECORD;
const expected = !recording && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const actual = {};
// Enough digits to catch a changed rule, few enough to ignore the last bit.
const round = (_, v) => typeof v === "number" && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 || 0 : v;
const digest = (v) => createHash("sha1").update(JSON.stringify(v, round)).digest("hex").slice(0, 12);

function vessel(plan) {
  const structure = new Structure(plan);
  const walker = new Walker({x: 0, z: 0, deck: 0}, new Vehicle(structure)), journey = new Journey(structure, new Clock());
  return {walker, journey, structure, hull: envelope(structure.plan), pack: new Pack(walker.doors),
    change(next) { structure.install(next); this.hull = envelope(next); },
    pen: () => pens(structure.plan)[0], compact: () => isVan(structure.plan), semi: () => isSemi(structure.plan),
    floors: () => levelCount(structure.plan)};
}

// Each leg holds one direction until its time is up.
function run({plan = {}, start, legs, edit, zombies = [], storm, parked = false, seconds = 40}) {
  const random = Math.random;
  let seed = 7;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  try {
    const v = vessel(plan), {walker, journey, pack} = v;
    Object.assign(walker.p, start);
    Object.assign(journey, {stepsRequestedUp: !parked, stairLift: parked ? 0 : 1, autopilot: !parked,
      speed: parked ? 0 : journey.cruise});
    // The homeship's autopilot only drives with its panels in.
    if (!parked && !v.compact()) Object.assign(journey, {requested: false, extension: 0});
    const weather = new Weather();
    weather.seed = weather.stormSeed = 1234;
    weather.trigger(...(storm ?? ["Blizzard", 0, 60]));
    const flock = newFlock(), struggle = new Struggle(), tracks = new GroundTracks(), obstacles = new Obstacles();
    const crowd = horde(new Scene(), v.structure, zombies);
    const crew = new Crew(pack), hunt = new Hunt(() => pack.prey);
    Object.assign(crew, {hunt, struggle});
    const jobs = [lockdownJobs(crew), breakerJobs(crew, journey)];
    if (v.pen()) settle(flock, v.pen());
    const points = [], dt = 1 / 60;
    for (let tick = 1; tick <= seconds * 60; tick++) {
      const time = tick * dt, p = walker.p;
      if (edit && tick === edit.at * 60) {
        v.change(edit.plan);
        pack.reset(pack.save());
        crew.reset(crew.save());
        if (v.pen()) settle(flock, v.pen());
      }
      snowfall(weather, walker.vehicle.snow, dt, 1, 1, journey.clock.hour, journey.distance * 1.8, journey.extension);
      const snow = walker.vehicle.snow.deposits;
      const {surface, gust, irradiance} = weather.local, wind = Math.hypot(surface.east, surface.forward) * gust;
      journey.setWingLoad(wingLoad(snow), wind);
      journey.clock.dayLength = weather.local.hours;
      journey.setSun(weather.local, sectionCover(snow, []));
      const before = journey.distance;
      const air = stepJourney(journey, dt, routeSpeed(journey, false), surface.temperature);
      advanceRooms(journey.rooms, journey.frost, v.hull, walker.doors, dt, surface.temperature, irradiance, wind, journey.driveKW, air);
      obstacles.configure(v.compact(), 4.47 + elevation(v.floors()), false, v.semi());
      const travel = driveStep(journey, before, false, obstacles);
      tracks.update(snow.at(-1), journey.distance);
      tracks.roll(travel);
      const aboard = p.deck >= -1 && p.deck <= 2 && Number.isInteger(p.deck);
      crowd.step(dt, travel, journey.stairLift === 0 && !journey.speed, tracks, snow, undefined,
        p.deck === -2 ? p : undefined, journey.speed, aboard ? p : undefined, walker.doors, undefined, undefined, Infinity, crew.prey);
      struggle.step(dt, crowd.voices, aboard && !walker.route && !walker.side);
      if (struggle.active && tick % 12 === 0) struggle.press();
      if (v.pen()) stepFlock(flock, dt, !journey.clock.daylight, v.pen());
      pack.step(dt, walker.snowPosition, journey.clock.day, crowd, snow, weather.local);
      hunt.step(dt, walker.doors, crowd);
      crew.step(dt, {player: p.deck >= -1 ? p : undefined, hour: journey.clock.hour, jobs: () => jobs.flatMap(j => j()),
        defense: crowd, snow, sky: weather.local, gust: wind});
      let left = time % legs.reduce((n, l) => n + l[2], 0);
      const [dx, dz,, fast] = legs.find(l => (left -= l[2]) < 0) ?? legs[0];
      if (struggle.active) stepDoors(walker.doors, p, 0, 0, dt);
      else {
        const moved = stepAlone(walker, dx, dz, dt, v.compact() ? journey.canToggleSteps : journey.stairLift === 0 && !journey.speed,
          !!fast, {east: surface.east * gust, forward: surface.forward * gust}, snow);
        if ((moved.x || moved.z) && p.deck > -2) leaveTracks(snow, walker.snowPosition, moved.x, moved.z);
      }
      if (tick % 120) continue;
      const parts = {
        walker: [p, walker.route, walker.stamina, walker.height],
        doors: walker.doors.leaves.map(d => [d.name, d.open, d.mode, d.manualOpen]),
        journey: {...journey}, clock: [journey.clock.hour, journey.clock.day], weather: {...weather}, snow: walker.vehicle.snow.deposits.map(({mass, depth, temperature}) => [mass, depth, temperature]),
        pets: pack.save(), crew: crew.save(), flock,
        horde: crowd.voices.map(a => [a.x, a.y, a.z, a.deck, a.yaw, a.surface, a.aboard, a.climbing, a.attacking, a.missing, a.delay]),
      };
      points.push(Object.fromEntries(Object.entries(parts).map(([name, value]) => [name, digest(value)])));
      points.at(-1).at = [p.deck, Math.round(p.x * 100) / 100 || 0, Math.round(p.z * 100) / 100 || 0].join();
      points.at(-1).aboard = crowd.voices.filter(a => a.aboard).length;
    }
    return points;
  } finally {
    Math.random = random;
  }
}
function replay(name, options) {
  test("Baseline · " + name, () => {
    const points = actual[name] = run(options);
    if (recording) return;
    assert.equal(points.length, expected[name]?.length, "Missing recording for " + name);
    // The first system to differ is the useful clue. Everything follows from it.
    points.forEach((point, i) => {
      const changed = Object.keys(point).filter(k => point[k] !== expected[name][i][k]);
      assert.deepEqual(changed, [], name + " diverged by second " + 2 * (i + 1));
    });
  });
}
const S = Math.SQRT1_2;
// Up two flights to the Greenhouse, back down, then out through the cab.
replay("homeship climb", {seconds: 24, start: {deck: 0, x: 4, z: -5},
  legs: [[0, 1, 5], [-1, 0, 1], [0, 1, 2, true], [1, 0, 2], [0, -1, 6], [S, S, 2]]});
replay("homeship catwalk", {seconds: 16, start: {deck: 0, x: 0, z: -8},
  legs: [[-1, 0, 3], [1, 0, 4, true], [0, 1, 2], [-S, -S, 2], [0, 1, 3]]});
replay("homeship boarded while parked", {parked: true, seconds: 36, start: {deck: 0, x: 0, z: -3}, storm: ["Thunderstorm", 0, 40],
  zombies: [{x: 0, z: -22, heading: 0, count: 12}, ...[-3, 0, 3].map(x => ({x, z: -13, heading: 0, count: 1, skitter: true}))],
  legs: [[1, 0, 2], [0, 1, 3], [-1, 0, 4, true], [0, -1, 5], [0, 0, 6]]});
replay("layout edited on the move", {seconds: 20, start: {deck: 1, x: 0, z: 0}, legs: [[0, 1, 4], [1, 0, 2], [0, -1, 5], [-1, 0, 3]],
  zombies: [{x: 0, z: -13, heading: 0, count: 1, skitter: true}],
  edit: {at: 8, plan: {...allLevels({}, 1, -1, 0), "2,2,3": "floor", "0,-2,6": "locker", "1,0,5": "wall"}}});
replay("camper van", {plan: camperVan(), parked: true, start: {deck: 0, x: 0, z: -7}, legs: [[0, -1, 2], [1, 0, 3], [0, 1, 4], [-1, 0, 4], [0, -1, 3]],
  zombies: [{x: 20, z: -30, heading: 0, count: 15}]});
replay("semi", {plan: semiLayout(), start: {deck: 0, x: 0, z: -7}, legs: [[0, -1, 2], [-1, 0, 2], [0, 1, 3], [1, 0, 2]]});

test("Baseline · recording", {skip: !recording}, () => {
  const lines = Object.entries(actual).map(([name, points]) =>
    JSON.stringify(name) + ": [\n" + points.map(p => "  " + JSON.stringify(p)).join(",\n") + "\n]");
  writeFileSync(file, "{\n" + lines.join(",\n") + "\n}\n");
});
