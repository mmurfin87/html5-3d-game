import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {securityKeys} from "../src/cabKeys.ts";
import {CabDoors} from "../src/doors.ts";
import {Walker} from "../src/ship.ts";
import {Journey} from "../src/power.ts";
import {cabControls} from "../src/cabControls.ts";
import {cab,elevation} from "../src/model.ts";

test("security keys share every leaf with the popup and respect locks", () => {
  const doors = new CabDoors();
  const keys = securityKeys(doors);
  assert.match(keys.status.label(),/^Cockpit/);
  const names = new Set();
  for (const d of doors.leaves) {
    names.add(keys.status.label().split("\n")[0]);
    keys.next.press();
  }
  assert.deepEqual(names,new Set(doors.leaves.map(d => d.name)));
  keys.previous.press();
  const patio = doors.leaves[1];
  patio.setMode("Locked");
  keys.manual.press();
  assert.equal(patio.mode,"Locked");
  assert.equal(patio.manualOpen,false);
  keys.auto.press();
  keys.manual.press();
  assert.equal(patio.mode,"Manual");
  assert.equal(patio.manualOpen,true);
  assert.equal(keys.manual.label(),"CLOSE");
  keys.manual.press();
  assert.equal(patio.manualOpen,false);
  keys.lock.press();
  assert.equal(patio.mode,"Locked");
  keys.auto.press();
  assert.equal(patio.mode,"Auto");
});

test("real cockpit geometry routes overhead, mouse-look and seated clicks", async t => {
  const ctx = new Proxy({}, {get:(_,name)=>name==="measureText" ? ()=>({width:20}) : ()=>{}});
  function element() {
    return Object.assign(new EventTarget(), {
      closest:()=>element(),style:{}, classList:{toggle(){}}, append(){}, add(){}, setAttribute(){},
      getContext:()=>ctx, querySelector:()=>element(), querySelectorAll:()=>[],
      getBoundingClientRect:()=>({left:0,top:0,width:1000,height:700}),
      setPointerCapture(){}, hasPointerCapture:()=>false,
    });
  }
  globalThis.document = {...element(),body:element(),createElement:element,getElementById:element,
    querySelector:s=>s==="dialog[open]" ? null : element()};
  globalThis.window = element();
  globalThis.Option = class {};
  t.after(()=>{ delete globalThis.document; delete globalThis.window; delete globalThis.Option; });
  const cockpit = cab();
  const walker = new Walker({deck:0,x:-1,z:-8.2});
  const j = new Journey();
  const camera = new T.PerspectiveCamera(44,10/7,.06,260);
  const canvas = element();
  let aim = false;
  const ui = cabControls(walker,j,cockpit,camera,canvas,()=>false,
    new Set(),()=>"",()=>aim,{canvas:element(),sound:{}},false,()=>aim,()=>true);
  const door = walker.doors.leaves[2];
  function click(x,z=-9.046,y=.802,events=["pointerdown","pointerup","click"]) {
    cockpit.root.updateMatrixWorld(true);
    const point = new T.Vector3(x,y,z);
    if (aim) camera.lookAt(point);
    camera.updateMatrixWorld();
    point.project(camera);
    for (const type of events) {
      const event = Object.assign(new Event(type,{cancelable:true}),{button:0,pointerType:"mouse",
        pointerId:1,clientX:aim ? 0 : (point.x+1)*500,clientY:aim ? 0 : (1-point.y)*350});
      canvas.dispatchEvent(event);
    }
  }
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  for (const unit of cockpit.overhead.children) unit.rotation.x=-1.05;
  ui.update(false);
  // The cockpit and patio doors are both in reach. Only the targeted
  // rail should change, even when the other door is closer.
  Object.assign(walker.p,{x:.12,z:-8.1});
  cockpit.walls.update(walker.doors,false);
  ui.update(false);
  const bolt = cockpit.root.getObjectByName("Cockpit deadbolt");
  const slider = bolt.getObjectByName("slider");
  const brass = slider.children[0].material;
  const pull = cockpit.root.getObjectByName("Cockpit pull");
  assert.equal(slider.position.x,.21);
  click(-.21,-7.55,.441,["pointermove"]);
  ui.update(false);
  assert.ok(brass.emissive.getHex());
  canvas.dispatchEvent(new Event("pointerleave"));
  ui.update(false);
  assert.equal(brass.emissive.getHex(),0);
  click(-.21,-7.55,.441);
  assert.equal(door.mode,"Locked");
  ui.update(false);
  assert.equal(slider.position.x,-.21);
  click(.32,-7.28,.52);
  assert.equal(door.mode,"Locked");
  assert.equal(door.manualOpen,false);
  assert.equal(walker.doors.leaves[1].mode,"Auto");
  click(-.21,-7.462,.595,["pointerdown"]);
  click(.21,-7.462,.50,["pointermove","pointercancel"]);
  ui.update(false);
  assert.equal(slider.position.x,-.21);
  assert.equal(door.mode,"Locked");
  // Drag the thumb to the center detent. The ensuing click must not fire twice.
  click(-.21,-7.462,.595,["pointerdown"]);
  click(0,-7.462,.50,["pointermove","pointerup","click"]);
  assert.equal(door.mode,"Manual");
  ui.update(false);
  assert.equal(slider.position.x,0);
  click(.32,-7.28,.53);
  assert.ok(door.manualOpen);
  click(.32,-7.28,.53);
  assert.equal(door.manualOpen,false);
  aim = true;
  camera.position.set(.12,1.35,-8.1);
  cockpit.walls.update(walker.doors,true);
  ui.update(false);
  camera.lookAt(0,.65,-7.5);
  ui.update(false);
  assert.ok(pull.getObjectByName("grip").material.emissive.getHex());
  click(0,-7.5,.65);
  assert.ok(door.manualOpen);
  walker.doors.step(walker.p,0,0,1);
  assert.equal(door.open,1);
  walker.p.z=-6.8;
  camera.position.z=-6.8;
  cockpit.walls.update(walker.doors,true);
  ui.update(false);
  click(-.40,-7.35,.64);
  assert.equal(door.manualOpen,false);
  assert.equal(door.mode,"Manual");
  click(.21,-7.417,1.53);
  assert.equal(door.mode,"Auto");
  click(-.40,-7.35,.64);
  assert.equal(door.mode,"Auto");
  assert.equal(door.manualOpen,false);
  for (const d of walker.doors.leaves) {
    const dx = d.axis==="x" ? -.7 : 0;
    const dz = d.axis==="z" ? .7 : 0;
    Object.assign(walker.p,{deck:d.deck,x:d.x+dx,z:d.z+dz});
    camera.position.set(walker.p.x,elevation(d.deck)+1.35,walker.p.z);
    ui.update(false);
    const x = d.x+(dx ? -.083 : -.21);
    const z = d.z+(dz ? .083 : -.21);
    click(x,z,elevation(d.deck)+1.53);
    assert.equal(d.mode,"Locked",d.name);
    d.setMode("Auto");
  }
  walker.p.deck=0;
  aim=false;
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  Object.assign(walker.p,{x:-3,z:-8.2});
  cockpit.walls.update(walker.doors,false);
  ui.update(false);
  click(-.21,-7.55,.441);
  assert.equal(door.mode,"Auto");
  click(-1.115);
  assert.equal(door.mode,"Auto");
  click(-3.34,-9.017);
  assert.equal(ui.view.headlights,"On");
  click(-2.885,-9.017);
  assert.ok(walker.doors.windows[0]);
  walker.p.x=-1.45;
  click(-2.31,-8.971);
  assert.equal(j.autopilot,false);
  click(-2,-9.395);
  assert.ok(j.stepsRequestedUp);
  j.stairLift=1;
  click(-2.31,-8.971);
  assert.ok(j.autopilot);
  click(-1.69,-8.971);
  assert.equal(j.autopilot,false);
  click(-2.288,-9.395);
  assert.equal(j.cruise,4.9);
  walker.p.x=-1;
  click(-1.115);
  assert.equal(door.mode,"Locked");
  aim = true;
  for (const unit of cockpit.overhead.children) unit.rotation.x=.15;
  camera.position.set(-1,1.35,-8.2);
  click(-.885);
  assert.equal(door.mode,"Auto");
  click(-.66);
  assert.equal(door.manualOpen,true);
  aim = false;
  walker.p.x=-1.45;
  ui.use("seat");
  assert.ok(ui.seated);
  camera.position.set(-2,1.24,-8.02);
  camera.lookAt(-1,.8,-9.1);
  click(-.66);
  assert.equal(door.manualOpen,false);
  const deployed = j.requested;
  click(-1.34);
  assert.equal(j.requested,!deployed);
});
