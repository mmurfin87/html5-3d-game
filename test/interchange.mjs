import test from "node:test";
import assert from "node:assert/strict";
import {semiSize,camperSize,roomy,cellMetres,horizontalScale,verticalMetres,mapMetres} from "../src/worldScale.ts";
import {Box3,Group} from "three";
import {Journey} from "../src/power.ts";
import {Obstacles} from "../src/obstacles.ts";
import {interchange,level,slab} from "../src/interchange.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

globalThis.location={search:"?route=orlando&start=interchange"};
const {semiTruck}=await import("../src/semi.ts");
const {extent}=await import("../src/extent.ts");
const {semiLayout,isSemi,camperVan}=await import("../src/ship.ts");
const {validateLayout}=await import("../src/layout.ts");
const {roads,grades,rampDrive,laneCenter,selectDestination,floridaEntry,driveStep,roadLabel}=await import("../src/route.ts");
const obstacles=new Obstacles();
const world=new Group();
interchange(world,roads,grades,()=>0,obstacles);

test("OSM bridge levels use metres and approaches meet at shared nodes",()=>{
  assert.ok(Math.abs((level-slab)*mapMetres-4.8768)<1e-6);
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
  let size=extent(homeship(),true);
  const entry=floridaEntry("interchange");
  const j=Object.assign(new Journey(structure, new Clock()),entry,{autopilot:true});
  function step(distance){
    const before=j.distance;
    j.distance+=distance;
    return driveStep(j,before,true,{obstacles,extent:size});
  }
  for(let i=0;i<110 && !j.blocked;i++) step(1);
  assert.ok(j.blocked && j.distance>entry.distance+60);
  assert.equal(roadLabel(j,true),"Low bridge · 4.9 m");
  assert.equal(j.autopilot,false);
  assert.equal(step(-.25),-.25);
  size=extent(camperVan(),true);
  assert.equal(camperSize.body*roomy.cell,2.12);
  assert.deepEqual([cellMetres,horizontalScale,verticalMetres*1.9],[1,1.8,2.5]);
  assert.ok(Math.abs(size.height*mapMetres-2.25)<1e-6);
  assert.ok(Math.abs((level-slab)*mapMetres/roomy.tall/camperSize.height-4.8768/2.25)<1e-6);
  assert.ok(Math.abs((level-slab-size.height)*mapMetres-2.6268)<1e-6);
  Object.assign(j,entry,{autopilot:true,lateral:laneCenter(entry.street,entry.distance)});
  for(let i=0;i<135;i++){
    assert.equal(step(1),1);
    assert.ok(j.lateral>size.radius);
    assert.ok(j.lateral+size.radius<3.65/mapMetres);
  }
  assert.equal(j.street,entry.street);
  Object.assign(j,entry);
  assert.ok(selectDestination(j,true,{road:entry.street,at:entry.distance+130}));
  for(let i=0;i<135 && !j.arrived;i++){
    assert.ok(step(1)>0);
    assert.ok(j.lateral>size.radius);
    assert.ok(j.lateral+size.radius<3.65/mapMetres);
  }
  assert.ok(j.arrived);
});

test("upper flyover stays on its own deck over lower roads",()=>{
  const road=roads.find(r=>r.way.id==="695868629");
  const g=grades.get(road.index);
  const j=Object.assign(new Journey(structure, new Clock()),{street:road.index,autopilot:true});
  const size=extent(homeship(),true);
  for(let i=1;i<road.curve.getLength();i++){
    assert.equal(g.lift(i),2*level);
    j.distance=i;
    assert.equal(driveStep(j,i-1,true,{obstacles,extent:size}),1);
  }
});

test("the 13 ft 6 in semi clears the 16 ft opening with its entire 53 ft trailer",()=>{
  assert.ok(isSemi(semiLayout()));
  validateLayout(semiLayout());
  const rig=semiTruck();
  const bounds=new Box3().setFromObject(rig.root);
  assert.ok(Math.abs(bounds.max.y-bounds.min.y-semiSize.height)<.001);
  const obstacles=new Obstacles();
  interchange(new Group(),roads,grades,()=>0,obstacles);
  const size=extent(semiLayout(),true);
  assert.ok(Math.abs(size.height*mapMetres-4.1148)<1e-6);
  assert.ok(Math.abs((level-slab-size.height)*mapMetres-.762)<1e-6);
  const entry=floridaEntry("interchange");
  const j=Object.assign(new Journey(structure, new Clock()),entry,{autopilot:true,lateral:laneCenter(entry.street,entry.distance)});
  for(let i=0;i<290;i++){
    const start=j.distance;
    j.distance+=.5;
    assert.equal(driveStep(j,start,true,{obstacles,extent:size}),.5);
  }
  // A lower beam across only the rear of the trailer must still register.
  obstacles.span(0,9,0,3,4/mapMetres,5/mapMetres);
  assert.ok(obstacles.clearance(size,0,0,0,0)<size.height);
});

for(const name of ["offramp","onramp"]) test("articulated semi completes the I-4 "+name,()=>{
  const size=extent(semiLayout(),true);
  const {goal,...entry}=rampDrive(name);
  const j=Object.assign(new Journey(structure, new Clock()),entry,{autopilot:true,lateral:laneCenter(entry.street,entry.distance)});
  assert.ok(selectDestination(j,true,goal));
  let peak=0;
  for(let i=0;i<30000 && !j.arrived;i++){
    const start=j.distance;
    j.distance+=.1;
    assert.ok(driveStep(j,start,true,{obstacles,extent:size}));
    peak=Math.max(peak,Math.abs(j.trailerAngle));
  }
  assert.ok(j.arrived);
  assert.ok(peak>.2 && peak<.5);
  assert.ok(Math.abs(j.trailerAngle)<peak/2);
});
