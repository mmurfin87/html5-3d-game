import test from "node:test";
import assert from "node:assert/strict";
import {camperSize,cellMetres,horizontalScale,verticalScale,mapMetres} from "../src/worldScale.ts";
import {Group} from "three";
import {Journey} from "../src/power.ts";
import {Obstacles} from "../src/obstacles.ts";
import {interchange,level,slab} from "../src/interchange.ts";

globalThis.location={search:"?route=orlando&start=interchange"};
const {roads,grades,laneCenter,selectDestination,floridaEntry,driveStep,roadLabel}=await import("../src/route.ts");
const obstacles=new Obstacles();
const world=new Group();
interchange(world,roads,grades,()=>0,obstacles);

test("OSM bridge levels use metres and approaches meet at shared nodes",()=>{
  assert.equal((level-slab)*1.8,5);
  const nodes=new Map();
  for(const [index,g] of grades){
    const r=roads[index],lengths=r.curve.getLengths();
    for(const s of g.sections){
      if(s.layer) assert.equal(g.lift((s.a+s.b)/2),s.layer*level);
      for(let d=s.a;d+1<s.b;d++) assert.ok(Math.abs(g.lift(d+1)-g.lift(d))<=.06001);
    }
    r.way.points.forEach(([id],i)=>{
      const y=g.lift(lengths[Math.round(i*(lengths.length-1)/(r.way.points.length-1))]);
      if(nodes.has(id)) assert.ok(Math.abs(nodes.get(id)-y)<.001);
      nodes.set(id,y);
    });
  }
  assert.ok(world.children.length>10);
});

test("eastbound I-4 stops at the low deck, can reverse, and the camper passes in one lane",()=>{
  obstacles.configure(false,11.6,true);
  const entry=floridaEntry("interchange");
  const j=Object.assign(new Journey(),entry,{autopilot:true});
  function step(distance){
    const before=j.distance;
    j.distance+=distance;
    return driveStep(j,before,true,obstacles);
  }
  for(let i=0;i<110 && !j.blocked;i++) step(1);
  assert.ok(j.blocked && j.distance>entry.distance+60);
  assert.equal(roadLabel(j,true),"Low bridge · 5.0 m");
  assert.equal(j.autopilot,false);
  assert.equal(step(-.25),-.25);
  obstacles.configure(true,11.6,true);
  assert.equal(camperSize.body*cellMetres,2.12);
  assert.equal(horizontalScale,3.6);
  assert.ok(Math.abs(obstacles.vehicleHeight*mapMetres-2.25)<1e-6);
  assert.ok(Math.abs((level-slab)*verticalScale/camperSize.height-5/2.25)<1e-6);
  assert.ok(Math.abs((level-slab-obstacles.vehicleHeight)*mapMetres-2.75)<1e-6);
  Object.assign(j,entry,{autopilot:true,lateral:laneCenter(entry.street,entry.distance)});
  for(let i=0;i<135;i++){
    assert.equal(step(1),1);
    assert.ok(j.lateral>obstacles.vehicleRadius);
    assert.ok(j.lateral+obstacles.vehicleRadius<3.65/mapMetres);
  }
  assert.equal(j.street,entry.street);
  Object.assign(j,entry);
  assert.ok(selectDestination(j,true,{road:entry.street,at:entry.distance+130}));
  for(let i=0;i<135 && !j.arrived;i++){
    assert.ok(step(1)>0);
    assert.ok(j.lateral>obstacles.vehicleRadius);
    assert.ok(j.lateral+obstacles.vehicleRadius<3.65/mapMetres);
  }
  assert.ok(j.arrived);
});

test("upper flyover stays on its own deck over lower roads",()=>{
  const road=roads.find(r=>r.way.id==="695868629");
  const g=grades.get(road.index);
  const j=Object.assign(new Journey(),{street:road.index,autopilot:true});
  obstacles.configure(false,11.6,true);
  for(let i=1;i<road.curve.getLength();i++){
    assert.equal(g.lift(i),2*level);
    j.distance=i;
    assert.equal(driveStep(j,i-1,true,obstacles),1);
  }
});
