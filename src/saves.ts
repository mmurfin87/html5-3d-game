import { bedCells, isBed } from "./beds.ts";
import { validFlock } from "./chickens.ts";
import { Clock } from "./clock.ts";
import { feedModes, radarRanges, radarViews } from "./consoles.ts";
import { validCrew } from "./crew.ts";
import { knownDoor } from "./definitions.ts";
import { validPack } from "./dogs.ts";
import { pressOpen } from "./doors.ts";
import { eaveCount } from "./eaveSnow.ts";
import { cellModel } from "./fronts.ts";
import { modes as climateModes } from "./hvac.ts";
import { unround, validateLayout } from "./layout.ts";
import { lengthenBeds, rescale, upgrade } from "./legacySaves.ts";
import { cabLights, headlightSettings } from "./panels.ts";
import { Journey } from "./power.ts";
import { priorities, validTrip } from "./protection.ts";
import { defaultRadioSound } from "./radio.ts";
import type { PlayerRecord, Save, VehicleRecord, View } from "./records.ts";
import { city, region } from "./region.ts";
import { samples as roofSamples } from "./roofSnow.ts";
import { length, roads } from "./route.ts";
import { strikeModel } from "./severe.ts";
import { frontPassages, homeship, passage, rearPassages, Structure, switchback, type Layout, type Passage, type Position } from "./ship.ts";
import { bare, roofIndex, surfaces, type Deposit } from "./snow.ts";
import { maxScale, minScale, stormBase, stormDefaults, stormKeys } from "./stormSettings.ts";
import { maxBend, semiRoadFits } from "./trailer.ts";
import { zones } from "./walkSnow.ts";
import { capacity, initialAmmo, reloadSeconds, type Ammo } from "./weapons.ts";
import { Weather } from "./weather.ts";

// A remote adapter can implement the same asynchronous contract.
export interface SaveStore {
  read(slot: string): Promise<string | null>;
  write(slot: string, data: string): Promise<void>;
}
export class LocalStore implements SaveStore {
  readonly prefix = "sanctuary-in-transit:"+(city?region+":":"");
  async read(slot: string) {
    return localStorage.getItem(this.prefix + slot);
  }
  async write(slot: string, data: string) {
    localStorage.setItem(this.prefix + slot, data);
  }
}
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Damaged or incompatible save.");
}
function within(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max;
}
function position(p: Position) {
  check(
    p &&
      within(p.x, -8, 8) &&
      within(p.z, -19, 11) &&
      [-2, -1, 0, 1/3, 2/3, 1, 4/3, 5/3, 2, 3, ...switchback.map((s) => s.deck)].includes(p.deck),
  );
}
function same(a: Position, b: Position) {
  return a.x === b.x && a.z === b.z && a.deck === b.deck;
}
function readRoute(p: Position, r: Passage, plan: Layout) {
  position(r.start);
  position(r.end);
  const link = [
    passage(r.start, plan, Math.sign(r.start.deck - r.end.deck)),
    ...frontPassages(r.start),
    ...rearPassages(r.start),
  ].find((l) => l && same(l.start, r.start) && same(l.end, r.end));
  check(link && p.deck === link.start.deck && within(r.progress, 0, 1));
  for (const axis of ["x", "z"] as const) {
    const span = link.end[axis] - link.start[axis];
    check(
      Math.abs(p[axis] - link.start[axis] - span * r.progress) <=
        (span ? 0.00001 : 0.301),
    );
  }
  return { ...link, progress: r.progress };
}
// Validate primitive fields against a fresh model before touching live objects.
function fields(value: object, model: object) {
  check(value && typeof value === "object");
  const entries = Object.entries(model);
  check(Object.keys(value).length === entries.length);
  for (const [key, sample] of entries) {
    const v = Reflect.get(value, key);
    check(
      Object.hasOwn(value, key) &&
        typeof v === typeof sample &&
        (typeof v !== "number" || Number.isFinite(v)),
    );
  }
}
// Indices are only meaningful within one generated map. Never silently
// reinterpret a removed street as whichever road occupies its former slot.
function restoreMap({world:{roads:old}}:Save, {journey:j,roads:names}:VehicleRecord) {
  const oldLength=old.length;
  check(Number.isFinite(oldLength) && oldLength>0);
  function resolve(index:number, key:string, at:number) {
    check(Number.isInteger(index) && index>=0 && index<old.count);
    check(typeof key==="string" && key.length>0);
    const exact=roads.find(r=>r.key===key);
    if(exact) return {road:exact,at,flip:false};
    // A way may have been extended or reversed. Locate both old anchors
    // on a single surviving segment before carrying over the old distance.
    const [id,start,end]=key.split("@");
    for(const road of roads) {
      if(road.way.id!==id && !(city && road.way.id.split("+").includes(id))) continue;
      const points=road.way.points;
      const a=points.findIndex(p=>p[0]===start), b=points.findIndex(p=>p[0]===end);
      if(a<0 || b<0 || a===b) continue;
      const lengths=road.curve.getLengths();
      const from=lengths[Math.round(a*(lengths.length-1)/(points.length-1))];
      return {road,at:from+(a>b ? -at : at),flip:a>b};
    }
  }
  let lost=false;
  if(j.street || j.airportRoad) {
    const lap=city ? 0 : Math.floor(j.distance/oldLength);
    const at=j.distance-lap*oldLength-j.spurOrigin;
    check(!j.street || (!j.airportRoad && j.street>=2));
    const hit=j.airportRoad ? {road:roads[1],at,flip:false} : resolve(j.street,names.street,at);
    if(!hit) {
      lost=true;
      Object.assign(j,{street:0,spurOrigin:0,lateral:0,longitudinal:0,yaw:0,turnStart:0});
      j.distance=lap*length+Math.max(0,Math.min(length-.001,at));
    } else {
      if(j.street) j.street=hit.road.index;
      if(hit.flip) {
        j.reversed=!j.reversed;
        j.lateral*=-1;
        j.longitudinal*=-1;
      }
      j.distance=lap*length+j.spurOrigin+Math.min(hit.road.curve.getLength(),Math.max(0,hit.at));
    }
  }
  if(j.destinationBeatty && j.destinationRoad>=0) {
    const hit=resolve(j.destinationRoad,names.destination,j.destinationAt);
    if(!hit || hit.at<0 || hit.at>hit.road.curve.getLength()+1e-6) lost=true;
    else Object.assign(j,{destinationRoad:hit.road.index,destinationAt:hit.at});
  }
  if(lost) Object.assign(j,{destinationRoad:-1,destinationAt:0,destinationBeatty:false,
    arrived:false,autopilot:false,speed:0,throttle:0});
}

function checkSupplies(all: NonNullable<Save["world"]["supplies"]>) {
  check(all && typeof all === "object" && !Array.isArray(all) && Object.keys(all).length <= 20);
  for (const [site, supply] of Object.entries(all)) {
    // Older saves are from before the doors had leaves.
    supply.auto ??= true;
    supply.doors ??= [];
    fields(supply, { running: false, main: true, closed: [], fuel: 0, plan: {}, auto: true, doors: [] });
    const { running, main, closed, fuel, plan, doors } = supply;
    fields(plan, { capacity: 0, standby: 0, hours: 0, breakers: [] });
    check(site.length <= 40 && typeof running === "boolean" && typeof main === "boolean");
    check(within(plan.capacity, 0, 1e6) && within(plan.standby, 0, 1e6) && within(plan.hours, 0, 1e4) && within(fuel, 0, plan.hours));
    check(Array.isArray(plan.breakers) && plan.breakers.length <= 40 && Array.isArray(closed) && closed.length === plan.breakers.length);
    check(closed.every((c) => typeof c === "boolean"));
    check(Array.isArray(doors) && doors.length <= 1000 && doors.every((d) => Array.isArray(d) && d.length === 2 && within(d[0], 0, 1) && within(d[1], 0, pressOpen)));
    for (const b of plan.breakers) {
      fields(b, { name: "", load: 0 });
      check(typeof b.name === "string" && b.name.length <= 60 && within(b.load, 0, 1e6));
    }
  }
}
function checkWeather(w: Save["world"]["weather"]) {
  fields(w, new Weather());
  fields(w.tuning, stormDefaults);
  for (const key of stormKeys) check(within(w.tuning[key], minScale, maxScale));
  for (const strike of [w.strike, w.visibleStrike]) {
    fields(strike, strikeModel);
    check(within(strike.intensity, 0, 1));
  }
  check(w.strike.target.length < 40 && within(w.boltPower, 0, 1));
  check(Number.isSafeInteger(w.powderTicks) && w.powderTicks >= 0);
  check(Array.isArray(w.cells) && w.cells.length <= 96);
  for (const c of w.cells) {
    fields(c, cellModel);
    check(within(c.airMass, -50, 50) && within(c.windTarget, 0, 100) && within(c.shearBoost, 0, 110));
    check(within(c.life, 1, stormBase.life[1] * maxScale) && within(c.age, 0, c.life) && within(c.radius, 1, stormBase.radius[1] * maxScale)
      && within(c.moisture, 0, 1) && within(c.charge, 0, 1) && within(c.peak, 0, 200));
  }
  for (const seed of [w.seed, w.stormSeed]) check(Number.isInteger(seed) && within(seed, 0, 0xffffffff));
  check(w.elapsed >= 0 && within(w.climateTime, 0, 1e12));
}

function checkSnow(snow: Deposit[]) {
  check(Array.isArray(snow) && snow.length === surfaces.length);
  for (const [index, deposit] of snow.entries()) {
    const samples = index < roofIndex ? eaveCount(surfaces[index].kind === "glass") : index === roofIndex ? roofSamples : zones[index - roofIndex - 1]?.count;
    if (deposit?.grid && samples) {
      fields(deposit, { ...bare, grid: {} });
      const g = deposit.grid;
      fields(g, { depth: [], mass: [], revision: 0 });
      check(Number.isSafeInteger(g.revision) && g.revision >= 0);
      check(Array.isArray(g.mass) && Array.isArray(g.depth) && g.mass.length === samples && g.depth.length === samples);
      let mass = 0, depth = 0;
      for (let i = 0; i < samples; i++) {
        check(within(g.mass[i], 0, 1e6) && within(g.depth[i], g.mass[i] / 400, g.mass[i] / 80));
        mass += g.mass[i];
        depth += g.depth[i];
      }
      check(Math.abs(mass / samples - deposit.mass) < 1e-7 && Math.abs(depth / samples - deposit.depth) < 1e-7);
    } else fields(deposit, bare);
    check(within(deposit.temperature, -150, 150) && within(deposit.mass, 0, 1e6)
      && within(deposit.depth, deposit.mass / 400, deposit.mass / 80));
  }
}

function checkJourney(j: VehicleRecord["journey"], locate: () => void) {
  const defaults = new Journey(new Structure(homeship()), new Clock());
  fields(j, defaults);
  fields(j.lights, defaults.lights);
  const { cab, bunks } = j.lights;
  check(cabLights.includes(cab) && Array.isArray(bunks) && bunks.length <= 135 &&
    new Set(bunks).size === bunks.length && bunks.every((id) => typeof id === "string" && /^-?[0-4],-?[0-7]$/.test(id)));
  fields(j.controls, defaults.controls);
  for (const zone of Object.values(j.controls)) {
    fields(zone, defaults.controls.Cab);
    check(climateModes.includes(zone.mode) && Number.isInteger(zone.target) && within(zone.target, 5, 30));
  }
  for (const part of ["trips", "switches", "circuits", "rooms", "frost"] as const) {
    fields(j[part], defaults[part]);
    check(!Array.isArray(j[part]));
  }
  check(Object.entries(j.trips).every(([id, cause]) => validTrip(id, cause)));
  check(priorities.includes(j.firstShed) && j.peakFaultKW >= 0);
  check(Object.values(j.rooms).every((t) => within(t, -150, 200)));
  check(Object.values(j.frost).every((f) => within(f, 0, 1)));
  locate();
  check(Number.isInteger(j.destinationRoad) && j.destinationRoad >= -1 && j.destinationRoad < roads.length &&
    (j.destinationRoad < 0 || (j.destinationBeatty
      ? within(j.destinationAt, 0, roads[j.destinationRoad].curve.getLength() + 1e-6)
      : j.destinationRoad === 0 && within(j.destinationAt, 0, 5000 / 1.8))));
  check(Number.isInteger(j.street) && (j.street === 0 || (j.street >= 2 && j.street < roads.length && !j.airportRoad)));
  check(within(j.trailerAngle, -maxBend, maxBend) &&
    within(j.charge, 0, 100) &&
    within(j.speed, -5, 5) &&
    j.throttle === 0 && j.steering === 0 &&
    within(j.yaw, -Math.PI, Math.PI) &&
    within(j.turnStart, 0, 1000) && within(j.spurOrigin, 0, 1000) &&
    within(j.cruise, 0.5, 5) &&
    within(j.extension, 0, 1) &&
    within(j.stairLift, 0, 1) &&
    j.odometer >= 0);
}

const isId = (id: unknown, letter: "v" | "p") => typeof id === "string" && RegExp("^" + letter + "[1-9]\\d{0,8}$").test(id);
const unique = (all: { id: string }[]) => new Set(all.map((r) => r.id)).size === all.length;

function checkVehicle(v: VehicleRecord, save: Save) {
  check(isId(v.id, "v"));
  if (v.flock !== undefined) check(validFlock(v.flock));
  if (v.dogs !== undefined) check(validPack(v.dogs));
  if (v.crew !== undefined) check(validCrew(v.crew));
  fields(v.roads, { street: "", destination: "" });
  checkJourney(v.journey, () => restoreMap(save, v));
  if (v.pose !== undefined) fields(v.pose, { x: 0, z: 0, heading: 0 });
  check(headlightSettings.includes(v.headlights) && within(v.channel, 1, 12));
  checkSnow(v.snow);
  fields(v.doors, { auto: true, open: [] });
  check(Array.isArray(v.doors.open) && v.doors.open.every(knownDoor));
  if (v.screens !== undefined) {
    const { radar, camera, monitors } = v.screens;
    fields(v.screens, { radar: {}, camera: {}, monitors: [] });
    fields(radar, { view: "", range: 0 });
    check(radarViews.includes(radar.view) && radarRanges.includes(radar.range));
    fields(camera, { yaw: 0, pitch: 0, zoom: 1 });
    check(within(camera.pitch, -1.45, 1.45) && within(camera.zoom, 1, 16));
    check(Array.isArray(monitors) && monitors.length === 2);
    for (const m of monitors) {
      fields(m, { mode: "", feed: 0 });
      check(feedModes.includes(m.mode) && Number.isInteger(m.feed) && within(m.feed, 0, 50));
    }
  }
  if (v.moved !== undefined) {
    check(Array.isArray(v.moved) && v.moved.length <= 50 && new Set(v.moved.map((m) => m?.gun)).size === v.moved.length);
    for (const m of v.moved) {
      check(m && typeof m === "object" && Number.isInteger(m.gun) && within(m.gun, 0, 49));
      if ("by" in m) {
        fields(m, { gun: 0, by: "" });
        check(m.by.length <= 40);
      } else {
        fields(m, { gun: 0, x: 0, z: 0, lift: 0, facing: {} });
        fields(m.facing, { x: 0, z: 0 });
        check(within(m.lift, -1e4, 1e4) && within(Math.hypot(m.facing.x, m.facing.z), .99, 1.01));
      }
    }
  }
  if (v.guns !== undefined) {
    check(Array.isArray(v.guns) && v.guns.length <= 50);
    for (const gun of v.guns) {
      fields(gun, { cans: [], heat: 0, overheated: false });
      check(within(gun.heat, 0, 100) && Array.isArray(gun.cans) && within(gun.cans.length, 1, 2));
      for (const can of gun.cans) {
        fields(can, { rounds: 0, reload: 0 });
        check(Number.isInteger(can.rounds) && within(can.rounds, 0, capacity) && within(can.reload, 0, reloadSeconds));
      }
    }
  }
  validateLayout(v.layout);
}

function checkPlayer(r: PlayerRecord, vehicles: VehicleRecord[]) {
  check(isId(r.id, "p") && typeof r.name === "string" && r.name.length > 0 && r.name.length <= 40);
  const ship = vehicles.find((v) => v.id === r.vehicle), { at: p } = r;
  check(ship);
  if (r.home !== undefined) check(vehicles.some((v) => v.id === r.home) && (!r.driving || r.home === r.vehicle));
  check(r.bed === undefined || isBed(r.bed));
  check(r.away === undefined || r.away === true && !r.driving && !r.route && p.deck >= -1);
  fields(p, { deck: 0, x: 0, z: 0 });
  const semiOutside = ship.layout.vehicle === "semi" && p.deck === -2;
  if (semiOutside) check(semiRoadFits(p, ship.journey.trailerAngle));
  if (r.afoot !== undefined) {
    fields(r.afoot, { storey: 0, raised: 0 });
    check(Number.isInteger(r.afoot.storey) && within(r.afoot.storey, 0, 200) && within(r.afoot.raised, 0, 100));
  }
  // On foot, anywhere the vehicle itself is not.
  if (p.deck === -2) check(within(p.x, -1e6, 1e6) && within(p.z, -1e6, 1e6));
  else position(p);
  check(within(r.stamina, 0, 1) && typeof r.exhausted === "boolean" && within(r.recoveryDelay, -1, 1));
  check(typeof r.driving === "boolean" &&
    (!r.driving || (!r.route && p.deck === 0 && p.z <= -7.5 && p.x >= -3.5 && p.x <= 0.5)));
  if (r.ammo !== undefined) {
    fields(r.ammo, initialAmmo);
    for (const key of Object.keys(initialAmmo) as (keyof Ammo)[])
      check(Number.isInteger(r.ammo[key]) && within(r.ammo[key], 0, initialAmmo[key]));
  }
  if (!r.route && !semiOutside) {
    unround(p, ship.layout);
    validateLayout(ship.layout, p);
  }
  r.route = r.route ? readRoute(p, r.route, ship.layout) : null;
}

function checkView(v: View) {
  fields(v, { overview: false, run: false, yaw: 0, pitch: 0, ...(v.radioSound ? { radioSound: {} } : {}) });
  check(within(v.pitch, -1.23, 0.95) && within(v.yaw, -2.55, 2.55));
  if (v.radioSound) {
    fields(v.radioSound, defaultRadioSound);
    check(within(v.radioSound.volume, 0, 100) && within(v.radioSound.squelch, 0, 100));
  }
}

// The highway and Beatty share their save slots.
const slots = (map: string) => map === "beatty" ? "highway" : map;

// Read a save of any version, or throw if anything about it is wrong.
export function decode(raw: string): Save {
  const parsed = JSON.parse(raw);
  check(parsed?.version === 1 || parsed?.version === 2);
  const s: Save = parsed.version === 1 ? upgrade(parsed) : parsed;
  check(within(s.savedAt, 0, 8.64e15));
  const { map, clock, weather, roads: old, fast, keepsRunning } = s.world;
  check(slots(map) === slots(region));
  fields(old, { length: 0, count: 0 });
  fields(clock, { hour: 0, day: 1 });
  check(within(clock.hour, 0, 24) && Number.isInteger(clock.day) && clock.day >= 1);
  check(typeof fast === "boolean" && typeof keepsRunning === "boolean");
  check(s.world.cell === undefined || within(s.world.cell, .1, 10));
  check(Array.isArray(s.vehicles) && Array.isArray(s.players));
  check(s.world.bed === undefined || s.world.bed === bedCells);
  rescale(s);
  lengthenBeds(s);
  if (s.world.supplies !== undefined) checkSupplies(s.world.supplies);
  checkWeather(weather);
  check(Array.isArray(s.vehicles) && s.vehicles.length >= 1 && s.vehicles.length <= 20 && unique(s.vehicles));
  for (const v of s.vehicles) checkVehicle(v, s);
  check(Array.isArray(s.players) && s.players.length <= 50 && unique(s.players));
  for (const p of s.players) checkPlayer(p, s.vehicles);
  for (const { id } of s.vehicles) check(s.players.filter((p) => p.driving && p.vehicle === id).length <= 1);
  if (s.view !== undefined) {
    checkView(s.view);
    check(!s.view.overview || !s.players.some((p) => p.driving));
  }
  return s;
}
