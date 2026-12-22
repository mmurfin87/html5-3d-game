import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
import { discharge } from "../src/severe.ts";
import { instruments } from "../src/devices.ts";
import { supply, wings } from "../src/electrical.ts";
import { newSnow, surfaces, wingLoad } from "../src/snow.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

function hit(x, y, extension = 1) {
  const samples = [0, .9, 0];
  return discharge({ x, y, radius: 100, charge: 1 }, 20, 0, extension, () => samples.shift()).target;
}

test("mast strikes disconnect only the attached branch and never repair device faults", () => {
  for (const [x,y,branch,device] of [[2,6,"radar","scanner"],[-2,6,"weather","receiver"],[2,-8,"radio","radio"],[0,0,"cameras","cameraLeft"]]) {
    const j = new Journey(structure), online = instruments();
    j.lightning(hit(x,y));
    assert.equal(j.trips[branch], "surge");
    assert.equal(j.bus.delivered[branch], 0);
    assert.ok(j.bus.load > 0);
    supply(j.effective, j.healthy, online, j.bus.auxiliary);
    assert.equal(online[device], false);
    j.healthy[device] = false;
    j.resetBreaker(branch);
    supply(j.effective, j.healthy, online, j.bus.auxiliary);
    assert.equal(online[device], false);
  }
});

test("a panel strike removes one section and a reset respects isolation", () => {
  const j = new Journey(structure);
  const full = j.generationKW, id = wings[0].sections[1];
  for (const target of ["Ground", "Cloud", hit(-15,0,0)]) j.lightning(target);
  assert.equal(j.faultAlert, "");
  j.lightning(hit(-15,0));
  assert.equal(j.trips[id], "surge");
  assert.ok(Math.abs(j.generationKW / full - 7/8) < 1e-9);
  j.circuits[id] = false;
  j.resetBreaker(id);
  assert.equal(j.effective[id], false);
  j.circuits[id] = true;
  assert.equal(j.generationKW, full);
});

test("the heavier wing trips the shared motor only under motion demand", () => {
  const j = new Journey(structure), snow = newSnow();
  surfaces.forEach((s,i) => { if (s.kind === "panel" && s.side === 1) snow[i].mass = 20; });
  j.setWingLoad(wingLoad(snow), 0);
  j.step(.1);
  assert.equal(j.faultAlert, "");
  j.command("solar");
  j.step(.1);
  assert.equal(j.trips.actuator, "motor");
  assert.equal(j.extension, 1);
  assert.equal(j.bus.delivered.actuator, 0);
  assert.ok(j.generationKW > 0);
  j.resetBreaker("actuator");
  assert.equal(j.trips.actuator, "motor");
  j.setWingLoad(0, 0);
  j.step(.1);
  assert.equal(j.extension, 1);
  j.resetBreaker("actuator");
  j.step(.1);
  const partial = j.extension;
  assert.ok(partial < 1);
  j.setWingLoad(0, 120);
  j.step(.1);
  assert.equal(j.extension, partial);
  assert.equal(j.trips.actuator, "motor");
});

function accelerate(snow, isolate = false) {
  const j = new Journey(structure);
  j.toggleSteps();
  j.step(1);
  j.command("nav");
  j.circuits.radar = !isolate;
  for (let i=0; i<200; i++) {
    if (i === 195) {
      j.setWingLoad(snow, 0);
      j.command("solar");
    }
    j.step(1/60);
  }
  return j;
}

test("real acceleration and loaded actuators exceed the main rating together", () => {
  assert.equal(accelerate(0).faultAlert, "");
  assert.equal(accelerate(10, true).faultAlert, "");
  const j = accelerate(10);
  assert.equal(j.trips.main, "overload");
  assert.ok(j.peakFaultKW > 55);
  assert.equal(j.bus.load, 0);
  assert.equal(j.bus.solar, 0);
  assert.equal(j.speed, 0);
  assert.equal(j.autopilot, false);
  const extension = j.extension;
  j.command("nav");
  j.step(1);
  assert.equal(j.extension, extension);
  j.resetBreaker("main");
  j.step(.1);
  assert.equal(j.speed, 0);
  assert.ok(j.bus.load > 0);
  const branch = accelerate(25);
  assert.equal(branch.trips.actuator, "motor");
  assert.equal(branch.trips.main, "");
});

test("priority shedding has hysteresis and leaves the switches alone", () => {
  const j = new Journey(structure);
  j.hour = 22;
  j.firstShed = "radio";
  j.charge = .9;
  j.step(.01);
  assert.equal(j.bus.delivered.radio, 0);
  assert.ok(j.circuits.radio && j.bus.delivered.radar);
  j.charge = 1.2;
  j.step(.01);
  assert.equal(j.bus.delivered.radio, 0);
  j.charge = 1.5;
  j.step(.01);
  assert.ok(j.bus.delivered.radio);
});

test("a live handle distinguishes an upstream outage from a local trip", () => {
  const j = new Journey(structure);
  j.lightning("Radio mast");
  j.toggleBreaker("main");
  assert.equal(j.breakerState("main", j.bus.auxiliary), "Isolated");
  assert.equal(j.breakerState("radio", j.bus.auxiliary), "Tripped");
  assert.equal(j.breakerState("radar", j.bus.auxiliary), "Bus open");
  j.toggleBreaker("main");
  assert.equal(j.breakerState("radar", j.bus.auxiliary), "Connected");
  assert.equal(j.bus.delivered.radio, 0);
  j.resetBreaker("radio");
  assert.ok(j.bus.delivered.radio > 0);
});
