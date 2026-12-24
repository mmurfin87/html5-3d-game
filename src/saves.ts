import {city,region} from "./region.ts";
import { modes as climateModes } from "./hvac.ts";
import {validFlock,type Flock} from "./chickens.ts";
import {validPack} from "./dogs.ts";
import {validCrew,type Crew} from "./crew.ts";
import {namePlayer} from "./player.ts";
import { priorities, validTrip } from "./protection.ts";
import {legacyLength,legacyStreets} from "./legacyRoads.ts";
import {length,roads} from "./route.ts";
import { knownDoor } from "./definitions.ts";
import { Clock } from "./clock.ts";
import { initialAmmo, type Ammo } from "./weapons.ts";
import {defaultRadioSound,type RadioSound} from "./radio.ts";
import {eaveCount} from "./eaveSnow.ts";
import {zones,n,drifts,originalDriftCount} from "./walkSnow.ts";
import {samples as roofSamples} from "./roofSnow.ts";
import { roofIndex, newSnow, bare, surfaces } from "./snow.ts";
import { strikeModel } from "./severe.ts";
import { turretEntries, wallKey } from "./walls.ts";
import { Journey } from "./power.ts";
import {stormBase, stormDefaults, stormKeys, minScale, maxScale} from "./stormSettings.ts";
import { cellModel } from "./fronts.ts";
import { Weather } from "./weather.ts";
import {
  links, stairKey, fitsFloor, homeship, Structure,
  passage,
  frontPassages,
  rearPassages,
  switchback,
  type Position,
  type Walker,
  type Passage,
} from "./ship.ts";
import {maxBend,semiRoadFits} from "./trailer.ts";
import { validateLayout } from "./layout.ts";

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
export interface Settings {
  overview: boolean;
  fast: boolean;
  run: boolean;
  seated: boolean;
  channel: number;
  ammo?: Ammo;
  radioSound?: RadioSound;
  headlights: string;
  cabLight: boolean;
  yaw: number;
  pitch: number;
}
export function capture(
  j: Journey,
  w: Walker,
  weather: Weather,
  settings: Settings,
  dogs?: ReturnType<import("./dogs.ts").Pack["save"]>,
  flock?: Flock,
  crew?: ReturnType<Crew["save"]>,
) {
  return {
    version: 1,
    perimeterStairs: true,
    westboundExpress: true,
    savedAt: Date.now(),
    map: {
      length,
      count: roads.length,
      street: roads[j.street]?.key,
      destination: roads[j.destinationRoad]?.key ?? "",
    },
    layout: { ...w.structure.plan },
    journey: { ...j, switches:{...j.switches}, lights:structuredClone(j.lights), controls: structuredClone(j.controls), rooms: {...j.rooms}, frost: {...j.frost}, trips: {...j.trips}, circuits: {...j.circuits}, throttle: 0, steering: 0,
      // Version 1 keeps the world's time with its only vehicle.
      hour: j.clock.hour, day: j.clock.day },
    // Version 1 keeps its only vehicle's snow with the weather.
    weather: { ...weather, tuning:{...weather.tuning}, snow: w.vehicle.snow.snapshot(), strike: {...weather.strike}, cells: structuredClone(weather.cells) },
    settings,
    ...(flock ? {flock} : {}),
    ...(dogs ? { dogs } : {}),
    ...(crew ? { crew } : {}),
    player: { ...w.p },
    // The storey of the building they are in, and any bridge they are standing on.
    ...(w.afoot ? { afoot: { storey: w.footing.storey, raised: w.footing.raised ?? 0 } } : {}),
    route: w.route ? structuredClone(w.route) : null,
    autoDoors: w.doors.auto,
    // Doors standing open while automatic opening is off.
    openDoors: w.doors.auto ? [] : w.doors.leaves
      .filter(d => d.secured === "Open" || (!d.secured && d.manualOpen && !d.ajar)).map(d => d.name),
    stamina: w.stamina,
    exhausted: w.exhausted,
    recoveryDelay: w.recoveryDelay,
  };
}
type Save = ReturnType<typeof capture>;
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
function readRoute(p: Position, r: Passage, plan: Save["layout"]) {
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
function restoreMap(s:Save) {
  const j=s.journey;
  const oldLength=s.map?.length ?? legacyLength;
  check(Number.isFinite(oldLength) && oldLength>0);
  function resolve(index:number, key:string|undefined, at:number) {
    check(Number.isInteger(index) && index>=0 && index<(s.map?.count ?? legacyStreets.length));
    if(!s.map) key=legacyStreets[index];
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
    const hit=j.airportRoad ? {road:roads[1],at,flip:false} : resolve(j.street,s.map?.street,at);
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
    const hit=resolve(j.destinationRoad,s.map?.destination,j.destinationAt);
    if(!hit || hit.at<0 || hit.at>hit.road.curve.getLength()+1e-6) lost=true;
    else Object.assign(j,{destinationRoad:hit.road.index,destinationAt:hit.at});
  }
  if(lost) Object.assign(j,{destinationRoad:-1,destinationAt:0,destinationBeatty:false,
    arrived:false,autopilot:false,speed:0,throttle:0});
}

// Layout overrides refer to factory stairs by their original lower endpoints.
function migrateStairs(save: Save) {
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
  if (!save.route && layout.levels === undefined && [0,1,2].includes(player.deck) &&
      Math.abs(player.x) < 4.5 && Math.abs(player.z) < 7.5 && !fitsFloor(player,layout)) {
    const candidates: Position[] = [];
    for (let x=-4; x<=4; x++) for (let z=-7; z<=7; z++)
      candidates.push({deck:player.deck,x,z});
    const distance = (p: Position) => Math.hypot(p.x-player.x,p.z-player.z);
    const nearest = candidates.sort((a,b)=>distance(a)-distance(b)).find(p=>fitsFloor(p,layout));
    if (nearest) Object.assign(player,nearest);
  }
  save.perimeterStairs = true;
}

// Mirror a climb in progress across the midpoint of the two cab-wall landings.
function reverseExpress(save: Save) {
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

export function decode(raw: string): Save {
  const s: Save & {locks?:string[]; windows?:unknown; manualDoors?:{name:string; open:boolean}[]} = JSON.parse(raw);
  check(s?.version === 1 && within(s.savedAt, 0, 8.64e15));
  // A version 1 save has one player, who is always the first in the world.
  for(const part of ["flock","dogs","crew"] as const)
    if(s[part]) Object.assign(s,{[part]:namePlayer(s[part],"p1")});
  if(Array.isArray(s.crew?.members)) for(const m of s.crew.members) if(m?.said && typeof m.said==="object")
    m.said=Object.fromEntries(Object.entries(m.said).map(([key,count])=>
      [["met","memory:saved","memory:petRescue"].includes(key) ? key+":p1" : key,count]));
  if(s.flock!==undefined) check(validFlock(s.flock));
  if(s.dogs!==undefined) check(validPack(s.dogs));
  if(s.crew!==undefined) check(validCrew(s.crew));
  const { journey: j, settings: v, player: p } = s;
  if (Array.isArray(s.locks)) s.locks = s.locks.filter(name => name !== "Starboard fore");
  if (Array.isArray(s.manualDoors)) s.manualDoors = s.manualDoors.filter(d => d?.name !== "Starboard fore");
  const locks = s.locks === undefined ? [] : s.locks;
  check(Array.isArray(locks) && locks.every(knownDoor));
  // Older saves recorded the two opening cab panes.
  delete s.windows;
  // Doors once had a mode each. Closed locks and Manual doors both count, and
  // automatic opening stays off only for a journey saved in lockdown.
  const manual = s.manualDoors ?? [];
  check(Array.isArray(manual) && manual.every(d =>
    typeof d?.open === "boolean" && knownDoor(d.name) && !locks.includes(d.name)));
  if (!Object.hasOwn(s, "autoDoors")) {
    const held = new Set([...locks, ...manual.map(d => d.name)]);
    s.autoDoors = !["Port", "Patio", "Cockpit"].every(name => held.has(name));
    s.openDoors = s.autoDoors ? [] : manual.filter(d => d.open).map(d => d.name);
  }
  delete s.manualDoors;
  check(typeof s.autoDoors === "boolean" && Array.isArray(s.openDoors) &&
    s.openDoors.every(knownDoor));
  delete s.locks;
  // Older saves lifted the steps automatically while driving.
  if (j && typeof j === "object" && !Object.hasOwn(j, "stepsRequestedUp")) {
    j.stepsRequestedUp = Boolean(j.speed || j.autopilot);
    if (j.stepsRequestedUp) j.stairLift = 1;
  }
  const defaults = new Journey(new Structure(homeship()), new Clock());
  if(j && !Object.hasOwn(j,"trailerAngle")) j.trailerAngle=0;
  if (j && !Object.hasOwn(j, "circuits")) j.circuits = defaults.circuits;
  if (j && typeof j === "object" && !Object.hasOwn(j, "reserve")) j.reserve = false;
  if (j && typeof j === "object" && !Object.hasOwn(j,"airportRoad")) j.airportRoad = false;
  if (j && typeof j === "object" && !Object.hasOwn(j,"steering"))
    Object.assign(j,{steering:0,lateral:0,yaw:0,turnStart:0,spurOrigin:0});
  if (j && typeof j === "object" && !Object.hasOwn(j,"reversed")) j.reversed = false;
  if (j && typeof j === "object" && !Object.hasOwn(j,"longitudinal")) Object.assign(j,{longitudinal:0,blocked:false});
  if (j && typeof j === "object" && !Object.hasOwn(j, "trips")) {
    Object.assign(j, {trips: defaults.trips, peakFaultKW: 0, shedding: false, firstShed: defaults.firstShed});
    if (j.circuits && typeof j.circuits === "object")
      Object.assign(j.circuits, {main: true, actuator: true});
  }
  if (j && typeof j==="object" && !Object.hasOwn(j,"controls")) {
    j.controls=defaults.controls;
    Object.assign(j.circuits,{hvac:true});
    Object.assign(j.trips,{hvac:""});
  }
  if (j && !Object.hasOwn(j,"lights")) {
    j.lights={...defaults.lights,cab:v?.cabLight?"White":"Off"};
    Object.assign(j.circuits,{dome:true,lamps:true});
    Object.assign(j.trips,{dome:"",lamps:""});
  }
  // The cameras once shared the radio breaker.
  if (j?.circuits && typeof j.circuits==="object" && !Object.hasOwn(j.circuits,"cameras")) j.circuits.cameras=true;
  if (j?.trips && typeof j.trips==="object" && !Object.hasOwn(j.trips,"cameras")) j.trips.cameras="";
  fields(j.lights,defaults.lights);
  const {cab,bunks}=j.lights;
  check(["White","Red","Off"].includes(cab) && Array.isArray(bunks) && bunks.length<=135 &&
    new Set(bunks).size===bunks.length && bunks.every(id=>typeof id==="string" && /^-?[0-4],-?[0-7]$/.test(id)));
  fields(j.controls,defaults.controls);
  for(const zone of Object.values(j.controls)) {
    fields(zone,defaults.controls.Cab);
    check(climateModes.includes(zone.mode) && Number.isInteger(zone.target) && within(zone.target,5,30));
  }
  fields(j.trips, defaults.trips);
  check(!Array.isArray(j.trips) && Object.entries(j.trips).every(([id, cause]) => validTrip(id, cause)));
  check(priorities.includes(j.firstShed) && j.peakFaultKW >= 0);
  if (j && typeof j === "object" && !Object.hasOwn(j,"street")) j.street=0;
  if(j && typeof j==="object" && !Object.hasOwn(j,"destinationRoad"))
    Object.assign(j,{destinationRoad:-1,destinationAt:0,destinationBeatty:false,arrived:false});
  if (j && typeof j === "object" && !Object.hasOwn(j,"rooms") && !Object.hasOwn(j,"frost")) {
    j.rooms = defaults.rooms;
    j.frost = defaults.frost;
  }
  if (j && !Object.hasOwn(j,"switches")) j.switches = defaults.switches;
  if(j.switches && typeof j.switches==="object" && !Object.hasOwn(j.switches,"cameraLeft") && !Object.hasOwn(j.switches,"cameraRight"))
    Object.assign(j.switches,{cameraLeft:true,cameraRight:true});
  fields(j.switches, defaults.switches);
  check(!Array.isArray(j.switches));
  fields(j, {...defaults, hour: 0, day: 1});
  restoreMap(s);
  fields(j.rooms, defaults.rooms);
  fields(j.frost, defaults.frost);
  check(Object.values(j.rooms).every(t => within(t,-150,200)));
  check(Object.values(j.frost).every(f => within(f,0,1)));
  check(Number.isInteger(j.destinationRoad) && j.destinationRoad>=-1 && j.destinationRoad<roads.length &&
    (j.destinationRoad<0 || (j.destinationBeatty
      ? within(j.destinationAt,0,roads[j.destinationRoad].curve.getLength()+1e-6)
      : j.destinationRoad===0 && within(j.destinationAt,0,5000/1.8))));
  check(Number.isInteger(j.street) && (j.street===0 || (j.street>=2 && j.street<roads.length && !j.airportRoad)));
  fields(j.circuits, defaults.circuits);
  check(!Array.isArray(j.circuits));
  // Saves predating the atmosphere have only the storm timer.
  if (s.weather && typeof s.weather === "object" && !("seed" in s.weather) && !("stormSeed" in s.weather)) {
    Object.assign(s.weather, { seed: 1, stormSeed: 1, climateTime: Reflect.get(s.weather, "elapsed") });
  }
  // Timer-based saves resume with the same clock and seed.
  if (s.weather && Object.hasOwn(s.weather,"clearFor") && !Object.hasOwn(s.weather,"cells")) {
    for (const key of ["clearFor","duration","age","severe","direction"]) Reflect.deleteProperty(s.weather,key);
    s.weather.cells = [];
  }
  if (s.weather && !Object.hasOwn(s.weather,"strike")) {
    s.weather.strike = {...strikeModel};
    check(Array.isArray(s.weather.cells));
    for (const c of s.weather.cells)
      Object.assign(c,{airMass:0,windTarget:0,shearBoost:0,spin:false});
  }
  if (s.weather && !Object.hasOwn(s.weather,"snow")) s.weather.snow=newSnow();
  if(s.weather && !Object.hasOwn(s.weather,"powderTicks")) s.weather.powderTicks=0;
  if(s.weather && !Object.hasOwn(s.weather,"visibleStrike")){
    s.weather.visibleStrike={...s.weather.strike};
    s.weather.boltPower=s.weather.flash;
    s.weather.arcDelay=0;
  }
  if(s.weather && !Object.hasOwn(s.weather,"tuning")) s.weather.tuning={...stormDefaults};
  fields(s.weather, {...new Weather(), snow: []});
  fields(s.weather.tuning,stormDefaults);
  for(const key of stormKeys) check(within(s.weather.tuning[key],minScale,maxScale));
  fields(s.weather.visibleStrike,strikeModel);
  check(within(s.weather.visibleStrike.intensity,0,1) && within(s.weather.boltPower,0,1));
  check(Number.isSafeInteger(s.weather.powderTicks) && s.weather.powderTicks>=0);
  // The original 36 surfaces ended with the regional ground pack.
  if(Array.isArray(s.weather.snow) && s.weather.snow.length===36)
    s.weather.snow.splice(35,0,...newSnow().slice(35,-1));
  // Doorway drifts were inserted immediately before the ground deposit.
  if(Array.isArray(s.weather.snow) && s.weather.snow.length===surfaces.length-1)
    s.weather.snow.splice(-1,0,{...bare});
  check(Array.isArray(s.weather.snow) && s.weather.snow.length===surfaces.length);
  for(const [index,deposit] of s.weather.snow.entries()) {
    const samples=index<roofIndex ? eaveCount(surfaces[index].kind==="glass") : index===roofIndex ? roofSamples : zones[index-roofIndex-1]?.count;
    if(deposit?.grid && samples) {
      fields(deposit,{...bare,grid:{}});
      const g=deposit.grid;
      fields(g,{depth:[],mass:[],revision:0});
      check(Number.isSafeInteger(g.revision) && g.revision>=0);
      check(Array.isArray(g.mass) && Array.isArray(g.depth));
      // Older saves may lack the last tile of a walkway.
      // Preserve the existing tracks and seed each new tile with its zone mean.
      const name=surfaces[index].name;
      if((name==="Port catwalk" || name==="Starboard catwalk" || name==="Stair landings") &&
         g.mass.length===samples-n*n && g.depth.length===samples-n*n){
        g.mass.push(...Array(n*n).fill(deposit.mass));
        g.depth.push(...Array(n*n).fill(deposit.depth));
      }
      if(index===drifts.index && g.mass.length===originalDriftCount && g.depth.length===originalDriftCount){
        const extra=Array(samples-originalDriftCount).fill(0);
        g.mass.push(...extra);
        g.depth.push(...extra);
        deposit.mass*=originalDriftCount/samples;
        deposit.depth*=originalDriftCount/samples;
      }
      check(g.mass.length===samples && g.depth.length===samples);
      let mass=0,depth=0;
      for(let i=0;i<samples;i++){
        check(within(g.mass[i],0,1e6) && within(g.depth[i],g.mass[i]/400,g.mass[i]/80));
        mass+=g.mass[i];
        depth+=g.depth[i];
      }
      check(Math.abs(mass/samples-deposit.mass)<1e-7 && Math.abs(depth/samples-deposit.depth)<1e-7);
    } else fields(deposit,bare);
    check(within(deposit.temperature,-150,150) && within(deposit.mass,0,1e6)
      && within(deposit.depth,deposit.mass/400,deposit.mass/80));
  }
  fields(s.weather.strike,strikeModel);
  check(within(s.weather.strike.intensity,0,1) && s.weather.strike.target.length<40);
  check(Array.isArray(s.weather.cells) && s.weather.cells.length <= 96);
  for (const c of s.weather.cells) {
    fields(c,cellModel);
    check(within(c.airMass,-50,50) && within(c.windTarget,0,100) && within(c.shearBoost,0,110));
    check(within(c.life,1,stormBase.life[1]*maxScale) && within(c.age,0,c.life) && within(c.radius,1,stormBase.radius[1]*maxScale)
      && within(c.moisture,0,1) && within(c.charge,0,1) && within(c.peak,0,200));
  }
  for (const seed of [s.weather.seed, s.weather.stormSeed])
    check(Number.isInteger(seed) && within(seed, 0, 0xffffffff));
  check(s.weather.elapsed >= 0 && within(s.weather.climateTime,0,1e12));
  if(v && Object.hasOwn(v,"radioSound")){
    const sound=v.radioSound!;
    fields(sound,defaultRadioSound);
    check(within(sound.volume,0,100) && within(sound.squelch,0,100));
  }
  if (v && Object.hasOwn(v, "ammo")) {
    // Older saves tracked a shared pack or separate finite turret reserves.
    const saved = v.ammo!;
    // Saves from before the rifle start with a full magazine.
    if (saved && typeof saved === "object" && !("rifle" in saved)) Object.assign(saved, { rifle: initialAmmo.rifle });
    if (saved && typeof saved === "object" && ("grenades" in saved || "portReserve" in saved)) {
      const limits = "grenades" in saved ? { grenades: 12 } : { portReserve: 20, starboardReserve: 20 };
      fields(saved, { ...initialAmmo, ...limits });
      for (const [key, max] of Object.entries(limits)) {
        const count = Reflect.get(saved, key);
        check(Number.isInteger(count) && within(count, 0, max));
      }
      v.ammo = { shells: saved.shells, rifle: saved.rifle, port: saved.port, starboard: saved.starboard };
    }
    const ammo = v.ammo!;
    fields(ammo, initialAmmo);
    for (const key of Object.keys(initialAmmo) as (keyof Ammo)[])
      check(Number.isInteger(ammo[key]) && within(ammo[key], 0, initialAmmo[key]));
  }
  fields(v, {
    ...(v?.ammo ? { ammo: initialAmmo } : {}),
    ...(v?.radioSound ? {radioSound:defaultRadioSound} : {}),
    overview: false,
    fast: false,
    run: false,
    seated: false,
    channel: 1,
    headlights: "Auto",
    cabLight: false,
    yaw: 0,
    pitch: 0,
  });
  fields(p, { deck: 0, x: 0, z: 0 });
  check(within(j.trailerAngle,-maxBend,maxBend));
  const semiOutside=s.layout?.vehicle==="semi" && p.deck===-2;
  if(semiOutside) check(Number.isFinite(p.x) && Number.isFinite(p.z) && semiRoadFits(p,j.trailerAngle));
  if(s.afoot!==undefined) {
    fields(s.afoot,{storey:0,raised:0});
    check(Number.isInteger(s.afoot.storey) && within(s.afoot.storey,0,200) && within(s.afoot.raised,0,100));
  }
  // On foot, anywhere the vehicle itself is not.
  if(p.deck===-2) check(within(p.x,-1e6,1e6) && within(p.z,-1e6,1e6));
  else position(p);
  check(
    within(j.charge, 0, 100) &&
      within(j.hour, 0, 24) &&
      Number.isInteger(j.day) &&
      j.day >= 1 &&
      within(j.speed, -5, 5) &&
      j.throttle === 0 && j.steering === 0 &&
      within(j.yaw,-Math.PI,Math.PI) &&
      within(j.turnStart,0,1000) && within(j.spurOrigin,0,1000) &&
      within(j.cruise, 0.5, 5) &&
      within(j.extension, 0, 1) &&
      within(j.stairLift, 0, 1) &&
      j.odometer >= 0,
  );
  check(
    within(s.stamina, 0, 1) &&
      typeof s.exhausted === "boolean" &&
      within(s.recoveryDelay, -1, 1),
  );
  check(
    ["Auto", "On", "Off"].includes(v.headlights) &&
      within(v.channel, 1, 12) &&
      within(v.pitch, -1.23, 0.95) &&
      within(v.yaw, -2.55, 2.55),
  );
  check(
    !v.seated ||
      (!s.route &&
        !v.overview &&
        p.deck === 0 &&
        p.z <= -7.5 &&
        p.x >= -3.5 &&
        p.x <= 0.5),
  );
  if (!s.perimeterStairs && s.layout && typeof s.layout === "object") migrateStairs(s);
  if (!s.westboundExpress && s.layout && typeof s.layout === "object") reverseExpress(s);
  // Earlier layouts allowed furniture and wall slots across the hatch.
  if (s.layout && typeof s.layout === "object" && !Object.hasOwn(s.layout,"levels")) {
    for (const face of turretEntries) {
      delete s.layout[wallKey(face)];
      delete s.layout[[1, face.x, face.z].join()];
    }
  }
  // Bring players saved in the old outboard Engineering cells inside the new walls.
  if (!s.route && p.deck === -1 && p.z >= -9.3 && p.z <= -7.7 &&
      Math.abs(p.x) > 2.3 && Math.abs(p.x) <= 3.3)
    p.x = Math.sign(p.x) * 2.25;
  validateLayout(s.layout, s.route || semiOutside ? undefined : p);
  if (s.route) s.route = readRoute(p, s.route, s.layout);
  return s;
}
