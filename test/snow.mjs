import {test} from "node:test";
import assert from "node:assert/strict";
import {newSnow, surfaces, snowStep} from "../src/snow.ts";
import {Weather} from "../src/weather.ts";
import {Snowpack} from "../src/snowpack.ts";
import {snowfall} from "./support/snow.mjs";

const calm = {
  type:"Snow",mm:12,ground:-10,irradiance:0,gust:1,
  surface:{temperature:-10,east:0,forward:0}
};
const at = name=>surfaces.findIndex(s=>s.name===name);

test("glass, exposed decks, ground and eight individual sections retain deposits",()=>{
  const snow=newSnow();
  for(let i=0;i<100;i++) snowStep(snow,calm,1);
  assert.equal(surfaces.filter(s=>s.kind==="glass").length,20);
  assert.equal(surfaces.filter(s=>s.kind==="panel").length,8);
  assert.ok(snow.every((s,i)=>i===drifts.index ? s.mass===0 : s.mass>0 && s.depth>0));
  assert.ok(snow[at("Port glass 3")].mass<snow[at("Ground")].mass);
  const prior=structuredClone(snow);
  snowStep(snow,{...calm,mm:0},1);
  snow.forEach((s,i)=>{
    // Loose snow can continue crossing open thresholds during a lull.
    if(["Patio","Rear gangway","Port catwalk","Starboard catwalk","Doorway drifts"].includes(surfaces[i].name))
      assert.ok(s.mass<=prior[i].mass);
    else assert.ok(Math.abs(s.mass-prior[i].mass)<1e-10);
    if(s.mass) assert.ok(s.depth<prior[i].depth);
  });
});

test("nested sections shelter lower faces and shelter varies with extension",()=>{
  const snow=newSnow();
  snowStep(snow,calm,0);
  const top=snow[at("Port solar 1")],lower=snow[at("Port solar 4")];
  assert.ok(top.mass>0);
  assert.equal(lower.mass,0);
  snowStep(snow,calm,.4);
  assert.ok(lower.mass>0 && lower.mass<top.mass/2);
  const before=lower.mass;
  snowStep(snow,calm,1);
  assert.ok(lower.mass>before);
  snowStep(snow,{...calm,mm:0},0);
  assert.ok(lower.mass>before);
});

test("wind moves powder leeward, sunshine and warm air melt it",()=>{
  const snow=newSnow();
  for(let i=0;i<50;i++) snowStep(snow,calm,1);
  const a=snow[at("Port glass 1")], b=snow[at("Starboard glass 1")];
  const mass=a.mass+b.mass;
  snowStep(snow,{...calm,mm:0,surface:{...calm.surface,east:90}},1);
  assert.ok(a.mass<b.mass && a.mass+b.mass<mass);
  const shade=structuredClone(snow);
  const mild={...calm,mm:0,surface:{...calm.surface,temperature:0}};
  for(let i=0;i<40;i++) {
    snowStep(shade,mild,1);
    snowStep(snow,{...mild,irradiance:950},1);
  }
  assert.ok(a.mass<shade[at("Port glass 1")].mass);
  const warm={...mild,ground:20,surface:{...mild.surface,temperature:20}};
  for(let i=0;i<200;i++) snowStep(snow,warm,1);
  assert.ok(snow.every(d=>!d.mass && !d.depth));
});

test("batched blizzard retains snowfall and stays close to normal depth across clock rates",()=>{
  const a=new Weather(), b=new Weather(), one=new Snowpack(), eight=new Snowpack();
  for(const w of [a,b]){
    w.seed=w.stormSeed=123;
    w.trigger("Blizzard",0,0);
  }
  snowfall(a,one,60,1,1,12,0,1);
  for(let i=0;i<60;i++) snowfall(b,eight,.125,8,1,12,0,1);
  assert.ok(Math.abs(one.deposits.at(-1).mass-eight.deposits.at(-1).mass)<1e-9);
  // Fewer slope, wind and compaction passes change the local distribution.
  for(const i of [0,roofIndex,at("Patio"),at("Ground")]){
    assert.ok(one.deposits[i].depth>.03);
    assert.ok(Math.abs(one.deposits[i].depth-eight.deposits[i].depth)<.002);
  }
  const before=structuredClone(eight.deposits);
  b.seek(600,12,0);
  snowfall(b,eight,10,1,0,12,0,1);
  assert.deepEqual(before,eight.deposits);
});

import { Walker, midpoint, Structure, homeship } from "../src/ship.ts";
import { footing, snowPace } from "../src/snow.ts";

test("deposits keep growing through the walking limit and thaw reopens the route",()=>{
  const snow=newSnow(), patio=snow[at("Patio")];
  const w=new Walker({deck:0,x:2,z:-9}, new Vehicle(structure));
  const step=()=>stepAlone(w, 0,1,.1,true,true,{east:0,forward:-110},snow);
  const heavy={...calm,mm:30};
  for(let i=0;i<500;i++) snowStep(snow,heavy,0);
  assert.ok(footing(snow,w.p)>1);
  assert.ok(footing(snow,{deck:0,x:4,z:-9})<1);
  const before=patio.depth;
  snowStep(snow,heavy,0);
  assert.ok(patio.depth>before);
  step();
  assert.equal(w.p.z,-9);
  assert.ok(w.snowBlocked && !w.running && w.stamina===1);
  const thaw={...calm,mm:0,ground:20,surface:{...calm.surface,temperature:20}};
  for(let i=0;i<600;i++) snowStep(snow,thaw,0);
  step();
  assert.ok(!w.snowBlocked && w.p.z>-9);
});

test("walking and running slow progressively only on the affected surface",()=>{
  const snow=newSnow();
  for(const run of [false,true]){
    for(const depth of [0,.05,.25,.5,.99,1,2]){
      snow[at("Roof gangway")].depth=depth;
      const w=new Walker({deck:3,x:0,z:0}, new Vehicle(structure));
      stepAlone(w, 0,1,.1,true,run,undefined,snow);
      assert.ok(Math.abs(w.p.z-.29*(run?1.7:1)*snowPace(depth))<1e-8);
    }
  }
  assert.equal(snowPace(.05),1);
  assert.ok(snowPace(.25)>snowPace(.5) && snowPace(.5)>snowPace(.99));
  assert.equal(snowPace(1),0);
  snow[at("Port catwalk")].depth=1;
  assert.equal(footing(snow,{deck:0,x:-5,z:0}),1);
  assert.equal(footing(snow,{deck:0,x:5,z:0}),0);
  assert.equal(footing(snow,{deck:2,x:0,z:0}),0);
});

test("a buried patio blocks entry from the cab and the stairs",()=>{
  const snow=newSnow();
  snow[at("Patio")].depth=1;
  const cab=new Walker({deck:0,x:0,z:-8}, new Vehicle(structure));
  const stair=new Walker({...midpoint}, new Vehicle(structure));
  for(let i=0;i<60;i++){
    stepAlone(cab, 1,0,1/60,true,true,undefined,snow);
    stepAlone(stair, 1,0,1/60,true,true,undefined,snow);
  }
  assert.ok(cab.snowBlocked && cab.p.x<.5);
  assert.ok(stair.snowBlocked && !stair.route);
  snow[at("Patio")].depth=0;
  for(let i=0;i<14;i++) stepAlone(stair, 1,0,1/60,true,false,undefined,snow);
  assert.ok(stair.route);
  snow[at("Patio")].depth=1;
  stepAlone(stair, 1,0,1/60,true,false,undefined,snow);
  assert.ok(stair.snowBlocked);
  for(let i=0;i<24;i++) stepAlone(stair, -1,0,1/60,true,false,undefined,snow);
  assert.equal(stair.p.deck,-1);
});

import {seedRoof,roofIndex} from "../src/snow.ts";
import {tread,roofDepth} from "../src/roofSnow.ts";

test("the ridge drains onto the correct panes and traversal conserves mass",()=>{
  const snow=newSnow(), roof=snow[roofIndex];
  const area=1.62*27, glass=4.68*1.5*1.8**2;
  const total=()=>roof.mass*area+snow.reduce((sum,d,i)=>
    sum+(surfaces[i].kind==="glass" ? d.mass*glass : 0),0);
  seedRoof(snow);
  assert.ok(Math.abs(total()-20*area)<1e-7);
  assert.ok(snow[at("Port glass 1")].mass>0 && snow[at("Starboard glass 10")].mass>0);
  assert.ok(roofDepth(roof,0,0)>roofDepth(roof,.43,0));
  const before=roofDepth(roof,0,0);
  for(let i=-20;i<=20;i++) tread(roof,0,i*.04,.072);
  const trench=footing(snow,{deck:3,x:0,z:0});
  assert.ok(trench<before*.6);
  assert.ok(roofDepth(roof,.26,0)>before);
  assert.equal(roofDepth(roof,0,3),before);
  assert.ok(roofDepth(roof,0,.51)<before && roofDepth(roof,0,.49)<before);
  assert.ok(Math.abs(roof.grid.mass.reduce((a,b)=>a+b)/2160-roof.mass)<1e-7);
  seedRoof(snow);
  assert.ok(roofDepth(roof,0,0)>trench);
  assert.ok(Math.abs(total()-40*area)<1e-7);
});

test("sustained powder spills before the roof closes, then thaws completely",()=>{
  const snow=newSnow(),roof=snow[roofIndex];
  for(let i=0;i<500;i++) snowStep(snow,{...calm,mm:30},1);
  assert.ok(roofDepth(roof,0,0)>.45 && roofDepth(roof,0,0)<1);
  assert.ok(roofDepth(roof,.44,0)<.1);
  const warm={...calm,mm:0,ground:20,surface:{...calm.surface,temperature:20}};
  for(let i=0;i<1200;i++) snowStep(snow,warm,1);
  assert.equal(roof.depth,0);
  assert.equal(roof.grid,undefined);
});

import {seedExterior} from "../src/snow.ts";
import {zones,localSnow,walkStep} from "../src/walkSnow.ts";
import {frontStairs,rearStairs} from "../src/exterior.ts";

test("all nine exterior flights have local snow in both directions, with clear interiors",()=>{
  const snow=newSnow();
  seedExterior(snow);
  const flights=zones.filter(s=>s.lower);
  assert.equal(flights.length,9);
  for(const s of flights){
    const t=s.tiles[0];
    const p={deck:t.deck,x:t.x,z:t.z};
    const before=footing(snow,p);
    assert.ok(before>.1,s.name);
    assert.equal(footing(snow,{...p,deck:t.high}),before);
    for(let i=0;i<6;i++) localSnow(snow,p,.08,t.dx,t.dz);
    assert.ok(footing(snow,p)<before*.6,s.name);
    assert.ok(footing(snow,{...p,deck:t.high})<before*.6);
  }
  for(const p of [...frontStairs.landings,...rearStairs.landings])
    assert.ok(footing(snow,p)>0);
  for(const deck of [-1,0,1,2]) assert.equal(footing(snow,{deck,x:0,z:0}),0);
});

test("exterior paths conserve mass underfoot and loose stair snow reaches the lower landing",()=>{
  const snow=newSnow();
  const flight=zones.find(s=>s.name==="Front flight 1");
  const landing=zones.find(s=>s.name==="Stair landings");
  snow[flight.index].temperature=-10;
  walkStep(flight,snow,22,100,0,0);
  assert.ok(snow[landing.index].mass>0);
  assert.ok(footing(snow,frontStairs.landings[0])===0);
  assert.ok(footing(snow,{deck:-2,x:-1.56,z:-11})>0);
  seedExterior(snow);
  for(const s of zones.filter(z=>!z.lower && z.name!=="Doorway drifts")){
    const t=s.tiles[0],d=snow[s.index];
    const initial=footing(snow,t);
    assert.ok(initial>0);
    for(let i=0;i<6;i++) localSnow(snow,t,.08,0,1);
    assert.ok(footing(snow,t)<initial,s.name);
    assert.ok(Math.abs(d.grid.mass.reduce((a,b)=>a+b)/s.count-d.mass)<1e-7);
  }
});

test("a buried step stops ascent before the midpoint and allows a retreat",()=>{
  const w=new Walker({...frontStairs.landings[0]}, new Vehicle(structure));
  const snow=newSnow();
  snow[at("Front flight 1")].depth=1.2;
  for(let i=0;i<60;i++) stepAlone(w, 1,0,1/60,true,false,undefined,snow);
  assert.ok(w.snowBlocked && w.p.x<=-1.5);
  for(let i=0;i<30;i++) stepAlone(w, -1,0,1/60,true,false,undefined,snow);
  assert.ok(!w.route && w.p.deck===-2);
});

import {applySnow,snowSample} from "../src/snow.ts";
test("8× applies four seconds per pass at the half-second and second boundaries",()=>{
  for(const climateRate of [1,60]){
    const w=new Weather(),pack=new Snowpack(),stats={snowTicks:0,snowPhysicsMs:0};
    const frames=60/climateRate;
    for(let i=1;i<=frames*8;i++){
      snowfall(w,pack,1/480,8,climateRate,12,0,1,stats);
      assert.equal(stats.snowTicks,Math.floor(i/(frames*4)));
    }
    assert.equal(w.climateTime,8);
  }
});

test("a batch includes every precipitation sample, including bursts and lulls",()=>{
  const snow=newSnow();
  const batch=[30,0,60,30].map(mm=>snowSample({...calm,mm},1));
  applySnow(snow,batch);
  assert.equal(snow.at(-1).mass,1);
  assert.equal(snow[roofIndex].grid.revision,1);
  assert.equal(snow[roofIndex].mass,1);
  applySnow(snow,batch);
  assert.equal(snow.at(-1).mass,2);
  assert.equal(snow[roofIndex].grid.revision,2);
});

test("partial groups survive snapshots, speed changes, pauses and scrubbing",()=>{
  for(const mode of ["normal","pause","seek"]){
    const w=new Weather(),pack=new Snowpack(),stats={snowTicks:0,snowPhysicsMs:0};
    seedExterior(pack.deposits);
    snowfall(w,pack,3/8,8,1,12,0,1,stats);
    assert.equal(stats.snowTicks,0);
    const saved=pack.snapshot();
    assert.equal(saved[roofIndex].grid.revision,pack.deposits[roofIndex].grid.revision+1);
    if(mode==="seek") { pack.flush(); w.seek(600,12,0); }
    else snowfall(w,pack,.01,mode==="pause"?8:1,mode==="pause"?0:1,12,0,1,stats);
    assert.deepEqual(pack.deposits,saved);
    pack.flush();
    assert.deepEqual(pack.deposits,saved);
  }
});

import {CabDoors} from "../src/doors.ts";
import {drifts,spillDoors} from "../src/walkSnow.ts";

test("drifts enter open thresholds, conserve mass and remain walkable after doors close",()=>{
  const snow=newSnow(),doors=new CabDoors(structure);
  for(let i=0;i<5;i++) seedExterior(snow);
  const inside=[
    {deck:0,x:-3.43,z:-8},{deck:0,x:.43,z:-8},{deck:-1,x:0,z:-9.43}
  ];
  const total=()=>zones.reduce((sum,s)=>sum+snow[s.index].mass*s.count,0);
  const before=total();
  spillDoors(snow,doors);
  for(const p of inside) assert.equal(footing(snow,p),0);
  assert.equal(snow[drifts.index].mass,0);
  for(const d of doors.leaves.slice(4)) d.open=1;
  spillDoors(snow,doors);
  for(const side of [-1,1]) for(const z of [-5,0,5])
    assert.ok(footing(snow,{deck:0,x:side*4.4,z})>0 === !(side===1 && z===-5));
  assert.ok(footing(snow,{deck:2,x:0,z:7.4})>0);
  assert.ok(footing(snow,{deck:0,x:3,z:-7.4})>0);
  doors.leaves[0].open=.5;
  spillDoors(snow,doors);
  assert.equal(footing(snow,{...inside[0],z:-8.3}),0);
  assert.ok(footing(snow,{...inside[0],z:-7.7})>0);
  for(const d of doors.leaves) d.open=1;
  spillDoors(snow,doors);
  assert.ok(Math.abs(total()-before)<1e-7);
  for(const d of doors.leaves) d.open=0;
  spillDoors(snow,doors);
  for(const p of inside) {
    const h=footing(snow,p);
    assert.ok(h>.05 && snowPace(h)<1);
    localSnow(snow,p,.1,0,1);
    assert.ok(footing(snow,p)<h);
  }
  assert.ok(snow[drifts.index].mass>0);
  assert.equal(footing(snow,{deck:0,x:2,z:0}),0);
});

import {eaveStep,slideGlass,sweepPanels,falls,panelCols} from "../src/eaveSnow.ts";
import {walkCover} from "../src/walkCover.ts";
import {elevation} from "../src/model.ts";

test("three sheltered cells per portal, both shoulders take real snow and the landing rim meets its support",()=>{
  const snow=newSnow();
  const doors=new CabDoors(structure);
  for(const d of doors.leaves) d.open=1;
  for(let j=0;j<6;j++) { seedExterior(snow); spillDoors(snow,doors); }
  assert.equal(drifts.tiles.length,33);
  const d=snow[drifts.index];
  for(const z of [-5,0,5]) for(const side of [-1,1]) for(const offset of [-1,1]){
    const t=drifts.tiles.find(t=>t.x===side*4 && t.z===z+offset);
    assert.ok(d.grid.mass.slice(t.offset,t.offset+64).some(m=>m>0) === !(side===1 && z===-5));
  }
  const meshes=[];
  walkCover({add:m=>meshes.push(m)})(snow,true,true,true,1);
  const p=meshes.at(-1).geometry.attributes.position;
  for(let i=0;i<81;i++){
    if(i%9===0 || i%9===8 || i<9 || i>=72) assert.ok(p.getY(i)<=elevation(-2));
    if(i===40) assert.ok(p.getY(i)>elevation(-2));
  }
});

test("sliding slabs cross a pane and deliver area-correct loads to the panel below",()=>{
  for(const wing of ["Port","Starboard"]){
    const snow=newSnow(),i=at(wing+" glass 5"),pane=snow[i],panel=snow[at(wing+" solar 1")];
    Object.assign(pane,{mass:2,depth:.02,temperature:-10});
    eaveStep(pane,true,1,0,100,0,0);
    pane.grid.depth.fill(0);
    pane.grid.mass.fill(0);
    pane.grid.depth[0]=.96;
    pane.grid.mass[0]=96;
    for(let j=0;j<12;j++){
      assert.equal(panel.mass,0);
      slideGlass(snow,i,surfaces[i].side,4);
    }
    assert.ok(panel.mass>0);
    assert.ok(Math.abs(pane.mass*4.68*1.5+panel.mass*2.05*11.67-2*4.68*1.5)<1e-9);
  }
});

test("overlapping leaves bank, shed and stay clear after redeployment on both wings",()=>{
  const snow=newSnow();
  falls.set(snow,[]);
  for(const [i,s] of surfaces.entries()) if(s.kind==="panel") eaveStep(snow[i],false,1,20,100,0,0);
  sweepPanels(snow,1,.4);
  for(const [i,s] of surfaces.entries()) if(s.kind==="panel" && s.index){
    const d=snow[i];
    assert.equal(d.grid.depth[0],0);
    assert.ok(Math.max(...d.grid.depth.slice(0,panelCols))>.3);
    assert.equal(d.mass,20);
  }
  sweepPanels(snow,.4,0);
  assert.ok(falls.get(snow).some(e=>e.side===-1) && falls.get(snow).some(e=>e.side===1));
  snowStep(snow,{...calm,mm:0},1);
  for(const [i,s] of surfaces.entries()) if(s.kind==="panel")
    assert.equal(snow[i].mass,s.index ? 0 : 20);
});

test("queued powder falls across the climate over time, respecting shelter and batching",()=>{
  for(const rate of [1,8]){
    const w=new Weather(),pack=new Snowpack(),stats={snowPhysicsMs:0,snowTicks:0};
    w.seed=w.stormSeed=123;
    const sight=w.sample(12,0,0).sight;
    w.queueSnow(12,0);
    assert.deepEqual(w.local.sight,sight);
    assert.equal(w.local.type,"Snow");
    assert.equal(w.sample(12,3000,-3000).mm,120);
    assert.ok(pack.deposits.every(d=>!d.mass));
    snowfall(w,pack,4/rate,rate,1,12,0,0,stats);
    assert.equal(w.powderTicks,16);
    assert.ok(pack.deposits.at(-1).depth>0 && pack.deposits.at(-1).depth<=.04);
    assert.equal(pack.deposits[at("Port solar 2")].depth,0);
    w.queueSnow(12,0);
    assert.equal(w.powderTicks,36);
    snowfall(w,pack,36/rate,rate,1,12,0,1,stats);
    assert.equal(w.powderTicks,0);
    assert.equal(stats.snowTicks,rate===8 ? 10 : 40);
    assert.ok(pack.deposits.at(-1).depth>.25);
    assert.ok(pack.deposits.every((d,i)=>i===drifts.index || d.mass>0));
  }
});

test("retraction clears pending powder during an accelerated weather group",()=>{
  const w=new Weather(),pack=new Snowpack();
  w.queueSnow(12,0);
  snowfall(w,pack,.375,8,1,12,0,1);
  pack.retract(1,0);
  snowfall(w,pack,.125,8,1,12,0,0);
  assert.ok(pack.deposits[at("Port solar 1")].mass>0);
  assert.equal(pack.deposits[at("Port solar 2")].mass,0);
});

test("gangway ends and middle stair platform taper without cutting shared edges",()=>{
  const snow=newSnow(),meshes=[];
  seedExterior(snow);
  walkCover({add:m=>meshes.push(m)})(snow,true,true,true,1);
  function edge(layer,deck,x,z,open){
    const p=meshes[layer].geometry.attributes.position;
    let found=false;
    for(let i=0;i<p.count;i++){
      if(p.getX(i)!==x || p.getZ(i)!==z) continue;
      found=true;
      assert.equal(p.getY(i)<=elevation(deck),open);
    }
    assert.ok(found);
  }
  for(const side of [-1,1]){
    edge(1,-1,7*side,-7.5,true);
    edge(1,-1,7*side,7.5,true);
    edge(1,-1,7*side,6.5,false);
    edge(0,0,5*side,7.5,true);
  }
  edge(4,-1,0,-11.5,true);
  edge(4,-1,0,-10.5,false);
  edge(4,-1,0,-9.5,false);
});

import {gridFor,weatherSurface} from "../src/roofSnow.ts";

test("first snow and uniform legacy deposits match expanded columns",()=>{
  for(const mass of [0,12]){
    const surface={mass,depth:mass/120,temperature:-3};
    const expanded={...surface};
    gridFor(expanded,64);
    for(const d of [surface,expanded]){
      assert.equal(weatherSurface(d,64,3,110,.2,.01),0);
    }
    assert.deepEqual(surface,expanded);
  }
});

test("relief includes bare columns after a partial thaw",()=>{
  const surface={mass:30,depth:.3,temperature:2};
  const g=gridFor(surface,4);
  g.mass[1]=1;
  g.depth[1]=.01;
  const range=weatherSurface(surface,4,0,100,2,0);
  assert.equal(g.depth[1],0);
  assert.equal(range,g.depth[0]);
  assert.ok(range>.2);
});

import {shovel,snowLimit} from "../src/snow.ts";
import {GroundTracks} from "../src/groundTracks.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";

const structure = new Structure(homeship());

const bury=(name,depth,snow=newSnow())=>{
  Object.assign(snow[at(name)],{depth,mass:depth*150});
  return snow;
};
const dig=(snow,p)=>{
  let steps=0;
  while(shovel(snow,p,.01)) assert.ok(++steps<1000);
  return steps;
};

test("walking into a buried cell offers it for shoveling until the player leaves",()=>{
  const snow=bury("Patio",1.4), w=new Walker({deck:0,x:0,z:-8}, new Vehicle(structure));
  const walk=(x,z,steps=60)=>{for(let i=0;i<steps;i++) stepAlone(w, x,z,1/60,true,false,undefined,snow);};
  assert.equal(w.snowTarget,undefined);
  walk(1,0);
  assert.ok(w.snowBlocked);
  assert.equal(Math.round(w.snowTarget.x),1);
  walk(0,0);
  assert.ok(!w.snowBlocked && w.snowTarget,"survives releasing the direction");
  walk(-1,0,3);
  assert.equal(w.snowTarget,undefined);
  walk(1,0);
  const {depth,mass}=snow[at("Patio")];
  assert.ok(dig(snow,w.snowTarget)>50);
  const patio=snow[at("Patio")];
  assert.ok(patio.depth<depth && patio.mass<mass);
  assert.ok(Math.abs(patio.mass/patio.depth-150)<1e-6);
  assert.ok(Math.abs(footing(snow,w.snowTarget)-.25)<1e-6);
  assert.equal(footing(snow,{deck:0,x:3,z:-8}),1.4);
  walk(1,0);
  assert.ok(w.p.x>.5);
  assert.equal(Math.round(w.snowTarget.x),2,"the next buried cell blocks in turn");
});

test("walls and wind never offer shoveling",()=>{
  const w=new Walker({deck:0,x:-3,z:-9}, new Vehicle(structure));
  for(let i=0;i<60;i++) stepAlone(w, -1,0,1/60,true,false,undefined,newSnow());
  assert.equal(w.snowTarget,undefined);
  const snow=bury("Roof gangway",1.2), roof=new Walker({deck:3,x:0,z:0}, new Vehicle(structure));
  stepAlone(roof, 0,0,.1,true,false,{east:0,forward:-110},snow);
  assert.ok(roof.snowBlocked && !roof.snowTarget);
  stepAlone(roof, 0,1,.1,true,false,undefined,snow);
  assert.deepEqual(roof.snowTarget,{deck:3,x:0,z:0});
  // Raised road stairs are blocked by more than the snow at their foot.
  const stairs=new Walker({...midpoint}, new Vehicle(structure));
  const road=bury("Stair landings",0,bury("Ground",1.5));
  road[at("Stair landings")].grid=undefined;
  Object.assign(road[at("Stair landings")],{depth:.9,mass:100});
  for(let i=0;i<60;i++) stepAlone(stairs, -1,0,1/60,false,false,undefined,road);
  assert.equal(stairs.snowTarget,undefined);
});

test("a player can dig along the roof and through a buried flight",()=>{
  const snow=bury("Roof gangway",3), w=new Walker({deck:3,x:0,z:0}, new Vehicle(structure));
  for(let i=0;i<3000 && w.p.z<3;i++){
    stepAlone(w, 0,1,1/60,true,false,undefined,snow);
    if(w.snowBlocked) assert.ok(dig(snow,w.snowTarget),"no progress at "+w.p.z);
  }
  assert.ok(w.p.z>=3);
  const flight=bury("Front flight 2",1.5), climber=new Walker({...midpoint}, new Vehicle(structure));
  for(let i=0;i<600 && climber.p.deck!==0;i++){
    stepAlone(climber, 1,0,1/60,true,false,undefined,flight);
    if(climber.snowBlocked) assert.ok(dig(flight,climber.snowTarget));
  }
  assert.equal(climber.p.deck,0);
});

test("road pits open a path, survive scrolling and keep their depth in fresh snow",()=>{
  const snow=bury("Ground",1.6), ground=snow.at(-1), tracks=new GroundTracks();
  tracks.update(ground,0);
  const w=new Walker({deck:-2,x:-2,z:-11}, new Vehicle(structure));
  let digs=0;
  for(let i=0;i<4000 && w.p.z>-14;i++){
    stepAlone(w, 0,-1,1/60,true,false,undefined,snow);
    if(w.snowBlocked) { digs++; assert.ok(dig(snow,w.snowTarget),"no progress at "+w.p.z); }
  }
  assert.ok(w.p.z<=-14 && digs>=3 && digs<8);
  const pit=()=>tracks.depthAt(-2,-13+tracksShift);
  let tracksShift=0;
  assert.ok(Math.abs(pit()-.25)<1e-4);
  assert.equal(tracks.depthAt(4,-13),1.6);
  tracks.update(ground,40);
  tracksShift=40;
  assert.ok(Math.abs(pit()-.25)<1e-4);
  tracks.update(ground,0);
  tracksShift=0;
  ground.depth+=.2; ground.mass+=20;
  tracks.update(ground,0);
  assert.ok(Math.abs(pit()-.45)<1e-4);
  // Level off when the pack melts to the floor of the pit.
  ground.depth=.1; ground.mass=20;
  tracks.update(ground,0);
  assert.ok(pit()<.05);
  ground.depth=.5; ground.mass=60;
  tracks.update(ground,0);
  assert.ok(Math.abs(pit()-.4)<1e-4);
  tracks.update(ground,1000);
  tracks.update(ground,0);
  assert.equal(pit(),.5);
});

test("banks slump toward a shoveled cell without closing it",()=>{
  const snow=bury("Patio",2), p={deck:0,x:2,z:-9};
  const total=()=>snow[at("Patio")].mass;
  dig(snow,p);
  const before=footing(snow,p), mass=total();
  for(let i=0;i<30;i++) snowStep(snow,{...calm,mm:0},0);
  assert.ok(footing(snow,p)>before && footing(snow,p)<snowLimit);
  assert.ok(total()<=mass+1e-9);
});
