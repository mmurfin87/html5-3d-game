import {test} from "node:test";
import assert from "node:assert/strict";
import {Receiver, gates, sectors, sweepSeconds} from "../src/radar.ts";
import {Weather} from "../src/weather.ts";

test("radar only updates swept bearings and retains observation positions",()=>{
  const weather=new Weather(), rx=new Receiver();
  let samples=0;
  weather.sample=(_,x,y)=>{
    samples++;
    return {mm:y>1000?20:0,type:x>0?"Snow":"Rain"};
  };
  rx.observe(weather,1000);
  assert.equal(samples,gates);
  assert.equal(rx.rays[0].returns[0],6);
  assert.equal(rx.lastSweep,undefined);
  for(let i=1;i<=sweepSeconds*60/8;i++){
    weather.elapsed=i*8/60;
    rx.observe(weather,1010);
  }
  assert.equal(samples,gates*(sectors-2));
  assert.equal(rx.rays[0].road,1000);
  assert.equal(rx.rays[sectors/2].returns[0],0);
  assert.equal(rx.rays.at(-1).returns[0],3);
  assert.ok(rx.lastSweep>4);
});

test("history is bounded and a replaced weather population starts a fresh scan",()=>{
  const weather=new Weather(), rx=new Receiver();
  weather.queueSnow(14,0);
  for(let i=0;i<65;i++){
    weather.elapsed=i;
    rx.observe(weather,0);
  }
  assert.equal(rx.history.length,61);
  assert.equal(rx.rays.filter(ray=>ray.blind).length,2);
  assert.ok(rx.rays.every(ray=>ray.returns.every(value=>value===(ray.blind?0:6))));
  weather.cells=[];
  rx.observe(weather,100);
  assert.equal(rx.history.length,1);
  assert.equal(rx.lastSweep,undefined);
  assert.equal(rx.rays.filter(Boolean).length,1);
});

test("scanner failure drops tracks without losing local history, then reacquires from scratch",()=>{
  const w=new Weather(), rx=new Receiver();
  w.sample=()=>({mm:.5,type:"Rain"});
  rx.observe(w,0);
  assert.equal(rx.rays[0].returns[0],1);
  assert.equal(rx.rays[0].returns.at(-1),0);
  w.elapsed=5;
  rx.observe(w,0);
  assert.ok(rx.lastSweep);
  rx.online.scanner=false;
  w.elapsed=6;
  rx.observe(w,0);
  assert.equal(rx.rays.length,0);
  assert.match(rx.forecast.summary,/Radar offline/);
  assert.equal(rx.history.length,3);
  rx.online.scanner=true;
  w.elapsed=60;
  rx.observe(w,0);
  assert.equal(rx.rays.filter(Boolean).length,1);
  assert.equal(rx.lastSweep,undefined);
});

test("instrument failures affect only their readings and dependent warnings",()=>{
  const w=new Weather(),rx=new Receiver();
  w.seed=123; w.refresh(14,0);
  Object.assign(w.local.surface,{east:80,forward:0});
  w.local.gust=1;
  rx.online.vane=false;
  rx.observe(w,0);
  assert.equal(rx.history[0].bearing,undefined);
  assert.equal(rx.forecast.warning,"High wind");
  Object.assign(rx.online,{vane:true,speed:false,probe:false,humidity:false,pressure:false});
  rx.observe(w,0);
  const sample=rx.history.at(-1);
  assert.equal(sample.bearing,Math.PI/2);
  for(const key of ["speed","temperature","humidity","pressure","shear","lapse"])
    assert.equal(sample[key],undefined);
  assert.equal(rx.forecast.warning,"");
  assert.match(rx.forecast.summary,/Barometer offline/);
  rx.online.pressure=true;
  w.elapsed=1;
  rx.observe(w,0);
  assert.match(rx.forecast.summary,/Collecting pressure/);
});

test("display outage keeps sensing, receiver outage invalidates all observations",()=>{
  const w=new Weather(), rx=new Receiver();
  rx.online.display=false;
  rx.observe(w,0);
  w.elapsed=5;
  rx.observe(w,0);
  assert.ok(rx.lastSweep);
  rx.online.receiver=false;
  rx.observe(w,0);
  assert.equal(rx.history.length,0);
  assert.equal(rx.rays.length,0);
  rx.online.receiver=true;
  rx.observe(w,0);
  assert.equal(rx.history.length,1);
  assert.equal(rx.lastSweep,undefined);
});

test("velocity reversals across the forward seam trigger warnings without any simulated funnel",()=>{
  const w=new Weather(),rx=new Receiver();
  w.sample=(_,x,y)=>({type:"Rain",mm:10,surface:{east:0,forward:y>450 && y<550 ? Math.sign(x)*60 : 0}});
  for(let n=0;n<50;n++){
    w.elapsed=n/10;
    rx.observe(w,0);
  }
  assert.equal(rx.warning(0),"");
  w.elapsed=5;
  rx.observe(w,0);
  assert.match(rx.warning(0),/Tornado warning · 500 m/);
  assert.ok(rx.rays[0].velocity[9]>0 && rx.rays.at(-1).velocity[9]<0);
  w.sample=()=>({type:"Clear",mm:0,surface:{east:0,forward:0}});
  for(let n=51;n<120;n++){
    w.elapsed=n/10;
    rx.observe(w,0);
  }
  assert.equal(rx.warning(0),"");
});

test("straight winds, dry rotation and the blind sector cannot produce a warning",()=>{
  for(const kind of ["straight","dry","blind"]){
    const w=new Weather(),rx=new Receiver();
    w.sample=(_,x,y)=>({type:"Rain",mm:kind==="dry"?0:10,
      surface:{east:kind==="straight"?180:0,forward:kind==="straight"?0:
        (kind==="blind" && y>0?0:Math.sign(x)*70)}});
    for(let n=0;n<=110;n++){
      w.elapsed=n/10;
      rx.observe(w,0);
    }
    assert.equal(rx.warning(0),"",kind);
  }
});

test("seeded tornado warns from live returns, loses detection on outage and requires a rescan",()=>{
  const w=new Weather(),rx=new Receiver();
  w.seed=w.stormSeed=123;
  w.trigger("Tornado",0,0);
  for(let n=0;n<320;n++){
    w.step(.1,1,1,14,0);
    rx.observe(w,0);
  }
  assert.ok(rx.rotation);
  assert.doesNotMatch(rx.forecast.summary,/Tornado watch/);
  assert.ok(w.local.nearest<1500);
  rx.online.scanner=false;
  rx.observe(w,0);
  assert.equal(rx.warning(0),"");
  assert.doesNotMatch(w.warning,/Tornado|Funnel|Touchdown/);
  rx.online.scanner=true;
  rx.observe(w,0);
  assert.equal(rx.warning(0),"");
});

test("mast pickup records contacts once, misses outages and expires old positions",()=>{
  const w=new Weather(), rx=new Receiver();
  const observe=()=>rx.observe(w,1800);
  observe();
  w.strikeAt(100,-100,1000);
  observe();
  observe();
  assert.deepEqual(rx.strikes,[{x:180,y:1980,time:0}]);
  w.visibleStrike={...w.strike,target:"Cloud"};
  observe();
  rx.online.radio=false;
  w.strikeAt(10,0,1000);
  observe();
  rx.online.radio=true;
  observe();
  assert.equal(rx.strikes.length,1);
  rx.online.scanner=false;
  w.visibleStrike={...w.strike,x:12};
  observe();
  assert.equal(rx.strikes.length,2);
  w.elapsed=15;
  observe();
  assert.equal(rx.strikes.length,0);
});
