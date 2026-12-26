import { bedCells, bedSeat } from "./beds.ts";
import { Clock } from "./clock.ts";
import { knownDoor } from "./definitions.ts";
import { key } from "./dogRoutes.ts";
import { unround } from "./layout.ts";
import { legacyLength, legacyStreets } from "./legacyRoads.ts";
import { longBeds } from "./oldBeds.ts";
import { region } from "./region.ts";
import { namePlayer } from "./player.ts";
import { Journey } from "./power.ts";
import type { PlayerRecord, Save, VehicleRecord, View } from "./records.ts";
import { fitsFloor, homeship, links, stairKey, Structure, type Position } from "./ship.ts";
import { strikeModel } from "./severe.ts";
import { bare, newSnow, roofIndex, surfaces, type Deposit } from "./snow.ts";
import { stormDefaults } from "./stormSettings.ts";
import { drifts, n, originalDriftCount, zones } from "./walkSnow.ts";
import { turretEntries, wallKey } from "./walls.ts";
import { initialAmmo, type Ammo } from "./weapons.ts";
import { cellMetres } from "./worldScale.ts";

// Buildings on the map have other walls, floors and stairs when a cell is another size.
// Anyone who was on foot starts in the cab of their vehicle, guns taken from a building
// are back in it, and its electricity is as it was found. What is aboard is unchanged,
// and so is the open highway, which is not built to scale.
export function rescale({ world, vehicles, players }: Save) {
  if (world.cell !== cellMetres && world.map !== "highway") {
    world.supplies = undefined;
    for (const v of vehicles) v.moved = [];
    for (const p of players) if (p.at?.deck === -2) Object.assign(p, { at: { deck: 0, x: -1, z: -8 }, route: null, afoot: undefined });
  }
  world.cell = cellMetres;
}

// Beds aboard were once one cell long. Whoever has a bed that moved goes with it, and
// anyone standing where there is bed now steps aside.
export function lengthenBeds({ world, vehicles, players }: Save) {
  if (world.bed !== bedCells) for (const v of vehicles) {
    const { plan, moved } = longBeds(v.layout);
    v.layout = plan;
    for (const m of v.crew?.members ?? []) for (const [from, to] of moved) if (m.bed === key(from)) { m.bed = to ? key(to) : ""; break; }
    const lamps = new Map([...moved].filter(([from]) => from.deck === 1).map(([from, to]) => [from.x + "," + from.z, to && to.x + "," + to.z]));
    if (Array.isArray(v.journey?.lights?.bunks)) v.journey.lights.bunks = v.journey.lights.bunks.flatMap((id) => lamps.has(id) ? lamps.get(id) ?? [] : [id]);
    for (const p of players) {
      if (p.vehicle !== v.id) continue;
      for (const [from, to] of moved) if (p.bed === bedSeat(from)) { p.bed = to && bedSeat(to); break; }
      if (!p.route) stepAside(p.at, plan);
    }
  }
  world.bed = bedCells;
}
// Move someone who is in the way of new furniture to the nearest floor.
function stepAside(player: Position, layout: VehicleRecord["layout"]) {
  if (![0,1,2].includes(player.deck) || !(Math.abs(player.x) < 4.5 && Math.abs(player.z) < 7.5)) return;
  unround(player, layout);
  if (fitsFloor(player,layout)) return;
  const candidates: Position[] = [];
  for (let x=-4; x<=4; x++) for (let z=-7; z<=7; z++)
    candidates.push({deck:player.deck,x,z});
  const distance = (p: Position) => Math.hypot(p.x-player.x,p.z-player.z);
  const nearest = candidates.sort((a,b)=>distance(a)-distance(b)).find(p=>fitsFloor(p,layout));
  if (nearest) Object.assign(player,nearest);
}

// Version 1 had one player and one vehicle, in one record with the world. It also
// grew many fields over time, so an old save can lack any of these. What comes
// out has the shape of version 2, but only `decode` checks it.
type Old = {
  savedAt: number;
  perimeterStairs?: boolean;
  westboundExpress?: boolean;
  map?: { length: number; count: number; street: string; destination: string };
  layout: VehicleRecord["layout"];
  journey: VehicleRecord["journey"] & { hour: number; day: number };
  weather: Save["world"]["weather"] & { snow: Deposit[] };
  settings: View & { fast: boolean; seated: boolean; channel: number; ammo?: Ammo; headlights: VehicleRecord["headlights"]; cabLight: boolean };
  locks?: string[];
  manualDoors?: { name: string; open: boolean }[];
  autoDoors: boolean;
  openDoors: string[];
  player: Position;
} & Pick<VehicleRecord, "flock" | "dogs" | "crew"> & Pick<PlayerRecord, "afoot" | "route" | "stamina" | "exhausted" | "recoveryDelay">;

function same(a: Position, b: Position) {
  return a.x === b.x && a.z === b.z && a.deck === b.deck;
}
// Layout overrides refer to factory stairs by their original lower endpoints.
function migrateStairs(save: Old) {
  const {layout, player, route} = save;
  const old = [
    {from:0, to:1, x:-2, z:2},
    {from:1, to:2, x:2, z:0},
    {from:0, to:2, x:1, z:-3},
  ];
  // Chassis and van layouts explicitly suppress every factory link.
  const replaced = old.every(l => layout[stairKey(l)] === "remove");
  if (replaced) {
    for (const l of links) {
      const key = stairKey(l);
      if (layout[key] === "add") delete layout[key];
      else layout[key] = "remove";
    }
  }
  for (const l of old) {
    const key = stairKey(l);
    if (layout[key] === "remove") delete layout[key];
    else if (route) {
      const bottom = {deck:l.from, x:l.x, z:l.z};
      const top = {deck:l.to, x:l.x, z:l.z - (l.to-l.from) - 1};
      if ((same(route.start,bottom) && same(route.end,top)) ||
          (same(route.start,top) && same(route.end,bottom))) {
        Object.assign(player,route.start);
        save.route = null;
      }
    }
  }
  // Move a stationary player displaced by new treads or furniture to a nearby aisle.
  if (!save.route && layout.levels === undefined) stepAside(player,layout);
  save.perimeterStairs = true;
}

// Mirror a climb in progress across the midpoint of the two cab-wall landings.
function reverseExpress(save: Old) {
  const {layout, route, player} = save;
  const east = "stair,0,2,-4,-7,E";
  const west = "stair,0,2,-1,-7,W";
  if (layout[east] === "remove") {
    delete layout[east];
    if (layout[west] === "add") delete layout[west];
    else layout[west] = "remove";
  } else if (route && layout[east] !== "add") {
    const low = {deck:0,x:-4,z:-7}, high = {deck:2,x:-1,z:-7};
    if ((same(route.start,low) && same(route.end,high)) ||
        (same(route.start,high) && same(route.end,low))) {
      for (const p of [player,route.start,route.end]) p.x = -5 - p.x;
    }
  }
  // The second engine now sits beside the first on the starboard side.
  if (!route && player.deck === 0 && Math.abs(player.x-2)<.7 && Math.abs(player.z+6)<.7 &&
      !fitsFloor(player,layout)) player.z = -5;
  save.westboundExpress = true;
}

// Older saves lacked the last tile of a walkway, or some of the drifts. Keep the
// tracks they have, and seed each new tile with its zone's mean.
function migrateSnow(snow: Deposit[]) {
  // The original 36 surfaces ended with the regional ground pack.
  if (snow.length === 36) snow.splice(35, 0, ...newSnow().slice(35, -1));
  // Doorway drifts were inserted immediately before the ground deposit.
  if (snow.length === surfaces.length - 1) snow.splice(-1, 0, { ...bare });
  snow.forEach((deposit, index) => {
    const g = deposit?.grid, samples = zones[index - roofIndex - 1]?.count;
    if (!g || !samples || !Array.isArray(g.mass) || !Array.isArray(g.depth) || g.mass.length !== g.depth.length) return;
    const { length } = g.mass;
    if (["Port catwalk", "Starboard catwalk", "Stair landings"].includes(surfaces[index]?.name) && length === samples - n * n) {
      g.mass.push(...Array(n * n).fill(deposit.mass));
      g.depth.push(...Array(n * n).fill(deposit.depth));
    }
    if (index === drifts.index && length === originalDriftCount) {
      const extra = Array(samples - originalDriftCount).fill(0);
      g.mass.push(...extra);
      g.depth.push(...extra);
      deposit.mass *= originalDriftCount / samples;
      deposit.depth *= originalDriftCount / samples;
    }
  });
}

function migrateJourney(j: Old["journey"], cabLight: boolean) {
  const defaults = new Journey(new Structure(homeship()), new Clock());
  const lacks = (key: string) => !Object.hasOwn(j, key);
  // Older saves lifted the steps automatically while driving.
  if (lacks("stepsRequestedUp")) {
    j.stepsRequestedUp = Boolean(j.speed || j.autopilot);
    if (j.stepsRequestedUp) j.stairLift = 1;
  }
  if (lacks("trailerAngle")) j.trailerAngle = 0;
  if (lacks("circuits")) j.circuits = defaults.circuits;
  if (lacks("reserve")) j.reserve = false;
  if (lacks("airportRoad")) j.airportRoad = false;
  if (lacks("steering")) Object.assign(j, { steering: 0, lateral: 0, yaw: 0, turnStart: 0, spurOrigin: 0 });
  if (lacks("reversed")) j.reversed = false;
  if (lacks("longitudinal")) Object.assign(j, { longitudinal: 0, blocked: false });
  if (lacks("trips")) {
    Object.assign(j, { trips: defaults.trips, peakFaultKW: 0, shedding: false, firstShed: defaults.firstShed });
    Object.assign(j.circuits, { main: true, actuator: true });
  }
  if (lacks("controls")) {
    j.controls = defaults.controls;
    Object.assign(j.circuits, { hvac: true });
    Object.assign(j.trips, { hvac: "" });
  }
  if (lacks("lights")) {
    j.lights = { ...defaults.lights, cab: cabLight ? "White" : "Off" };
    Object.assign(j.circuits, { dome: true, lamps: true });
    Object.assign(j.trips, { dome: "", lamps: "" });
  }
  // The cameras once shared the radio breaker.
  if (!Object.hasOwn(j.circuits, "cameras")) j.circuits.cameras = true;
  if (!Object.hasOwn(j.trips, "cameras")) j.trips.cameras = "";
  if (lacks("street")) j.street = 0;
  if (lacks("destinationRoad")) Object.assign(j, { destinationRoad: -1, destinationAt: 0, destinationBeatty: false, arrived: false });
  if (lacks("rooms") && lacks("frost")) Object.assign(j, { rooms: defaults.rooms, frost: defaults.frost });
  if (lacks("switches")) j.switches = defaults.switches;
  if (!Object.hasOwn(j.switches, "cameraLeft") && !Object.hasOwn(j.switches, "cameraRight"))
    Object.assign(j.switches, { cameraLeft: true, cameraRight: true });
}

function migrateWeather(w: Old["weather"]) {
  // Saves predating the atmosphere have only the storm timer.
  if (!("seed" in w) && !("stormSeed" in w)) Object.assign(w, { seed: 1, stormSeed: 1, climateTime: Reflect.get(w, "elapsed") });
  // Timer-based saves resume with the same clock and seed.
  if (Object.hasOwn(w, "clearFor") && !Object.hasOwn(w, "cells")) {
    for (const key of ["clearFor", "duration", "age", "severe", "direction"]) Reflect.deleteProperty(w, key);
    w.cells = [];
  }
  if (!Object.hasOwn(w, "strike")) {
    w.strike = { ...strikeModel };
    for (const c of w.cells) Object.assign(c, { airMass: 0, windTarget: 0, shearBoost: 0, spin: false });
  }
  if (!Object.hasOwn(w, "snow")) w.snow = newSnow();
  if (!Object.hasOwn(w, "powderTicks")) w.powderTicks = 0;
  if (!Object.hasOwn(w, "visibleStrike")) Object.assign(w, { visibleStrike: { ...w.strike }, boltPower: w.flash, arcDelay: 0 });
  if (!Object.hasOwn(w, "tuning")) w.tuning = { ...stormDefaults };
  migrateSnow(w.snow);
}

// Doors once had a mode each. Closed locks and Manual doors both count, and
// automatic opening stays off only for a journey saved in lockdown.
function migrateDoors(s: Old) {
  // This door has gone.
  const locks = (s.locks ?? []).filter((name) => name !== "Starboard fore");
  const manual = (s.manualDoors ?? []).filter((d) => d.name !== "Starboard fore");
  check(locks.every(knownDoor) && manual.every((d) => typeof d.open === "boolean" && knownDoor(d.name) && !locks.includes(d.name)));
  if (Object.hasOwn(s, "autoDoors")) return;
  const held = new Set([...locks, ...manual.map((d) => d.name)]);
  s.autoDoors = !["Port", "Patio", "Cockpit"].every((name) => held.has(name));
  s.openDoors = s.autoDoors ? [] : manual.filter((d) => d.open).map((d) => d.name);
}

// Older saves tracked a shared pack or separate finite turret reserves.
function migrateAmmo(saved: Ammo) {
  // Saves from before the rifle start with a full magazine.
  const { rifle = initialAmmo.rifle, ...rest } = saved as Partial<Ammo>;
  const limits: Record<string, number> = "grenades" in rest ? { grenades: 12 }
    : "portReserve" in rest ? { portReserve: 20, starboardReserve: 20 } : {};
  for (const [key, max] of Object.entries(limits)) {
    const count = Reflect.get(rest, key);
    check(Number.isInteger(count) && count >= 0 && count <= max);
    Reflect.deleteProperty(rest, key);
  }
  return { ...rest, rifle } as Ammo;
}

function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Damaged or incompatible save.");
}

export function upgrade(s: Old): Save {
  // Its one player is always the first in the world.
  for (const part of ["flock", "dogs", "crew"] as const) if (s[part]) Object.assign(s, { [part]: namePlayer(s[part], "p1") });
  for (const m of s.crew?.members ?? []) if (m.said)
    m.said = Object.fromEntries(Object.entries(m.said).map(([key, count]) =>
      [["met", "memory:saved", "memory:petRescue"].includes(key) ? key + ":p1" : key, count]));
  const { journey: j, settings: v, layout } = s;
  migrateDoors(s);
  migrateJourney(j, v.cabLight);
  migrateWeather(s.weather);
  if (!s.perimeterStairs) migrateStairs(s);
  if (!s.westboundExpress) reverseExpress(s);
  // Earlier layouts allowed furniture and wall slots across the hatch.
  if (!Object.hasOwn(layout, "levels")) for (const face of turretEntries) {
    delete layout[wallKey(face)];
    delete layout[[1, face.x, face.z].join()];
  }
  // Bring players saved in the old outboard Engineering cells inside the new walls.
  const { player: p } = s;
  if (!s.route && p.deck === -1 && p.z >= -9.3 && p.z <= -7.7 && Math.abs(p.x) > 2.3 && Math.abs(p.x) <= 3.3) p.x = Math.sign(p.x) * 2.25;
  // Indices were once enough, because there was only one map.
  const map = s.map ?? { length: legacyLength, count: legacyStreets.length,
    street: legacyStreets[j.street], destination: legacyStreets[j.destinationRoad] ?? "" };
  const { hour, day, ...journey } = j, { snow, ...weather } = s.weather;
  return {
    version: 2,
    savedAt: s.savedAt,
    world: { map: region, cell: undefined, bed: undefined, roads: { length: map.length, count: map.count }, clock: { hour, day }, weather, fast: v.fast, keepsRunning: false, supplies: undefined },
    vehicles: [{
      id: "v1", layout, pose: undefined, journey, roads: { street: map.street, destination: map.destination }, headlights: v.headlights, snow,
      doors: { auto: s.autoDoors, open: s.openDoors }, channel: v.channel,
      ...(s.flock === undefined ? {} : { flock: s.flock }), ...(s.dogs === undefined ? {} : { dogs: s.dogs }), ...(s.crew === undefined ? {} : { crew: s.crew }),
    }],
    players: [{
      id: "p1", name: "Driver", vehicle: "v1", home: "v1", bed: undefined, at: p, ...(s.afoot === undefined ? {} : { afoot: s.afoot }), route: s.route, driving: v.seated,
      stamina: s.stamina, exhausted: s.exhausted, recoveryDelay: s.recoveryDelay, ammo: v.ammo && migrateAmmo(v.ammo),
    }],
    view: { overview: v.overview, run: v.run, yaw: v.yaw, pitch: v.pitch, ...(Object.hasOwn(v, "radioSound") ? { radioSound: v.radioSound } : {}) },
  };
}
