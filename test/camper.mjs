import {test} from "node:test";
import assert from "node:assert/strict";
import {camperVan, isVan, levelCount, setLayout, tile, fitsFloor, Walker} from "../src/ship.ts";
import {editable, validateLayout} from "../src/layout.ts";
import {capture,decode} from "../src/saves.ts";
import {Journey} from "../src/power.ts";
import {Weather} from "../src/weather.ts";
import {floor} from "../src/dogRoutes.ts";

test("the camper has one editable living space, a permanent cab and no truck decks",()=>{
  const plan = camperVan();
  validateLayout(plan);
  assert.equal(levelCount(plan),1);
  assert.equal(tile(0,0,-8,plan),"cab");
  assert.equal(tile(0,-3,-3,plan),"bed");
  assert.equal(editable(0,-3,-3,plan),true);
  for(const [deck,x,z] of [[0,1,-6],[0,-4,-6],[0,0,-1],[1,0,-6],[-1,0,-8],[0,-5,-8]]){
    assert.equal(editable(deck,x,z,plan),false);
    assert.equal(tile(deck,x,z,plan),"void");
    assert.throws(()=>validateLayout({...plan,[[deck,x,z].join()]:"floor"}));
  }
  assert.throws(()=>validateLayout({...plan,levels:"2"}));
  assert.throws(()=>validateLayout({...plan,"0,-1,-5":"void"}));
  assert.equal(isVan({}),false);
});

test("camper interior and cab navigation survive a journey save",()=>{
  const plan={...camperVan(),"0,-3,-7":"plant"};
  const walker=new Walker({deck:0,x:0,z:-7});
  try {
    setLayout(plan);
    assert.ok(fitsFloor(walker.p));
    const routes=floor(walker.doors);
    assert.ok(routes.nodes.some(p=>p.z===-8));
    assert.ok(routes.nodes.some(p=>p.z===-2));
    const settings={overview:false,fast:false,run:false,seated:false,channel:1,
      headlights:"Auto",cabLight:false,yaw:0,pitch:-0.19};
    const saved=JSON.stringify(capture(new Journey(),walker,new Weather(),settings));
    setLayout({});
    assert.deepEqual(decode(saved).layout,plan);
  } finally {setLayout({});}
});
