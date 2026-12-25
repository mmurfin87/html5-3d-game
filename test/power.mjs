import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
import { wings } from "../src/electrical.ts";
function run(j, seconds) {
  for (let n = 0; n < seconds * 60; n++) {
    stepJourney(j, 1 / 60);
    assert.ok(j.charge >= 0 && j.charge <= 100);
    if (!j.charge) assert.equal(j.speed, 0);
  }
}
function readyTruck() {
  const j = new Journey(structure, new Clock());
  j.toggleSteps();
  run(j, 1);
  return j;
}
function stow(j) {
  Object.assign(j, {requested: false, extension: 0});
  return j;
}
test("an engaged pilot waits for the panels, then drives off", () => {
  const j = readyTruck();
  j.command("nav");
  run(j, 2);
  assert.ok(j.autopilot && j.pilotAlert && j.panelsWaiting);
  assert.equal(j.state, "Retract solar panels");
  assert.equal(j.odometer, 0);
  j.command("solar");
  assert.ok(j.panelsWaiting && !j.pilotAlert);
  assert.equal(j.state, "Retracting solar panels");
  run(j, 2);
  assert.ok(j.extension > 0 && j.panelsWaiting);
  assert.equal(j.odometer, 0);
  run(j, 2);
  assert.equal(j.extension, 0);
  assert.ok(j.autopilot && !j.pilotWaiting && j.speed > 0);
  assert.equal(j.state, "Cruising");
});
test("switching off a pilot that waits for the panels leaves them out", () => {
  const j = readyTruck();
  j.command("nav");
  run(j, 1);
  j.command("nav");
  run(j, 1);
  assert.ok(!j.autopilot && !j.panelsWaiting && !j.pilotAlert);
  assert.equal(j.extension, 1);
  assert.equal(j.odometer, 0);
});
test("deploying panels while cruising brakes the truck until they are back in", () => {
  const j = stow(readyTruck());
  j.command("nav");
  run(j, 4);
  assert.equal(j.speed, 5);
  j.command("solar");
  stepJourney(j, 1 / 60);
  assert.ok(j.speed > 4.9 && j.speed < 5);
  run(j, 3);
  assert.ok(j.autopilot && j.pilotAlert);
  assert.equal(j.speed, 0);
  j.command("solar");
  run(j, 7);
  assert.equal(j.speed, 5);
});
test("a waiting pilot reports wing motors that cannot retract the panels", () => {
  const j = readyTruck();
  j.toggleBreaker("actuator");
  j.command("nav");
  j.command("solar");
  run(j, 4);
  assert.equal(j.state, "Wing drive offline");
  assert.equal(j.odometer, 0);
});
test("the camper van and semi cruise with their panels out", () => {
  for (const vehicle of ["van", "semi"]) {
    const j = new Journey({plan: {vehicle}}, new Clock());
    Object.assign(j, {stepsRequestedUp: true, stairLift: 1});
    j.command("nav");
    run(j, 1);
    assert.equal(j.extension, 1);
    assert.ok(!j.pilotWaiting && j.speed > 0);
  }
});
test("an engaged pilot waits for the steps, then drives off", () => {
  const j = stow(new Journey(structure, new Clock()));
  j.command("nav");
  run(j, 1);
  assert.ok(j.autopilot && j.pilotWaiting);
  assert.equal(j.odometer, 0);
  assert.ok(j.canToggleSteps);
  j.toggleSteps();
  run(j, .25);
  assert.ok(j.pilotWaiting);
  assert.equal(j.odometer, 0);
  run(j, 2);
  assert.ok(j.autopilot && !j.pilotWaiting && j.speed > 0);
  assert.ok(!j.canToggleSteps);
});
test("a waiting pilot can be stopped, switched off or lose power", () => {
  for (const cancel of [j => j.command("stop"), j => j.command("nav"),
    j => j.toggleBreaker("traction"), j => j.toggleBreaker("main")]) {
    const j = new Journey(structure, new Clock());
    j.command("nav");
    run(j, .5);
    cancel(j);
    run(j, .1);
    assert.equal(j.autopilot, false);
    j.toggleSteps();
    run(j, 2);
    assert.equal(j.odometer, 0);
  }
});
test("drive inputs cannot move the truck until steps are up", () => {
  const j = stow(new Journey(structure, new Clock()));
  function tryDrive() {
    for (const value of [1, -1]) {
      j.manual(value);
      assert.equal(j.throttle, 0);
    }
    assert.equal(j.odometer, 0);
  }
  tryDrive();
  run(j, 1);
  assert.equal(j.stairLift, 0);
  j.toggleSteps();
  run(j, 0.25);
  tryDrive();
  run(j, 1);
  assert.equal(j.odometer, 0);
  j.command("nav");
  run(j, 1);
  j.toggleSteps();
  run(j, 1);
  assert.equal(j.stairLift, 1);
  j.command("stop");
  run(j, 1);
  assert.equal(j.stairLift, 1);
  j.toggleSteps();
  j.manual(-1);
  j.command("nav");
  run(j, 1);
  assert.equal(j.speed, 0);
  assert.equal(j.stairLift, 0);
});
test("cruise starts immediately and continues across sunset, midnight and dawn", () => {
  const j = stow(readyTruck());
  j.cruise = 2;
  j.command("nav");
  stepJourney(j, 1 / 60);
  assert.ok(j.distance > 0);
  run(j, 170);
  assert.equal(j.clock.day, 2);
  assert.equal(j.clock.daylight, true);
  assert.equal(j.speed, 2);
  assert.equal(j.extension, 0);
});
test("stowed wings keep their top sections working and the rest phase in as they slide clear", () => {
  const j = new Journey(structure, new Clock());
  j.setSun({irradiance: 1000});
  const full = j.solar, each = j.sectionKW(wings[0].sections[0]);
  assert.equal(full, 1.6);
  stow(j);
  assert.equal(j.solar, full / 4);
  for (const { sections } of wings)
    assert.deepEqual(sections.map(id => j.sectionKW(id)), [each, 0, 0, 0]);
  // The covered sections rise together, and finish once their cells are in the open.
  let last = j.solar;
  for (let percent = 1; percent <= 100; percent++) {
    j.extension = percent / 100;
    const [top, ...lower] = wings[1].sections.map(id => j.sectionKW(id));
    assert.equal(top, each);
    assert.ok(lower.every(kw => kw === lower[0] && kw <= each));
    assert.ok(j.solar >= last && (j.solar > last || j.solar === full));
    last = j.solar;
  }
  assert.equal(last, full);
  j.extension = .4;
  assert.ok(Math.abs(j.solar / full - (2 + 6 * .5 * 2.21 / 2.16) / 8) < 1e-9);
  j.clock.hour = 23;
  assert.equal(j.solar, 0);
});
test("panels can change direction while driving manually without braking", () => {
  const j = readyTruck();
  j.manual(1);
  run(j, 4);
  const full = j.solar;
  assert.ok(full > 0);
  j.command("solar");
  run(j, 1);
  assert.ok(j.extension > 0 && j.extension < 1);
  assert.ok(j.solar > full / 4 && j.solar < full);
  assert.equal(j.speed, 5);
  j.command("solar");
  run(j, 2);
  assert.equal(j.extension, 1);
  assert.equal(j.speed, 5);
});
test("higher speeds cost more energy per metre in either direction", () => {
  const j = readyTruck();
  j.clock.hour = 22;
  j.manual(0.5);
  run(j, 3);
  const draw = j.draw,
    efficiency = j.efficiency;
  j.manual(1);
  run(j, 3);
  assert.ok(j.draw > 2 * draw && j.efficiency < efficiency);
  const full = j.draw;
  j.manual(-1);
  run(j, 6);
  assert.equal(j.speed, -5);
  assert.equal(j.draw, full);
  const before = { ...j };
  run(j, 1);
  assert.ok(
    j.charge < before.charge &&
      j.odometer > before.odometer &&
      j.distance < before.distance,
  );
});
test("manual takes over, brakes on release and preserves cruise setting", () => {
  const j = stow(readyTruck());
  j.cruise = 1;
  j.command("nav");
  run(j, 2);
  j.manual(-0.8);
  run(j, 5);
  assert.equal(j.autopilot, false);
  assert.equal(j.speed, -4);
  assert.equal(j.stairLift, 1);
  j.manual(0);
  run(j, 3);
  assert.equal(j.speed, 0);
  assert.equal(j.stairLift, 1);
  j.command("nav");
  run(j, 1);
  assert.equal(j.speed, 1);
});
for (const mode of ["auto", 1, -1]) {
  test("depletion stops " + mode + " and prevents empty restarts", () => {
    const j = readyTruck();
    j.clock.hour = 22;
    j.charge = 0.1;
    function start() {
      if (mode === "auto") stow(j).command("nav");
      else j.manual(mode);
    }
    start();
    run(j, 4);
    assert.equal(j.charge, 0);
    assert.equal(j.speed, 0);
    assert.equal(j.state, "Battery empty");
    assert.ok(j.odometer > 0);
    const end = j.distance;
    start();
    run(j, 1);
    assert.equal(j.distance, end);
    assert.equal(j.speed, 0);
    j.clock.hour = 12;
    Object.assign(j, {requested: true, extension: 1});
    run(j, 1);
    assert.ok(j.charge > 0);
    assert.equal(j.distance, end);
    start();
    run(j, 1);
    assert.notEqual(j.distance, end);
  });
}
import { Structure, homeship } from "../src/ship.ts";

import {newSnow, surfaces, sectionCover, panelCover} from "../src/snow.ts";
import {eaveStep, sweepPanels} from "../src/eaveSnow.ts";
import { Vehicle } from "../src/vehicle.ts";
import { stepJourney } from "./support/journey.mjs";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("charging tracks the covered area of each section and recovers after cycling",()=>{
  const j=new Journey(structure, new Clock()),snow=newSnow(),sun={hours:12,irradiance:1000};
  const panels=snow.filter((_,i)=>surfaces[i].kind==="panel");
  const refresh=()=>j.setSun(sun,sectionCover(snow,[]));
  const panel=panels[1];
  panel.depth=.02;
  panel.mass=2;
  assert.equal(panelCover(panel),.5);
  eaveStep(panel,false,1,18,100,0,0);
  panel.grid.depth.fill(0,0,panel.grid.depth.length/2);
  panel.grid.mass.fill(0,0,panel.grid.mass.length/2);
  panel.depth=.1;
  panel.mass=10;
  refresh();
  assert.equal(j.solar,1.5);
  const before=j.charge;
  stepJourney(j, 1);
  assert.ok(Math.abs(j.charge - (before + 1.5 - 2.04 / 50)) < 1e-9);
  for(const d of panels) eaveStep(d,false,1,20,100,0,0);
  refresh();
  assert.equal(j.solar,0);
  j.command("solar");
  stepJourney(j, 3);
  sweepPanels(snow,1,j.extension);
  refresh();
  assert.equal(j.solar,0);
  j.command("solar");
  stepJourney(j, 3);
  assert.ok(Math.abs(j.solar-1.2)<1e-9);
  for(const d of panels) eaveStep(d,false,1,0,100,100,0);
  refresh();
  assert.equal(j.solar,1.6);
});

test("infinite power restores an empty pack, respects isolation and can be switched off",()=>{
  const j=stow(readyTruck());
  assert.equal(j.infinitePower,false);
  j.charge=0;
  j.clock.hour=0;
  j.infinitePower=true;
  j.command("nav");
  run(j,8);
  assert.ok(j.distance>0);
  assert.equal(j.charge,100);
  j.circuits.main=false;
  run(j,2);
  assert.equal(j.speed,0);
  assert.equal(j.charge,100);
  j.circuits.main=true;
  j.infinitePower=false;
  j.command("nav");
  run(j,3);
  assert.ok(j.charge<100);
});
