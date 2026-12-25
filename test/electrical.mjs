import { test } from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
import { instruments } from "../src/devices.ts";
import { supply, wings } from "../src/electrical.ts";
import { levelName } from "../src/layout.ts";
import { Structure, homeship } from "../src/ship.ts";
import { stepJourney } from "./support/journey.mjs";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("Engineering is below the Cockpit", () => {
  assert.equal(levelName(-1), "Engineering");
  assert.equal(levelName(0), "Level 1 · Cockpit");
});

test("PV isolation affects output independently of deployment", () => {
  const j = new Journey(structure, new Clock());
  const full = j.solar;
  assert.ok(full > 0);
  j.circuits[wings[0].sections[0]] = false;
  assert.equal(j.solar, full * 7 / 8);
  j.circuits.solar = false;
  assert.equal(j.solar, 0);
  j.command("solar");
  stepJourney(j, 3);
  assert.equal(j.extension, 0);
});

test("traction isolation prevents cab commands from driving", () => {
  const j = new Journey(structure, new Clock());
  j.toggleSteps();
  stepJourney(j, 1);
  j.circuits.traction = false;
  j.manual(1);
  j.command("nav");
  stepJourney(j, 1);
  assert.equal(j.speed, 0);
  assert.equal(j.autopilot, false);
  assert.ok(j.solar > 0);
});

test("radar isolation leaves local sensors powered and preserves faults", () => {
  const { circuits } = new Journey(structure, new Clock());
  const healthy = instruments(), online = instruments();
  circuits.radar = false;
  supply(circuits, healthy, online);
  assert.equal(online.scanner, false);
  assert.equal(online.pressure, true);
  healthy.scanner = false;
  circuits.radar = true;
  circuits.radio = false;
  supply(circuits, healthy, online);
  assert.equal(online.scanner, false);
  assert.equal(online.radio, false);
});

test("a game hour debits metered energy and isolated loads stay requested", () => {
  const j = new Journey(structure, new Clock());
  j.clock.hour = 21;
  const start = j.storedKWh;
  assert.equal(j.bus.runtime, start / 2.04);
  stepJourney(j, 10);
  assert.equal(j.storedKWh, start - 2.04);
  j.circuits.radar = false;
  assert.equal(j.bus.requested.radar, 1.5);
  assert.equal(j.bus.delivered.radar, 0);
  assert.equal(j.bus.load, .54);
  j.healthy.radio = false;
  assert.equal(Math.round(j.bus.load*1000), 290);
});

test("disconnecting a fully covered section leaves generation unchanged", () => {
  const j = new Journey(structure, new Clock());
  j.setSun({hours:12, irradiance:1000}, [1,0,0,0,0,0,0,0]);
  assert.equal(j.generationKW, 70);
  j.circuits[wings[0].sections[0]] = false;
  assert.equal(j.generationKW, 70);
  j.circuits[wings[1].sections[0]] = false;
  assert.ok(Math.abs(j.generationKW - 60) < 1e-9);
});

test("reserve prevents repeated restarts and empty trucks can unfold manually", () => {
  const j = new Journey(structure, new Clock());
  // In the dark not even the top sections can help the wing motors.
  j.clock.hour = 0;
  j.charge = j.extension = 0;
  j.setSun({hours:12, irradiance:1000});
  stepJourney(j, 3);
  assert.equal(j.extension, .2);
  assert.equal(j.bus.auxiliary, false);
  stepJourney(j, 12);
  j.clock.hour = 10;
  stepJourney(j, .1);
  assert.ok(j.storedKWh > .5 && j.storedKWh < 2);
  assert.equal(j.bus.auxiliary, false);
  stepJourney(j, .2);
  assert.equal(j.bus.auxiliary, true);
  j.charge = 100;
  assert.equal(j.bus.battery, 0);
  j.command("solar");
  assert.equal(j.bus.delivered.actuator, 2);
});

test("the crank winds buried wings in past a tripped motor breaker", () => {
  for (const charge of [52, 0]) {
    const j = new Journey(structure, new Clock());
    j.clock.hour = 0;
    j.setWingLoad(25, 0);
    j.command("solar");
    stepJourney(j, 1.5);
    assert.equal(j.trips.actuator, "motor");
    // It makes no difference whether the battery then runs flat.
    j.charge = charge;
    stepJourney(j, 1.5);
    assert.equal(j.cranked, true);
    // A fifth of the motor's pace, and nothing drawn from the bus.
    assert.ok(Math.abs(j.extension - .8) < 1e-9);
    assert.equal(j.bus.delivered.actuator, 0);
    assert.equal(j.state, charge ? "Raise steps to drive" : "Battery empty");
    j.resetBreaker("actuator");
    assert.equal(j.trips.actuator, "motor");
    // Isolating the motors still holds the wings.
    j.toggleBreaker("actuator");
    stepJourney(j, 3);
    assert.ok(Math.abs(j.extension - .8) < 1e-9);
    j.toggleBreaker("actuator");
    stepJourney(j, 12);
    assert.equal(j.extension, 0);
    assert.equal(j.cranked, false);
    assert.equal(j.panelsWaiting, false);
    j.resetBreaker("actuator");
    assert.equal(j.trips.actuator, "");
  }
});

test("the crank never pushes loaded wings out", () => {
  const j = new Journey(structure, new Clock());
  j.clock.hour = 0;
  j.extension = 0;
  j.setWingLoad(25, 0);
  stepJourney(j, 3);
  assert.equal(j.trips.actuator, "motor");
  assert.equal(j.cranked, false);
  assert.equal(j.extension, 0);
  // Part way out, it only works once the wings are told to come back.
  j.extension = .5;
  stepJourney(j, 3);
  assert.equal(j.extension, .5);
  j.command("solar");
  stepJourney(j, 3);
  assert.ok(Math.abs(j.extension - .3) < 1e-9);
});

test("the top sections of stowed wings unfold an empty truck in daylight", () => {
  const j = new Journey(structure, new Clock());
  j.clock.hour = 10;
  j.charge = j.extension = 0;
  j.setSun({hours:12, irradiance:1000});
  assert.equal(j.generationKW, 20);
  assert.equal(j.bus.powered, true);
  stepJourney(j, 3);
  assert.equal(j.extension, 1);
  assert.ok(j.charge > 0);
  // Buried, they leave the crank as the only way out.
  j.charge = j.extension = 0;
  j.setSun({hours:12, irradiance:1000}, [1,0,0,0,1,0,0,0]);
  assert.equal(j.generationKW, 0);
  assert.equal(j.bus.powered, false);
});

test("cab light and Habitat loads use independent breakers and respect a main trip",()=>{
  const j=new Journey(structure, new Clock());
  j.lights.cab="White";
  assert.equal(j.bus.delivered.dome,.024);
  j.lights.cab="Red";
  assert.equal(j.bus.delivered.dome,.006);
  Object.assign(j.lights,{ceiling:true,kitchen:true,bunks:["0,7","1,7"]});
  assert.ok(Math.abs(j.bus.load-2.216)<1e-8);
  j.toggleBreaker("lamps");
  assert.equal(j.bus.delivered.lamps,0);
  assert.equal(j.bus.delivered.dome,.006);
  j.toggleBreaker("lamps");
  j.trips.main="overload";
  assert.equal(j.bus.load,0);
  j.resetBreaker("main");
  assert.equal(j.bus.delivered.lamps,.17);
  j.lights.cab="Off";
  assert.equal(j.bus.delivered.dome,0);
  j.charge=0;
  assert.equal(j.bus.delivered.lamps,0);
});

test("cab switches remove demand without overriding faults or breakers", () => {
  const j = new Journey(structure, new Clock()), online = instruments();
  j.switches.scanner = j.switches.radio = j.switches.humidity = false;
  assert.equal(j.bus.requested.radar, 0);
  assert.equal(j.bus.requested.radio, 0);
  assert.equal(j.bus.requested.cameras, .04);
  j.switches.cameraLeft=false;
  assert.equal(j.bus.requested.cameras, .02);
  j.switches.cameraRight=false;
  assert.equal(j.bus.requested.cameras, 0);
  assert.equal(Math.round(j.bus.delivered.weather * 1000), 240);
  supply(j.effective, j.enabled, online);
  assert.equal(online.probe, true);
  assert.equal(online.humidity, false);
  assert.equal(j.breakerState("weather", true), "Connected");
  j.circuits.radio = false;
  j.healthy.scanner = false;
  j.switches.scanner = j.switches.radio = true;
  supply(j.effective, j.enabled, online);
  assert.equal(online.radio, false);
  assert.equal(online.scanner, false);
});
