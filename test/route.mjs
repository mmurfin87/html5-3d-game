import {us95,airportRoad} from "../src/beatty.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {mainRoad,branch,frame,length,repeat,viewAt} from "../src/route.ts";

test("US 95 passes Airport Road and follows the mapped bends",()=>{
  assert.ok(length*1.8>12200 && length*1.8<12400);
  assert.equal(us95.tags.lanes,"2");
  const junction=us95.points.findIndex(p=>p[0]===airportRoad.points[0][0]);
  assert.ok(junction>0);
  assert.ok(mainRoad.points[junction].equals(branch.points[0]));
  assert.ok(mainRoad.getTangentAt(0).angleTo(mainRoad.getTangentAt(.2))>.25);
  for(const t of [.02,.3,.85]) {
    const view=viewAt(length*t);
    assert.ok(mainRoad.getPointAt(t).applyMatrix4(view).length()<1e-7);
    assert.ok(mainRoad.getTangentAt(t).transformDirection(view).z<-.99999);
  }
});
test("adjacent highway copies meet in position and heading in both directions",()=>{
  const start=frame(mainRoad,0), end=frame(mainRoad,1);
  const joined=repeat.clone().multiply(start);
  end.elements.forEach((x,i)=>assert.ok(Math.abs(x-joined.elements[i])<1e-7));
  assert.deepEqual(viewAt(-10),viewAt(length-10));
});

import {roads,closestRoad,driveStep,roadLabel} from "../src/route.ts";
import {Journey} from "../src/power.ts";
import {marker,snap,town} from "../src/mapTable.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("Beatty road network covers the town and every road can be snapped to",()=>{
  assert.ok(roads.length>=120);
  for(const road of roads) {
    assert.ok(road.curve.getLength()<=length);
    const p=road.samples.slice(1,-1).find(p=>closestRoad(p).index===road.index);
    assert.ok(p,road.name);
    const placement=snap(139-p.z*.039,155+p.x*.039,0,true);
    assert.equal(placement.street || Number(placement.airportRoad),road.index);
  }
});

test("town map and driving agree on Center Street",()=>{
  const street=roads.find(r=>r.name==="Center Street");
  const j=new Journey(structure, new Clock());
  j.street=street.index;
  j.distance=street.curve.getLength()/2;
  const p=marker(j.distance,true,false,j,town);
  const target=snap(p.x,p.y,0,true,town);
  assert.equal(target.street,j.street);
  assert.ok(Math.abs(target.distance-j.distance)<.02);
  const start=j.distance;
  j.autopilot=true;
  j.distance+=4;
  driveStep(j,start,true);
  assert.equal(roadLabel(j,true),street.name);
  assert.equal(j.distance,start+4);
  const point=street.curve.getPointAt(j.distance/street.curve.getLength());
  assert.ok(point.applyMatrix4(viewAt(j.distance,false,j)).length()<1e-6);
});
