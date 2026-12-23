import {extent} from "../src/extent.ts";
import {streets} from "../src/beatty.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {Journey} from "../src/power.ts";
import {activeRoute,clearRoute,driveStep,junction,planRoute,roads,routeSpeed,selectDestination,viewAt} from "../src/route.ts";
import {Vector3} from "three";
import {Obstacles} from "../src/obstacles.ts";
import { Structure, homeship } from "../src/ship.ts";
import { stepJourney } from "./support/journey.mjs";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

function ready(distance=0) {
  const j=new Journey(structure, new Clock());
  Object.assign(j,{stepsRequestedUp:true,stairLift:1,requested:false,extension:0,distance});
  return j;
}

function tick(j,dt=.1,beatty=true,obstacles) {
  const previous=j.distance;
  stepJourney(j, dt,routeSpeed(j,beatty));
  driveStep(j,previous,beatty,obstacles && {obstacles,extent:extent(structure.plan,false)});
}

test("plans between interior positions, respects one-way roads and rejects disconnected tracks",()=>{
  const direct=planRoute({road:0,at:400},{road:0,at:200});
  assert.equal(direct.legs.length,1);
  assert.ok(Math.abs(direct.total-200)<.05);
  const aisle=streets.findIndex(w=>w.id==="264407421")+2;
  const isolated=streets.findIndex(w=>w.id==="609424484")+2;
  assert.ok(aisle>=2 && isolated>=2);
  const oneWay=planRoute({road:aisle,at:20},{road:aisle,at:4});
  assert.ok(oneWay.legs.length>1);
  assert.ok(oneWay.legs.filter(l=>l.road===aisle).every(l=>l.end>l.from));
  assert.equal(planRoute({road:0,at:10},{road:isolated,at:10}),undefined);
});

test("autopilot turns onto Airport Road, slows and parks at the selected point",()=>{
  const j=ready(junction-45);
  const state=selectDestination(j,true,{road:1,at:46});
  assert.equal(state.plan.turns[0].symbol,"←");
  j.command("nav");
  let before=new Vector3().setFromMatrixPosition(viewAt(j.distance).invert());
  let slowed=false;
  for(let n=0;n<900 && j.autopilot;n++){
    tick(j);
    const current=new Vector3().setFromMatrixPosition(viewAt(j.distance,j.airportRoad,j).invert());
    assert.ok(current.distanceTo(before)<.6);
    before=current;
    if(state.progress>45 && j.speed<3) slowed=true;
  }
  assert.ok(slowed && j.arrived && j.airportRoad);
  assert.equal(j.speed,0);
  assert.equal(j.autopilot,false);
  assert.equal(j.distance,46);
  assert.ok(Math.abs(j.odometer-state.plan.total)<1e-6);
});

test("multiple street changes including route recovery from saved position",()=>{
  let j=ready(2950);
  j.infinitePower=true;
  const goal={road:roads.find(r=>r.name==="Center Street").index,at:100};
  const state=selectDestination(j,true,goal);
  assert.ok(state.plan.turns.length>=3);
  j.command("nav");
  for(let i=0;i<6000 && j.autopilot;i++){
    tick(j);
    if(i===540){
      j=Object.assign(new Journey(structure, new Clock()),JSON.parse(JSON.stringify(j)));
      j.infinitePower=true;
      assert.deepEqual(activeRoute(j,true).goal,goal);
    }
  }
  assert.equal(j.street,goal.road);
  assert.equal(j.distance,goal.at);
  assert.ok(j.arrived);
});

test("obstacles stop a planned drive and steering takes over without restarting it",()=>{
  const j=ready(50);
  selectDestination(j,false,{road:0,at:100});
  j.command("nav");
  const obstacles=new Obstacles();
  obstacles.add(0,-63,1);
  for(let i=0;i<50 && j.autopilot;i++) tick(j,.1,false,obstacles);
  assert.ok(j.blocked && !j.autopilot && !j.arrived);
  j.manual(-1,1);
  assert.equal(activeRoute(j,false),undefined);
  clearRoute(j);
  j.command("stop");
  selectDestination(j,false,{road:0,at:20});
  j.command("nav");
  for(let i=0;i<500 && j.autopilot;i++) tick(j,.1,false);
  assert.ok(j.arrived && j.reversed);
  assert.equal(j.distance,20);
});
