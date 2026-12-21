import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { security } from "../src/security.ts";
import { pens } from "../src/pen.ts";
import { elevation } from "../src/model.ts";

function setup(t,pack) {
  const nodes = new Map();
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, {style:{},setAttribute(){}, value:"2", options:[], showModal(){this.open=true;}});
    return nodes.get(id);
  }
  globalThis.document = {
    querySelector: element, getElementById: element,
    createElement: () => ({ getContext: () => ({fillRect(){}, fillText(){}}) })
  };
  t.after(() => {delete globalThis.document;});
  let pen = pens()[0];
  const monitor = security(new T.Group(), () => pen,pack);
  const camera = new T.PerspectiveCamera();
  camera.position.set(-2,1.24,-8.02);
  camera.lookAt(-1.4,1.4,-9.29);
  camera.updateMatrixWorld();
  const [left,right]=monitor.receivers;
  return {monitor,element,left,right,pen,refresh:(r=left)=>monitor.due(r,camera,true),remove:()=>pen=undefined};
}

test("overhead snapshots are cached but expanded video is always live",t=>{
  const {monitor,element,left,right,pen,refresh,remove}=setup(t);
  assert.equal(refresh(),true);
  assert.equal(refresh(),false);
  monitor.open();
  assert.equal(refresh(),true);
  assert.equal(refresh(),true);
  assert.equal(refresh(right),false);
  for (const name of ["Rear","Greenhouse","Chicken pen"]) {
    monitor.select(1);
    assert.equal(element("feedName").textContent,name);
    assert.equal(refresh(),true);
  }
  left.lens.updateMatrixWorld();
  for (const {x,z} of pen.cells) {
    const point = new T.Vector3(x,elevation(pen.deck),z).project(left.lens);
    assert.ok(Math.abs(point.x)<1 && Math.abs(point.y)<1);
  }
  remove();
  monitor.select(0);
  assert.equal(refresh(),false);
  assert.equal(element("noSignal").hidden,false);
  monitor.select(1);
  assert.equal(element("feedName").textContent,"Front grille");
  element("#feedRate").value="0";
  element("#feedRate").onchange();
  assert.equal(refresh(),true);
  assert.equal(refresh(),true);
});

test("tour, motion and manual selection operate independently",t=>{
  const pets=[{name:"Miso",x:0,z:2,deck:1},{name:"Scout",x:1,z:2,deck:1}];
  const {monitor,element,left,right,refresh}=setup(t,{dogs:pets,height:()=>1});
  assert.equal(left.mode,"Tour");
  assert.equal(right.mode,"Motion");
  monitor.update(left.advance);
  assert.equal(left.index,1);
  assert.equal(right.index,3);
  assert.ok(refresh(right));
  assert.ok(!refresh(right));
  monitor.activity("Scout chases Miso",0,1);
  assert.ok(refresh(right));
  assert.equal(right.lens.position.x,.5);
  assert.equal(left.index,1);
  monitor.open();
  assert.equal(element("feedName").textContent,"Miso");
  pets[0].x=1;
  assert.ok(refresh(right));
  assert.equal(right.lens.position.x,1);
  monitor.select(1);
  assert.equal(right.mode,"Stay");
  monitor.activity("Chicken fight");
  assert.equal(element("feedName").textContent,"Scout");
  element("feedMotion").onclick();
  assert.equal(element("feedName").textContent,"Chicken pen");
  element("feedLeft").onclick();
  element("feedStay").onclick();
  monitor.update(left.advance);
  assert.equal(left.index,1);
  element("feedRight").onclick();
  element("feedTour").onclick();
  monitor.update(right.advance);
  assert.equal(right.index,4);
  element("feedLeft").onclick();
  element("feedMotion").onclick();
  element("feedRight").onclick();
  monitor.activity("Scout spots a zombie",1);
  assert.equal(left.index,5);
  assert.equal(element("feedName").textContent,"Miso");
  assert.ok(!refresh(left));
  assert.ok(refresh(right));
});
