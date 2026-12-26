import {roads} from "../src/route.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { LocalStore } from "../src/saves.ts";
import { capture, decode } from "./support/oldSaves.mjs";
import {
  Walker,
  Structure,
  tile,
  open,
  ladderTop,
  switchback,
  homeship,
} from "../src/ship.ts";
import { validateLayout } from "../src/layout.ts";
import { Journey } from "../src/power.ts";
import { Weather } from "../src/weather.ts";
import {snowfall} from "./support/snow.mjs";

const settings = {
  overview: false,
  fast: true,
  run: false,
  seated: false,
  channel: 4,
  headlights: "Auto",
  cabLight: true,
  yaw: 0,
  pitch: -0.19,
};
const spawn = { deck: 1, x: 0, z: 0 };
function snapshot(w = new Walker({ ...spawn }, new Vehicle(structure))) {
  const j = new Journey(structure, new Clock());
  j.toggleSteps();
  stepJourney(j, 1);
  Object.assign(j, {requested: false, extension: 0});
  j.command("nav");
  stepJourney(j, 0.25);
  const weather = new Weather();
  weather.seed = 1;
  weather.seek(600,j.clock.hour,j.distance*1.8);
  snowfall(weather, w.vehicle.snow, 1, 1);
  return capture(j, w, weather, { ...settings });
}
test("save slots round-trip independently with travel, storm and custom deck", async () => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  try {
    const store = new LocalStore();
    const custom = { "1,1,0": "bedN", "1,1,1": "foot", "wall,1,4,1,x": "desk,window,shelf" };
    validateLayout(custom, spawn);
    structure.install(custom);
    assert.equal(tile(1, 1, 0, structure.plan), "bedN");
    for (const z of [0, 1]) assert.equal(open(1, 1, z, structure.plan), false);
    const s = snapshot();
    await store.write("1", JSON.stringify(s));
    structure.install({});
    await store.write("2", JSON.stringify(snapshot()));
    assert.equal(await store.read("3"), null);
    const loaded = decode(await store.read("1"));
    // The cab light setting only repeated the light itself.
    assert.deepEqual(loaded, { ...s, settings: { ...s.settings, cabLight: false } });
    assert.deepEqual(decode(await store.read("2")).layout, {});
    assert.ok(loaded.journey.speed > 0 && loaded.weather.cells.length > 0);
  } finally {
    structure.install({});
    delete globalThis.localStorage;
  }
});
test("invalid saves and layouts leave the live deck untouched", () => {
  for (const plan of [
    { "1,0,0": "bedN", "1,0,1": "foot" },
    { "1,1,0": "bed" },
    { "1,1,0": "bedN" },
    { "1,1,1": "foot" },
    { "1,1,0": "bedN", "1,1,1": "foot", "1,1,-1": "foot" },
    { "1,1,0": "bedN", "1,1,1": "foot", "1,2,1": "bedE" },
    { "1,-4,1": "floor" },
    { "0,-2,-8": "wall" },
    { "1,1,0": "bad" },
    { "1,0,-2": "wall", "1,-4,-2": "wall", "1,4,-2": "wall" },
    { "1,0,2": "wall", "1,-4,2": "wall", "1,4,2": "wall" },
  ]) {
    assert.throws(() => validateLayout(plan), JSON.stringify(plan));
  }
  assert.throws(() =>
    validateLayout({ "1,1,0": "bedN", "1,1,1": "foot" }, { ...spawn, x: 0.35 }),
  );
  for (const bad of [
    { version: 2 },
    { player: { deck: 0, x: 1, z: 50 } },
    { journey: { charge: -20 } },
    { settings: {} },
    { layout: { "1,0,0": "bed" } },
  ]) {
    assert.throws(() => decode(JSON.stringify({ ...snapshot(), ...bad })));
  }
  assert.equal(tile(1, 0, 0, structure.plan), "floor");
});
test("stairs resume with their progress and direction", () => {
  for (const [start, dx, dz] of [
    [ladderTop, -1, 0],
    [switchback[1], 1, 0],
    [{ x: -4, z: 4, deck: 0 }, 0, -1],
    [{ x: 5, z: 3, deck: 0 }, 0, 1],
  ]) {
    const w = new Walker({ ...start }, new Vehicle(structure));
    for (let i = 0; i < 20; i++) stepAlone(w, dx, dz, 1 / 60);
    assert.ok(w.route);
    const s = decode(JSON.stringify(snapshot(w)));
    const resumed = new Walker(s.player, new Vehicle(structure));
    resumed.route = s.route;
    assert.equal(resumed.height, w.height);
    for (let i = 0; i < 15; i++) {
      stepAlone(resumed, dx, dz, 1 / 60);
      stepAlone(w, dx, dz, 1 / 60);
    }
    assert.deepEqual(resumed.p, w.p);
  }
});

test("legacy saves clear only the furniture and fittings in the turret entrances", () => {
  const save = snapshot();
  const adjacent = { "1,4,1": "bedN", "1,4,2": "foot", "wall,1,-4,-1,x": "desk,window,shelf" };
  save.layout = { ...adjacent, "1,4,-7": "locker", "wall,1,-4,-7,x": "desk,window,shelf" };
  assert.deepEqual(decode(JSON.stringify(save)).layout, adjacent);
});

test("legacy Electronics positions move inboard of the new wheel clearance", () => {
  for (const sign of [-1, 1]) {
    const save = snapshot(new Walker({ deck: -1, x: sign * 3, z: -8 }, new Vehicle(structure)));
    assert.equal(decode(JSON.stringify(save)).player.x, sign * 2.25);
  }
});

test("atmosphere resumes and pre-climate saves inherit simulation time", () => {
  const save = snapshot();
  save.weather.climateTime = 3700;
  assert.deepEqual(decode(JSON.stringify(save)).weather, save.weather);
  save.weather.seed = -1;
  assert.throws(() => decode(JSON.stringify(save)));
  delete save.weather.seed;
  delete save.weather.stormSeed;
  delete save.weather.climateTime;
  const loaded = decode(JSON.stringify(save));
  assert.equal(loaded.weather.climateTime,save.weather.elapsed);
});

test("cell snapshots are independent, validated and resume without rerolling", () => {
  const save = snapshot();
  const a = Object.assign(new Weather(),structuredClone(save.weather));
  const b = Object.assign(new Weather(),decode(JSON.stringify(save)).weather);
  a.step(60,1);
  b.step(60,1);
  assert.deepEqual(b.cells,a.cells);
  save.weather.cells[0].radius = -1;
  assert.throws(()=>decode(JSON.stringify(save)));
  delete save.weather.cells;
  Object.assign(save.weather,{clearFor:2,duration:0,age:0,severe:false,direction:1});
  assert.deepEqual(decode(JSON.stringify(save)).weather.cells,[]);
});

test("rotation and strikes survive reload, older cells migrate without rotation",()=>{
  const save=snapshot();
  const w=new Weather();
  w.trigger("Tornado",0,0);
  w.step(36,1,1,12);
  save.weather=structuredClone({...w});
  const loaded=decode(JSON.stringify(save));
  assert.equal(loaded.weather.cells[0].spin,true);
  assert.deepEqual(loaded.weather.strike,w.strike);
  delete save.weather.strike;
  for(const cell of save.weather.cells)
    for(const key of ["spin","airMass","windTarget","shearBoost"]) delete cell[key];
  assert.equal(decode(JSON.stringify(save)).weather.cells[0].spin,false);
});

test("snow depth and mass round-trip and older saves start bare",()=>{
  const w=new Weather(),craft=new Vehicle(structure),pack=craft.snow;
  w.trigger("Blizzard",0,0);
  snowfall(w,pack,55,1,1,12,0,1);
  const save=capture(new Journey(structure, new Clock()),new Walker({...spawn}, craft),w,{...settings});
  const loaded=decode(JSON.stringify(save));
  assert.deepEqual(loaded.weather.snow,pack.deposits);
  pack.deposits[0].mass=0;
  assert.ok(save.weather.snow[0].mass>0);
  save.weather.snow[0].depth=-1;
  assert.throws(()=>decode(JSON.stringify(save)));
  delete save.weather.snow;
  assert.ok(decode(JSON.stringify(save)).weather.snow.every(s=>s.mass===0 && s.depth===0));
});

import {seedRoof,roofIndex} from "../src/snow.ts";
import {tread} from "../src/roofSnow.ts";

test("roof tracks persist, invalid columns fail and a uniform older pack remains usable",()=>{
  const w=new Weather(),craft=new Vehicle(structure),pack=craft.snow;
  seedRoof(pack.deposits);
  const roof=pack.deposits[roofIndex];
  for(let i=0;i<50;i++) tread(roof,0,i*.03,.054);
  const save=capture(new Journey(structure, new Clock()),new Walker({...spawn}, craft),w,{...settings});
  assert.deepEqual(decode(JSON.stringify(save)).weather.snow[roofIndex],roof);
  const stored=save.weather.snow[roofIndex];
  stored.grid.mass[0]=-1;
  assert.throws(()=>decode(JSON.stringify(save)));
  delete stored.grid;
  const uniform=decode(JSON.stringify(save)).weather.snow[roofIndex];
  tread(uniform,0,0,.05);
  assert.equal(uniform.grid.depth[0],stored.depth);
  assert.ok(uniform.depth<stored.depth);
});

import {seedExterior} from "../src/snow.ts";
import {localSnow,zones,spillDoors} from "../src/walkSnow.ts";
test("stair and deck tracks survive saves and roof-only saves retain ground snow",()=>{
  const w=new Weather(),craft=new Vehicle(structure),pack=craft.snow;
  seedExterior(pack.deposits);
  localSnow(pack.deposits,{deck:-2,x:-1,z:-11},.11,1,0);
  localSnow(pack.deposits,{deck:0,x:-5,z:1},.11,0,1);
  const save=capture(new Journey(structure, new Clock()),new Walker({...spawn}, craft),w,{...settings});
  const loaded=decode(JSON.stringify(save));
  assert.deepEqual(loaded.weather.snow,pack.deposits);
  const stair=zones.find(s=>s.name==="Front flight 1");
  save.weather.snow[stair.index].grid.depth.pop();
  assert.throws(()=>decode(JSON.stringify(save)));
  save.weather.snow.splice(35,save.weather.snow.length-36);
  for(const d of save.weather.snow.slice(29,35)) delete d.grid;
  Object.assign(save.weather.snow.at(-1),{mass:20,depth:.2});
  const older=decode(JSON.stringify(save)).weather.snow;
  assert.equal(older.at(-1).depth,.2);
  assert.equal(older[stair.index].depth,0);
  assert.deepEqual(older[roofIndex],pack.deposits[roofIndex]);
});

test("pre-doorway saves gain dry interior cells without losing exterior tracks",()=>{
  const w=new Weather(),craft=new Vehicle(structure),pack=craft.snow;
  seedExterior(pack.deposits);
  const save=capture(new Journey(structure, new Clock()),new Walker({...spawn}, craft),w,{...settings});
  const snow=save.weather.snow;
  const drift=zones.find(s=>s.name==="Doorway drifts");
  snow.splice(drift.index,1);
  for(const s of zones.filter(s=>["Port catwalk","Starboard catwalk","Stair landings"].includes(s.name))){
    const d=snow[s.index];
    for(const k of ["mass","depth"]){
      d.grid[k].splice(-64);
      d[k]=d.grid[k].reduce((a,b)=>a+b)/d.grid[k].length;
    }
  }
  const restored=decode(JSON.stringify(save)).weather.snow;
  assert.equal(restored[drift.index].mass,0);
  assert.deepEqual(restored.at(-1),snow.at(-1));
  assert.deepEqual(restored[roofIndex],snow[roofIndex]);
  const port=zones.find(s=>s.name==="Port catwalk");
  assert.equal(restored[port.index].grid.depth.length,port.count);
  assert.deepEqual(restored[port.index].grid.depth.slice(0,-64),snow[port.index].grid.depth);
});

test("single-tile doorway saves preserve centre drifts and start both sides dry",()=>{
  const w=new Weather(),craft=new Vehicle(structure),pack=craft.snow;
  seedExterior(pack.deposits);
  const doors=craft.doors;
  doors.leaves[0].open=1;
  spillDoors(pack.deposits,doors);
  const save=capture(new Journey(structure, new Clock()),new Walker({...spawn}, craft),w,{...settings});
  const zone=zones.find(s=>s.name==="Doorway drifts"),d=save.weather.snow[zone.index];
  for(const k of ["mass","depth"]){
    d.grid[k].length=11*64;
    d[k]=d.grid[k].reduce((a,b)=>a+b)/d.grid[k].length;
  }
  const recovered=decode(JSON.stringify(save)).weather.snow[zone.index];
  assert.deepEqual(recovered.grid.mass.slice(0,11*64),d.grid.mass);
  assert.ok(recovered.grid.mass.slice(11*64).every(m=>m===0));
  assert.ok(Math.abs(recovered.mass*3-d.mass)<1e-9);
});

test("mid-snowfall saves include falling powder, pane and panel grids",()=>{
  const w=new Weather(),craft=new Vehicle(structure),pack=craft.snow;
  w.queueSnow(12,0);
  snowfall(w,pack,1.875,8,1,12,0,1);
  const save=capture(new Journey(structure, new Clock()),new Walker({...spawn}, craft),w,{...settings});
  const loaded=decode(JSON.stringify(save));
  assert.equal(loaded.weather.powderTicks,5);
  assert.deepEqual(loaded.weather.snow,pack.snapshot());
  delete save.weather.powderTicks;
  assert.equal(decode(JSON.stringify(save)).weather.powderTicks,0);
  save.weather.snow[10].grid.depth.pop();
  assert.throws(()=>decode(JSON.stringify(save)));
});

test("legacy driving saves resume with the front steps fully raised", () => {
  const save = snapshot();
  delete save.journey.stepsRequestedUp;
  save.journey.stairLift = 0.25;
  const { journey } = decode(JSON.stringify(save));
  assert.equal(journey.stepsRequestedUp, true);
  assert.equal(journey.stairLift, 1);
  assert.ok(journey.speed > 0);
});

test("radio sound settings round trip and reject invalid percentages",()=>{
  const save=snapshot();
  save.settings.radioSound={volume:68,muted:true,auto:false,squelch:45};
  assert.deepEqual(decode(JSON.stringify(save)).settings.radioSound,save.settings.radioSound);
  save.settings.radioSound.squelch=101;
  assert.throws(()=>decode(JSON.stringify(save)));
});

test("Ammunition stays with the save and rejects impossible counts", () => {
  const save = snapshot();
  save.settings.ammo = { shells: 4, rifle: 17, port: 0, starboard: 3 };
  assert.deepEqual(decode(JSON.stringify(save)).settings.ammo, save.settings.ammo);
  for (const invalid of [{ shells: 7 }, { rifle: 31 }, { starboard: -1 }, { port: 6 }, { starboard: 1.5 }]) {
    const altered = structuredClone(save);
    Object.assign(altered.settings.ammo, invalid);
    assert.throws(() => decode(JSON.stringify(altered)));
  }
});

test("Engineering feeds survive saves and default on in older saves", () => {
  const save = snapshot();
  save.journey.circuits.radar = false;
  save.journey.circuits["solar.port.pv.1"] = false;
  assert.deepEqual(decode(JSON.stringify(save)).journey.circuits, save.journey.circuits);
  save.journey.circuits.radio = 1;
  assert.throws(() => decode(JSON.stringify(save)));
  delete save.journey.circuits;
  assert.deepEqual(decode(JSON.stringify(save)).journey.circuits, new Journey(structure, new Clock()).circuits);
});

test("Legacy packs and reserves preserve loaded magazines", () => {
  const save = snapshot();
  const saved = { shells: 4, port: 0, starboard: 3 };
  const loaded = { ...saved, rifle: 30 };
  save.settings.ammo = saved;
  assert.deepEqual(decode(JSON.stringify(save)).settings.ammo, loaded);
  save.settings.ammo = { ...saved, grenades: 0 };
  assert.deepEqual(decode(JSON.stringify(save)).settings.ammo, loaded);
  save.settings.ammo = { ...saved, portReserve: 0, starboardReserve: 11 };
  assert.deepEqual(decode(JSON.stringify(save)).settings.ammo, loaded);
});

test("old saves inherit the active lightning bolt",()=>{
  const save=snapshot();
  delete save.weather.visibleStrike;
  delete save.weather.boltPower;
  delete save.weather.arcDelay;
  const loaded=decode(JSON.stringify(save)).weather;
  assert.deepEqual(loaded.visibleStrike,loaded.strike);
  assert.equal(loaded.boltPower,loaded.flash);
});

test("per-door modes migrate to one auto switch", () => {
  const load = extra => {
    const save = {...snapshot(new Walker({...spawn}, new Vehicle(structure))), ...extra};
    delete save.autoDoors;
    delete save.openDoors;
    const loaded = decode(JSON.stringify(save));
    assert.ok(!("locks" in loaded) && !("manualDoors" in loaded));
    return [loaded.autoDoors, loaded.openDoors];
  };
  assert.deepEqual(load({}), [true,[]]);
  assert.deepEqual(load({locks:["Greenhouse"],manualDoors:[{name:"Cockpit",open:true}]}), [true,[]]);
  // A journey saved in lockdown stays shut.
  assert.deepEqual(load({locks:["Port"],manualDoors:[{name:"Patio",open:true},{name:"Cockpit",open:false}]}), [false,["Patio"]]);
  assert.throws(() => load({manualDoors:[{name:"Nowhere",open:true}]}));
});

test("the auto switch and doors left open survive saves", () => {
  const walker = new Walker({...spawn}, new Vehicle(structure)), {doors} = walker;
  const load = () => { const s = decode(JSON.stringify(snapshot(walker))); return [s.autoDoors,s.openDoors]; };
  doors.leaves[1].press();
  assert.deepEqual(load(), [true,[]]);
  doors.setAuto(false);
  doors.leaves[1].press();
  assert.deepEqual(load(), [false,[doors.leaves[1].name]]);
  // A crew lock saves as the state it goes back to.
  Object.assign(doors.leaves[1],{secured:"Open",manualOpen:false});
  assert.deepEqual(load(), [false,[doors.leaves[1].name]]);
});

test("legacy open cab windows are discarded without affecting door settings", () => {
  const state = snapshot();
  assert.ok(!Object.hasOwn(state, "windows"));
  const loaded = decode(JSON.stringify({...state, windows:[true,true], autoDoors:false, openDoors:["Port"]}));
  assert.ok(!Object.hasOwn(loaded, "windows"));
  assert.deepEqual(loaded.openDoors,["Port"]);
});

test("map facing survives saves and earlier saves default to forward",()=>{
  const save=snapshot();
  save.journey.reversed=true;
  assert.equal(decode(JSON.stringify(save)).journey.reversed,true);
  delete save.journey.reversed;
  assert.equal(decode(JSON.stringify(save)).journey.reversed,false);
});

test("off-road position and heading round trip and old road saves still load",()=>{
  const save=snapshot();
  Object.assign(save.journey,{lateral:-58,yaw:1.4,longitudinal:-28});
  assert.deepEqual(decode(JSON.stringify(save)).journey,save.journey);
  delete save.journey.longitudinal;
  delete save.journey.blocked;
  assert.equal(decode(JSON.stringify(save)).journey.longitudinal,0);
});

test("breaker latches and priorities persist, migrate and reject impossible faults", () => {
  const save = snapshot(), j = save.journey;
  j.trips.radio = "surge";
  j.firstShed = "weather";
  const loaded = decode(JSON.stringify(save)).journey;
  assert.equal(loaded.trips.radio, "surge");
  assert.equal(loaded.firstShed, "weather");
  j.trips.radio = "motor";
  assert.throws(() => decode(JSON.stringify(save)));
  for (const key of ["trips","firstShed","shedding","peakFaultKW"]) delete j[key];
  delete j.circuits.main;
  delete j.circuits.actuator;
  j.circuits.radio = false;
  const legacy = decode(JSON.stringify(save)).journey;
  assert.ok(legacy.circuits.main && legacy.circuits.actuator);
  assert.equal(legacy.circuits.radio, false);
  assert.equal(legacy.trips.radio, "");
});

test("saves from before the camera breaker load with it closed", () => {
  const save = snapshot(), j = save.journey;
  j.trips.cameras = "surge";
  assert.equal(decode(JSON.stringify(save)).journey.trips.cameras, "surge");
  delete j.trips.cameras;
  delete j.circuits.cameras;
  j.trips.radio = "surge";
  const loaded = decode(JSON.stringify(save)).journey;
  assert.equal(loaded.trips.cameras, "");
  assert.equal(loaded.trips.radio, "surge");
  assert.equal(loaded.circuits.cameras, true);
});

test("map destination is validated and survives a journey save",()=>{
  const save=snapshot();
  save.map.destination=roads[10].key;
  Object.assign(save.journey,{destinationRoad:10,destinationBeatty:true,destinationAt:51});
  assert.equal(decode(JSON.stringify(save)).journey.destinationAt,51);
  save.journey.destinationRoad=5000;
  assert.throws(()=>decode(JSON.stringify(save)));
  for(const key of ["destinationRoad","destinationBeatty","destinationAt","arrived"]) delete save.journey[key];
  assert.equal(decode(JSON.stringify(save)).journey.destinationRoad,-1);
});

import { Pack } from "../src/dogs.ts";
test("Save slots retain dog learning and reject corrupted dog state", () => {
  const save = snapshot();
  const pack = new Pack(new CabDoors(structure));
  pack.pet({x:-2,z:-6,deck:0,name:"p1"});
  save.dogs = pack.save();
  assert.deepEqual(decode(JSON.stringify(save)).dogs, save.dogs);
  save.dogs.dogs[0].energy = 5;
  assert.throws(() => decode(JSON.stringify(save)));
});

import { Crew } from "../src/crew.ts";
import { CabDoors } from "../src/doors.ts";
import { pens } from "../src/pen.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { stepJourney } from "./support/journey.mjs";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());
test("Save slots retain the crew, accept older saves and reject corrupted crew state", () => {
  const save = snapshot();
  assert.equal(decode(JSON.stringify(save)).crew, undefined);
  save.crew = new Crew(new Pack(new CabDoors(structure))).save();
  // Beds have moved since saves were in this version, and their owners with them.
  const beds = [["1:-2,7", "1:-4,7"], ["1:1,7", "1:2,7"], ["1:0,7", "1:0,7"], ["1:2,4", "1:3,4"]];
  save.crew.members.forEach((m, i) => { m.bed = beds[i][0]; });
  const { crew } = decode(JSON.stringify(save));
  assert.deepEqual(crew, { ...save.crew, members: save.crew.members.map((m, i) => ({ ...m, bed: beds[i][1] })) });
  save.crew.members[0].skills.gunnery = 7;
  assert.throws(() => decode(JSON.stringify(save)));
});

test("Older saves give everyone's memories of their only player to the first one", () => {
  const save = snapshot(), crew = new Crew(new Pack(new CabDoors(structure)));
  crew.reset(undefined, 18);
  crew.pack.pet({ ...crew.pack.dogs[0], name: "Player" }, 0);
  crew.experience(0, "Player", "Rescued by", 0.1);
  Object.assign(crew.members[0], { said: { met: 1, "memory:saved": 1, grief: 2 }, facts: { "saved:Mara:Player": 1 } });
  save.dogs = crew.pack.save();
  save.crew = crew.save();
  const loaded = decode(JSON.stringify(save)), [m] = loaded.crew.members;
  assert.doesNotMatch(JSON.stringify(loaded), /\bPlayer\b/);
  assert.deepEqual(m.bonds.p1, crew.members[0].bonds.Player);
  assert.deepEqual(m.said, { "met:p1": 1, "memory:saved:p1": 1, grief: 2 });
  assert.deepEqual(m.facts, { "saved:Mara:p1": 1 });
  assert.deepEqual(loaded.dogs.dogs[0].bonds.p1, crew.pack.dogs[0].bonds.Player);
  assert.deepEqual(decode(JSON.stringify(loaded)), loaded);
});

test("temperature and frost are saved independently and older trucks start warm",()=>{
  const save=snapshot(), j=save.journey;
  j.rooms.Greenhouse=-7.5;
  j.frost.Habitat=.3;
  const loaded=decode(JSON.stringify(save)).journey;
  assert.deepEqual(loaded.rooms,j.rooms);
  assert.deepEqual(loaded.frost,j.frost);
  j.frost.Cab=2;
  assert.throws(()=>decode(JSON.stringify(save)));
  delete j.rooms;
  delete j.frost;
  assert.deepEqual(decode(JSON.stringify(save)).journey.rooms,new Journey(structure, new Clock()).rooms);
});

test("thermostat settings persist, migrate and reject invalid targets",()=>{
  const s=snapshot();
  s.journey.controls.Cab={target:23,mode:"Heat",vent:false};
  const read=()=>decode(JSON.stringify(s)).journey;
  assert.deepEqual(read().controls.Cab,s.journey.controls.Cab);
  s.journey.controls.Cab.target=100;
  assert.throws(read);
  delete s.journey.controls;
  delete s.journey.circuits.hvac;
  delete s.journey.trips.hvac;
  assert.deepEqual(read().controls,new Journey(structure, new Clock()).controls);
  assert.equal(read().circuits.hvac,true);
});

test("legacy street indices and reordered destination keys resolve to the original street",()=>{
  const save=snapshot();
  const center=roads.find(r=>r.name==="Center Street");
  const old={...save};
  delete old.map;
  Object.assign(old.journey,{street:10,distance:30,destinationRoad:10,destinationAt:40,destinationBeatty:true});
  const restored=decode(JSON.stringify(old)).journey;
  assert.equal(restored.street,center.index);
  assert.equal(restored.destinationRoad,center.index);
  save.map.street=center.key;
  save.map.destination=center.key;
  assert.equal(decode(JSON.stringify(save)).journey.destinationRoad,center.index);
  save.map.street="removed@123";
  const stopped=decode(JSON.stringify(save)).journey;
  assert.equal(stopped.street,0);
  assert.equal(stopped.destinationRoad,-1);
  assert.equal(stopped.autopilot,false);
});
test("lighting saves keep individual bunks and migrate legacy white cab lamps",()=>{
  const s=snapshot();
  const read=()=>decode(JSON.stringify(s)).journey;
  s.journey.lights={cab:"Red",ceiling:true,kitchen:false,bunks:["0,7"]};
  assert.deepEqual(read().lights,s.journey.lights);
  s.journey.lights.bunks.push("0,7");
  assert.throws(read);
  delete s.journey.lights;
  for(const id of ["dome","lamps"]){
    delete s.journey.circuits[id];
    delete s.journey.trips[id];
  }
  assert.equal(read().lights.cab,"White");
  assert.ok(read().circuits.lamps);
});

test("older saves and chicken saves load, malformed flocks are rejected",async()=>{
  const {newFlock,stepFlock}=await import("../src/chickens.ts");
  const s=snapshot();
  assert.equal(decode(JSON.stringify(s)).flock,undefined);
  s.flock=newFlock();
  const run = pens(structure.plan)[0];
  for(let i=0;i<1200;i++)stepFlock(s.flock,1/30,false, run);
  assert.deepEqual(decode(JSON.stringify(s)).flock,s.flock);
  s.flock.birds[0].goal.x=100;
  assert.throws(()=>decode(JSON.stringify(s)));
});

test("storm settings round-trip, migrate and reject unsafe multipliers",()=>{
  const save=snapshot();
  const defaults={...save.weather.tuning};
  save.weather.tuning.duration=2;
  save.weather.tuning.snow=.5;
  assert.deepEqual(decode(JSON.stringify(save)).weather.tuning,save.weather.tuning);
  save.weather.tuning.duration=0;
  assert.throws(()=>decode(JSON.stringify(save)));
  delete save.weather.tuning;
  assert.deepEqual(decode(JSON.stringify(save)).weather.tuning,defaults);
});

test("legacy climbs resume on the old landing and retired door modes are discarded", () => {
  const save = snapshot();
  delete save.perimeterStairs;
  save.manualDoors = [{name:"Starboard fore",open:true}];
  save.player = {deck:0,x:1,z:-4.5};
  save.route = {start:{deck:0,x:1,z:-3},end:{deck:2,x:1,z:-6},progress:.5,sign:-1};
  const loaded = decode(JSON.stringify(save));
  assert.equal(loaded.route,null);
  assert.deepEqual(loaded.player,save.route.start);
  assert.deepEqual(loaded.openDoors,[]);
});

test("eastbound express saves keep their height on the reversed flight", () => {
  const save = snapshot();
  delete save.westboundExpress;
  save.player = {deck:0,x:-3,z:-7};
  save.route = {start:{deck:0,x:-4,z:-7},end:{deck:2,x:-1,z:-7},progress:1/3,sign:-1};
  const loaded = decode(JSON.stringify(save));
  assert.equal(loaded.player.x,-2);
  assert.equal(loaded.route.direction.x,-1);
  assert.equal(loaded.route.progress,1/3);
});

test("cab switches persist and default to on in older saves", () => {
  const save = snapshot();
  save.journey.switches.scanner = false;
  save.journey.switches.cameraRight=false;
  assert.equal(decode(JSON.stringify(save)).journey.switches.cameraRight,false);
  delete save.journey.switches.cameraLeft;
  delete save.journey.switches.cameraRight;
  assert.equal(decode(JSON.stringify(save)).journey.switches.cameraRight,true);
  assert.equal(decode(JSON.stringify(save)).journey.switches.scanner, false);
  delete save.journey.switches;
  assert.deepEqual(decode(JSON.stringify(save)).journey.switches, new Journey(structure, new Clock()).switches);
});
