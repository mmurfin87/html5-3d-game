import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
import { condition, thermostats } from "../src/hvac.ts";
import { temperatures, zeros, advanceRooms, envelope } from "../src/thermal.ts";
import { CabDoors } from "../src/doors.ts";
import { Structure, homeship } from "../src/ship.ts";
import { stepJourney } from "./support/journey.mjs";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("shared compressor and resistance bank respect closed vents and total ratings",()=>{
  const controls=thermostats();
  for(const c of Object.values(controls)) c.mode="Heat";
  controls.Storage.vent=false;
  const air=condition(zeros(),controls,-30,true);
  assert.equal(air.kw,16);
  assert.equal(air.backup,6);
  assert.equal(air.output.Storage,0);
  const sum=v=>Object.values(v).reduce((a,b)=>a+b);
  assert.ok(Math.abs(sum(air.draw)-16)<1e-8);
  assert.ok(Math.abs(sum(air.output)-18)<1e-8);
});

test("one-way modes, automatic cooling and deadband",()=>{
  const t=temperatures(), controls=thermostats();
  t.Cab=32;
  t.Habitat+=.2;
  const air=()=>condition(t,controls,35,true);
  assert.equal(air().output.Habitat,0);
  assert.ok(air().output.Cab<0);
  controls.Cab.mode="Heat";
  assert.equal(air().kw,0);
  controls.Cab.mode="Cool";
  t.Cab=0;
  assert.equal(air().kw,0);
});

test("cold-start heat is metered and lost on isolation, trip or reserve",()=>{
  const j=new Journey(structure, new Clock());
  j.rooms.Cab=0;
  j.clock.hour=0;
  const energy=j.storedKWh;
  const output=stepJourney(j, 1,Infinity,-5);
  assert.ok(j.bus.delivered.hvac>0);
  assert.ok(Math.abs(energy-j.storedKWh-j.bus.load/10)<1e-8);
  advanceRooms(j.rooms,j.frost,envelope(structure.plan),new CabDoors(structure),1,-5,0,0,0,output);
  assert.ok(j.rooms.Cab>0);
  j.toggleBreaker("hvac");
  assert.equal(stepJourney(j, 1).Cab,0);
  j.toggleBreaker("hvac");
  j.charge=.05;
  assert.equal(stepJourney(j, 1).Cab,0);
  j.charge=50;
  j.trips.main="overload";
  assert.equal(stepJourney(j, 1).Cab,0);
});

test("hard acceleration pauses HVAC and cruising restores it",()=>{
  const j=new Journey(structure, new Clock());
  j.rooms=zeros();
  j.toggleSteps();
  stepJourney(j, 1);
  Object.assign(j, {requested: false, extension: 0});
  j.command("nav");
  let paused=false;
  for(let i=0;i<220;i++){
    const output=stepJourney(j, 1/60,Infinity,-30);
    if(j.climatePaused){paused=true;assert.equal(output.Cab,0)}
  }
  assert.ok(paused);
  assert.equal(j.speed,5);
  assert.ok(j.bus.load>j.driveKW && j.bus.delivered.hvac>0);
});
