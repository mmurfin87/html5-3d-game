import {test} from "node:test";
import assert from "node:assert/strict";
import {Receiver} from "../src/radar.ts";
import {Weather} from "../src/weather.ts";

function scan(velocity,side=0,truck=0){
  const w=new Weather(), rx=new Receiver();
  w.seed=123; w.refresh(14,0); w.local.surface.temperature=5;
  w.sample=(_,x,y)=>({
    type:"Rain",mm:Math.max(0,25*(1-((x-side)**2+(y-(truck?1300:1600)-velocity*w.elapsed)**2)/600**2))
  });
  for(let i=0;i<=200;i++){
    w.elapsed=i/10;
    rx.observe(w,w.elapsed*truck);
    if(i===60) assert.equal(rx.forecast.warning,"");
  }
  return {w,rx};
}

test("a storm straddling the forward bearing has a bounded arrival and crossing estimate",()=>{
  const {rx,w}=scan(-20);
  assert.match(rx.forecast.summary,/Heavy Rain · (\d+)–(\d+) s · ~\d+ s crossing/);
  const [,early,late]=rx.forecast.warning.match(/(\d+)–(\d+)/);
  assert.ok(+early<=30 && +late>=30);
  w.cells=[];
  rx.observe(w,0);
  assert.equal(rx.forecast.warning,"");
  assert.match(rx.forecast.summary,/Waiting for first sweep/);
});

test("a passing or receding echo is quiet, driving into stationary rain gives a warning",()=>{
  assert.equal(scan(20).rx.forecast.warning,"");
  assert.equal(scan(-20,1300).rx.forecast.warning,"");
  assert.match(scan(0,0,9).rx.forecast.warning,/Heavy Rain/);
});

for(const [scenario,risk] of [["Tornado","Tornado watch"],["Blizzard","Blizzard risk"],["Thunderstorm","Lightning risk"]]){
  test(scenario+" produces a watch before peak conditions",()=>{
    const w=new Weather(),rx=new Receiver();
    w.seed=w.stormSeed=123;
    w.trigger(scenario,0,0);
    for(let i=0;i<115;i++){
      w.step(.1,1,1,14,0);
      rx.observe(w,0);
    }
    assert.equal(w.warning,"");
    assert.equal(rx.forecast.warning,risk);
  });
}

test("wind trend warns before 60 km/h and clears when the wind falls",()=>{
  const w=new Weather(),rx=new Receiver();
  w.seed=123; w.refresh(14,0);
  w.local.gust=1;
  w.local.surface.forward=0;
  w.local.surface.east=24;
  rx.observe(w,0);
  w.elapsed=1;
  w.local.surface.east=42;
  rx.observe(w,0);
  assert.equal(rx.forecast.warning,"High wind");
  w.elapsed=2;
  w.local.surface.east=20;
  rx.observe(w,0);
  assert.equal(rx.forecast.warning,"");
});
