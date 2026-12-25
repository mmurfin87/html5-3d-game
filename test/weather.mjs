import { Scene } from "three";
import { funnel } from "../src/hazards.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Weather } from "../src/weather.ts";
import { Journey } from "../src/power.ts";

import { cellModel } from "../src/fronts.ts";

function spring() {
  const w = new Weather();
  w.seed = w.stormSeed = 1;
  w.climateTime = 600;
  w.cells.push({...cellModel,age:30,peak:100,charge:1});
  w.refresh(12,0);
  return w;
}

test("charged cells produce local hail, move with the upper air and dissipate", () => {
  const w = spring();
  assert.match(w.report,/Hail/);
  assert.ok(w.sample(12,4000,0).mm < w.local.mm);
  const cell = w.cells[0];
  w.step(2,1,1,12);
  assert.notEqual(cell.x,0);
  assert.ok(cell.moisture<1);
  w.step(90,1,1,12);
  assert.ok(!w.cells.includes(cell));
});

test("lightning respects real time cooldown even at accelerated speed", () => {
  const w = spring();
  let strikes = 0;
  for(let i=0;i<330;i++){
    w.step(1/60,8,1,12);
    if(w.flash===1) strikes++;
  }
  assert.equal(strikes,1);
});

test("seasonal daylight and local cloud attenuation drive solar charging", () => {
  const j = new Journey(structure, new Clock()), w = spring();
  j.clock.hour = 12;
  j.clock.dayLength = w.local.hours;
  j.setSun(w.local);
  const shaded = j.solar;
  w.cells = [];
  j.clock.dayLength = w.sample(12,0,0).hours;
  j.setSun(w.sample(12,0,0));
  assert.ok(j.solar > shaded);
  w.climateTime = 1800;
  j.clock.dayLength = w.sample(12,0,0).hours;
  j.setSun(w.sample(12,0,0));
  assert.equal(j.clock.sunrise,4);
  assert.equal(j.solar,1.6);
  w.climateTime = 4200;
  const winter = w.sample(12,0,0);
  assert.equal(winter.type,"Snow");
  assert.ok(winter.mm>0);
  j.clock.hour = 17;
  j.clock.dayLength = w.sample(17,0,0).hours;
  j.setSun(w.sample(17,0,0));
  assert.equal(j.clock.sunset,15.5);
  assert.equal(j.solar,0);
});

test("a clear winter day carries a 4 m/s cruise on stowed wings", () => {
  const draw = metresPerSecond => Object.assign(new Journey(structure, new Clock()), {speed: metresPerSecond / 1.8}).driveKW;
  const day = (hours, wings, sky = 1) => {
    const j = new Journey(structure, new Clock());
    j.clock.dayLength = hours;
    j.extension = wings;
    let sum = 0, count = 0;
    for (let hour = j.clock.sunrise + 1 / 120; hour < j.clock.sunset; hour += 1 / 60, count++) {
      j.clock.hour = hour;
      j.setSun({irradiance: 1000 * elevation(hour, hours) * seasonalSun(hours) * sky});
      sum += j.generationKW;
    }
    return sum / count;
  };
  assert.equal(seasonalSun(16), 1);
  assert.ok(seasonalSun(7) < seasonalSun(10) && seasonalSun(10) < seasonalSun(12) && seasonalSun(12) < 1);
  // Averaged over daylight, with enough left over for the instruments.
  const winter = day(7, 0);
  assert.ok(winter > draw(4) + 1.5 && winter < draw(5));
  // Full overcast passes a quarter, which extended wings make up.
  assert.ok(Math.abs(day(7, 1, .25) - winter) < 1e-9);
  assert.ok(day(16, 0) > winter);
});

test("seeding and fixed weather ticks reproduce a moving field", () => {
  const a = spring(), b = spring();
  a.cells = []; b.cells = [];
  a.step(120,1);
  for(let i=0;i<120;i++) b.step(.125,8);
  assert.ok(a.cells.length>0);
  assert.deepEqual(a.cells,b.cells);
  assert.deepEqual(a.local,b.local);
});

test("driver commands work with arrays deployed and emergency stop", () => {
  const j = new Journey(structure, new Clock());
  j.clock.hour = 21;
  j.toggleSteps();
  stepJourney(j, 1);
  j.manual(1);
  stepJourney(j, 1);
  assert.ok(j.speed>0);
  j.command("solar");
  for (let i = 0; i < 360; i++) stepJourney(j, 1 / 60);
  assert.ok(j.speed > 0);
  assert.equal(j.extension, 0);
  j.command("nav");
  stepJourney(j, 1);
  assert.ok(j.autopilot && j.speed > 0);
  j.command("stop");
  assert.equal(j.autopilot, false);
  assert.equal(j.speed, 0);
  j.command("solar");
  stepJourney(j, 1);
  assert.ok(j.extension > 0);
});

import { atmosphere, climate, elevation, seasonalSun } from "../src/atmosphere.ts";

test("five-minute blends straddle every season boundary including New Year", () => {
  for (let t = 1200; t <= 4800; t += 1200) {
    assert.equal(climate(t-150).blend, 0);
    assert.equal(climate(t).blend, .5);
    assert.equal(climate(t+150).blend, 0);
    assert.equal(climate(t).temperature, (climate(t-150).temperature + climate(t+150).temperature)/2);
    assert.equal(climate(t+150).temperature, climate(t+1050).temperature);
  }
  assert.deepEqual(climate(4800), climate(0));
});

test("air is repeatable, spatially continuous and varies by seed, layer and time", () => {
  const at = (x, t=70, seed=45) => atmosphere(seed,t,14,x,-500);
  const a = at(500);
  assert.deepEqual(a, at(500));
  assert.notDeepEqual(a.surface, a.upper);
  assert.notDeepEqual(a.surface, at(500,70,46).surface);
  assert.notDeepEqual(a.upper, at(500,71).upper);
  assert.notDeepEqual(a.surface, at(1500).surface);
  for (const layer of ["surface","upper"]) {
    for (const key in a[layer]) {
      assert.ok(Math.abs(at(499.999)[layer][key]-at(500.001)[layer][key]) < .001);
    }
  }
});

test("developer rate changes only the climate clock", () => {
  const w = new Weather();
  w.step(1,8,60);
  assert.equal(w.climateTime,480);
  w.step(1,8,0);
  assert.equal(w.climateTime,480);
  assert.equal(w.elapsed,16);
});

import { vehicleWeather } from "../src/weatherLab.ts";

test("console reports local precipitation and irradiance", () => {
  assert.match(vehicleWeather(spring().local),/Hail · .* mm\/h · Gust .* m\/s · .* W\/m²/);
});

import { visibility, fogBounds } from "../src/visibility.ts";

test("visibility follows precipitation, wind and fog and keeps a clear foreground", () => {
  const range = (mm,snow=false,wind=0,fog=0) => visibility(mm,snow,wind,fog,5).metres;
  assert.ok(range(0)>1000);
  assert.ok(range(2)>300 && range(2)<600);
  assert.ok(range(15)>40 && range(15)<100);
  assert.ok(range(0,false,0,1)>10 && range(0,false,0,1)<40);
  assert.ok(range(14,true,50)<5 && range(14,true,0)>20);
  assert.ok(range(50)<5);
  const driver=fogBounds(range(50),1.25);
  assert.ok(driver.near>=1.25 && driver.far<3);
  assert.ok(fogBounds(range(50),20).near>=20);
});

test("storm cores reopen periodically and a saved field reproduces visibility", () => {
  const ranges=Array.from({length:25},(_,t)=>visibility(55,false,45,0,t).metres);
  const blackout = ranges.filter(m=>m<=5).length;
  assert.ok(blackout>=5 && blackout<=20);
  assert.ok(Math.max(...ranges)>15);
  const w=spring();
  assert.deepEqual(w.local.sight,w.sample(12,0,0).sight);
});

import { discharge, scenarios } from "../src/severe.ts";
import { Structure, homeship } from "../src/ship.ts";
import { stepJourney } from "./support/journey.mjs";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("seeded disturbances grow in place, move, then expire without changing seasons", () => {
  for (const kind of scenarios) {
    const w=new Weather();
    w.seed=w.stormSeed=123;
    const before=w.sample(12,0,0);
    assert.ok(w.trigger(kind,0,0));
    const cell=w.cells[0];
    if(kind==="Blizzard") assert.equal(cell.life,180);
    if(kind==="Downpour" || kind==="Thunderstorm") assert.equal(cell.life,150);
    assert.equal(cell.age,0);
    assert.deepEqual(w.sample(12,0,0),before);
    const samples=[];
    for(let i=0;i<cell.life;i++){
      w.step(1,1,1,12);
      samples.push(w.local);
    }
    assert.equal(w.climateTime,cell.life);
    assert.ok(!w.cells.includes(cell));
    assert.notEqual(cell.y,210);
    if(kind==="Blizzard" || kind==="Downpour")
      assert.ok(samples.some(a=>a.sight.metres<5 && a.type===(kind==="Blizzard"?"Snow":"Rain")));
    if(kind==="Dense fog") assert.ok(samples.some(a=>a.fog>.95));
    if(kind==="Hail") assert.ok(samples.some(a=>a.type==="Hail"));
    if(kind==="Thunderstorm") assert.ok(w.strike.time>0);
    if(kind==="Tornado"){
      for(const stage of ["Lowering","Funnel","Touchdown","Tornado","Dissipating"])
        assert.ok(samples.some(a=>a.stage===stage),stage);
      assert.ok(samples.some(a=>a.rotation>.5));
    }
  }
});

test("vortex circulates around a world position and reduces pressure",()=>{
  const w=new Weather();
  w.trigger("Tornado",2000,0);
  w.step(35,1,1,12);
  const c=w.cells[0];
  const left=w.sample(12,c.x-30,c.y),right=w.sample(12,c.x+30,c.y);
  assert.ok(left.surface.forward<0 && right.surface.forward>0);
  assert.ok(w.sample(12,0,0).nearest>1500);
  c.spin=false;
  assert.ok(w.sample(12,c.x-30,c.y).surface.pressure>left.surface.pressure+30);
});

test("lightning distinguishes exposed panels, folded wings, clouds and terrain",()=>{
  const c={...cellModel,x:20,charge:1};
  function hit(extension,cloud=.9){
    const values=[0,cloud,0];
    return discharge(c,42,0,extension,()=>values.shift());
  }
  assert.equal(hit(1).target,"Starboard solar 2");
  assert.equal(hit(0).target,"Greenhouse frame");
  assert.equal(hit(1,.1).target,"Cloud");
  c.x=500;
  assert.equal(hit(1).target,"Ground");
});

test("a moving observer keeps the lit funnel through touchdown and the rain core", () => {
  const scene = new Scene();
  const renderFunnel = funnel(scene);
  const group = scene.children[0], cone = group.children[0];
  const w = new Weather();
  w.seed = w.stormSeed = 123;
  w.trigger("Tornado",0,0);
  let hiddenByOldCutoff = false;
  for (let second=1; second<=120; second++) {
    const road = second*.25;
    w.step(1,1,1,0,road);
    // Journey advances between a weather tick and the render.
    renderFunnel(w,road+.15,false,0);
    if (second>=20 && second<=65) {
      assert.ok(group.visible);
      assert.ok(cone.material.opacity>.3);
      assert.ok(cone.material.isMeshLambertMaterial);
      assert.equal(cone.material.fog,true);
      if (w.local.nearest > w.local.sight.metres*1.4) hiddenByOldCutoff=true;
    }
  }
  assert.ok(hiddenByOldCutoff);
  assert.equal(group.visible,false);
});

test("dust builds at touchdown, lingers briefly after lift-off and respects reduced motion",()=>{
  const scene = new Scene();
  const render = funnel(scene);
  const [cone, debris, dust] = scene.children[0].children;
  const w = new Weather();
  w.seed=w.stormSeed=123;
  w.trigger("Tornado",0,0);
  const sample = (age,reduced=false)=>{
    w.step(age-w.climateTime,1,1,12);
    render(w,0,reduced,0);
    return dust.material.uniforms.density.value;
  };
  assert.equal(sample(24),0);
  assert.equal(dust.visible,false);
  const rising=sample(28);
  assert.ok(rising>0 && sample(30)>rising);
  assert.ok(dust.visible && debris.visible && cone.position.y===0);
  assert.ok([dust,cone,debris].every(o=>o.material.fog));
  assert.ok(sample(40,true)>0);
  assert.equal(dust.material.uniforms.clock.value,0);
  assert.equal(debris.visible,false);
  assert.ok(sample(106)>0);
  assert.ok(cone.position.y>0 && !debris.visible);
  assert.equal(sample(111),0);
  assert.equal(dust.visible,false);
});

test("the touchdown blends dust, rain and rising debris with core conditions",()=>{
  const scene=new Scene();
  const render=funnel(scene);
  const [,debris,dust,curtain,shadow]=scene.children[0].children;
  const w=new Weather();
  w.seed=w.stormSeed=123;
  w.trigger("Tornado",0,0);
  w.step(35,1,1,12);
  const cell=w.cells[0];

  // Keep the observer's weather fixed while varying the vortex's cell.
  cell.peak=0;
  render(w,0,false,0);
  const dry=dust.material.uniforms.density.value;
  const strong=debris.count;
  assert.ok(dry>0 && shadow.visible && !curtain.visible);
  cell.peak=30;
  cell.shearBoost=0;
  render(w,0,false,0);
  assert.ok(curtain.visible && curtain.material.uniforms.density.value>0);
  assert.ok(dust.material.uniforms.density.value<dry);
  assert.ok(debris.count<strong);
  const bare=debris.material.opacity;
  const y=debris.instanceMatrix.array[13];
  w.step(.1,1,1,12);
  render(w,0,false,.05);
  assert.equal(dust.material.uniforms.snow.value,1);
  assert.ok(debris.material.opacity<bare && debris.instanceMatrix.array[13]>y);
  render(w,0,true,.05);
  assert.equal(curtain.material.uniforms.clock.value,0);
  assert.equal(debris.visible,false);
});

test("charged cells fill the gaps with bolts without extra full flashes or physical hits",()=>{
  const w=spring();
  let bolts=0,hits=0,flashes=0,overlap=false;
  for(let i=0;i<9*60;i++){
    const old=w.strike, visible=w.visibleStrike;
    w.step(1/60,1,1,12);
    if(w.strike!==old) hits++;
    if(w.bolts.length>1) overlap=true;
    if(w.flash===1) flashes++;
    if(w.visibleStrike!==visible){
      bolts++;
      assert.equal(w.boltPower,1);
      if(w.visibleStrike!==w.strike){
        assert.ok(["Ground","Cloud"].includes(w.visibleStrike.target));
        assert.ok(w.visibleStrike.altitude || Math.hypot(w.visibleStrike.x,w.visibleStrike.y)>=100);
      }
    }
  }
  assert.equal(hits,1);
  assert.equal(flashes,1);
  assert.ok(bolts>=5);
  assert.ok(overlap);
});

test("inactive cells and frozen weather do not generate background bolts",()=>{
  const w=spring();
  w.step(3,1,0);
  assert.equal(w.boltPower,0);
  w.cells[0].charge=0;
  w.step(.1,1);
  assert.equal(w.boltPower,0);
});

test("storm controls scale new cells and live precipitation independently",()=>{
  for(const [kind,key] of [["Blizzard","snow"],["Downpour","rain"]]){
    const w=new Weather();
    w.tuning.size=2;
    w.tuning.duration=1.5;
    w.trigger(kind,0,0);
    const cell=w.cells[0];
    assert.equal(cell.radius,key==="snow"?2100:1680);
    assert.equal(cell.life,key==="snow"?270:225);
    cell.age=30;
    cell.peak=8;
    const before=w.sample(12,0,210);
    assert.ok(before.mm>0);
    w.tuning[key]=.5;
    assert.equal(w.sample(12,0,210).mm,before.mm/2);
  }
});

test("every grounded wedge spans half a mile and reaches F5 wind speeds at touchdown",()=>{
  const scene=new Scene(), render=funnel(scene);
  const w=new Weather();
  w.seed=w.stormSeed=123;
  w.trigger("Tornado",0,0);
  w.step(27,1,1,12);
  render(w,0,false,0);
  const {x,y,depth,power}=w.local.funnel;
  assert.equal(depth,1);
  assert.equal(power,1);
  assert.ok(Math.hypot(x,y)>402.336);
  const positions=scene.children[0].children[0].geometry.attributes.position;
  let base=0;
  for(let i=0;i<positions.count;i++){
    if(positions.getY(i)!==0) continue;
    base++;
    const diameter=2*1.8*Math.hypot(positions.getX(i),positions.getZ(i));
    assert.ok(Math.abs(diameter-804.672)<.01);
  }
  assert.ok(base>0);
  const left=w.sample(12,x-60,y),right=w.sample(12,x+60,y);
  assert.ok((right.surface.forward-left.surface.forward)/2>420);
});

test("flakes beside the eye are drawn small, and distant ones at full size", async () => {
  const { nearScale } = await import("../src/storm.ts");
  assert.equal(nearScale(10), 1);
  assert.equal(nearScale(60), 1);
  // Closer than that a flake looks no larger as it nears, down to arm's length.
  assert.ok(Math.abs(nearScale(2)/2 - nearScale(8)/8) < 1e-9);
  // At 17 cm across for the far camera, one beside the eye is about a centimetre.
  assert.ok(.095*1.8*nearScale(.3) < .011);
  for (let d = .1; d < 12; d += .1) assert.ok(nearScale(d+.1) >= nearScale(d));
});
