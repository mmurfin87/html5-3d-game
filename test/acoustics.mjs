import { test } from "node:test";
import assert from "node:assert/strict";
import { airLevels, locate, movingSkitter, nearbyVoice } from "../src/acoustics.ts";

const ear = { x: 3, y: 1, z: 2, rightX: 1, rightZ: 0 };
test("stereo follows the view and distance includes vertical separation", () => {
  const source = { ...ear, x: 7 };
  assert.deepEqual(locate(ear, ear), {pan: 0, gain: 1});
  assert.deepEqual(locate(ear, source), {pan: 1, gain: 0.5});
  assert.equal(locate({...ear, rightX: -1}, source).pan, -1);
  assert.equal(locate({...ear, rightX: 0, rightZ: 1}, source).pan, 0);
  assert.ok(locate(ear, {...source, y: -3}).gain < 0.5);
});
test("zombie voices exclude casualties and distant agents", () => {
  const live = {...ear, delay: 0};
  const ignored = [{...live, delay: 1}, {...live, z: 49}];
  assert.equal(nearbyVoice(ear, ignored).count, 0);
  assert.deepEqual(nearbyVoice(ear, [...ignored, live]), {selected: live, count: 1});
});

import { wildlife } from "../src/wildlife.ts";

test("birds follow seasonal sunrise with a smaller evening chorus", () => {
  const at = (hour, hours) => wildlife(hour, hours, 20, 0, 0);
  assert.equal(at(5, 10).birds, 0);
  assert.ok(at(5, 14).birds > 0);
  assert.ok(at(5, 14).chorus > at(19, 14).chorus);
  assert.equal(at(12, 14).owls, 0);
  assert.equal(at(12, 14).crickets, 0);
});

test("cold nights retain owls, storms silence wildlife", () => {
  const winter = wildlife(0, 12, -5, 0, 0);
  assert.equal(winter.crickets, 0);
  assert.ok(winter.owls > 0);
  assert.ok(wildlife(0, 12, 20, 0, 0).crickets > 0);
  assert.equal(wildlife(0, 12, 20, 1, 0).owls, 0);
  assert.equal(wildlife(12, 12, 20, 0, 1).birds, 0);
});

test("calm air is silent outside and leaves only reduced ventilation indoors", () => {
  assert.deepEqual(airLevels(0, 1, 1, true, false), {wind: 0, rustle: 0, fan: 0});
  assert.deepEqual(airLevels(0, 1, 0, false, false), {wind: 0, rustle: 0, fan: 0.015});
  assert.equal(airLevels(0, 1, 0, false, true).fan, 0.045);
});

test("rustling has quiet intervals and peak storm wind retains its gain", () => {
  const outside = (time) => airLevels(1, time, 1, true, false);
  assert.ok(outside(1).rustle > 0);
  assert.equal(outside(6).rustle, 0);
  assert.equal(outside(6).wind, 0.47 * 1.09);
});

import { strikePan } from "../src/thunder.ts";

test("thunder follows the camera and moving truck in road coordinates", () => {
  const bolt = {x: 180, y: 500, altitude: 0};
  const view = {...ear, x: 0, z: 0};
  assert.ok(strikePan(view, bolt, 500) > .99);
  assert.ok(strikePan({...view, rightX: -1}, bolt, 500) < -.99);
  const rotated = {...view, rightX: 0, rightZ: 1};
  assert.ok(strikePan(rotated, bolt, 300) < 0);
  assert.equal(strikePan(rotated, bolt, 500), 0);
  assert.ok(strikePan(rotated, bolt, 700) > 0);
});

import { propagation } from "../src/thunder.ts";
test("air softens distant cracks, extends rolls and limits shake to close strikes", () => {
  const near = propagation(25), far = propagation(1400);
  assert.ok(near.cutoff > 6000 && far.cutoff < 700);
  assert.ok(far.extraRoll > near.extraRoll + 3);
  assert.ok(near.shake > 0 && propagation(175).shake === 0);
});

test("only the nearest moving Skitter on the listener's deck taps",()=>{
  const a = {...ear, skitter:true, aboard:true, deck:1, surface:Math.PI, dx:.01, dz:0, delay:0};
  const far = {...a,x:ear.x+6};
  assert.equal(movingSkitter(ear,[far,a],1),a);
  for (const change of [{dx:0},{deck:2},{grabbed:true},{delay:1},{hop:.2},{leap:{}},{flight:{}},{stun:1},{x:24}])
    assert.equal(movingSkitter(ear,[{...a,...change},far],1),far);
  assert.equal(nearbyVoice(ear,[a]).selected,undefined);
});

test("vertical claw contacts and ground runs tap independently of zombie voices",()=>{
  const a={...ear,skitter:true,deck:0,surface:Math.PI/2,climbing:true,aboard:true,dx:0,dy:.03,dz:0,delay:0};
  assert.equal(movingSkitter(ear,[a],1),a);
  const road={...a,aboard:false,climbing:false,dy:0,dz:.04,surface:0};
  assert.equal(movingSkitter(ear,[road],-2),road);
  assert.equal(nearbyVoice(ear,[road]).selected,undefined);
  road.dz=0;
  assert.equal(movingSkitter(ear,[road],-2),undefined);
});
