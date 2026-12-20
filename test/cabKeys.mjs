import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {securityKeys} from "../src/cabKeys.ts";
import {CabDoors} from "../src/doors.ts";
import {Walker} from "../src/ship.ts";
import {Journey} from "../src/power.ts";
import {cabControls} from "../src/cabControls.ts";
import {cab} from "../src/model.ts";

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
  const ui = cabControls(walker,j,cockpit.root,cockpit.stick,camera,canvas,()=>false,
    new Set(),()=>"",()=>aim,{canvas:element(),sound:{}},false,()=>aim,()=>true);
  const door = walker.doors.leaves[2];
  function click(x,z=-9.046) {
    cockpit.root.updateMatrixWorld(true);
    const point = new T.Vector3(x,.802,z);
    if (aim) camera.lookAt(point);
    camera.updateMatrixWorld();
    point.project(camera);
    for (const type of ["pointerdown","pointerup","click"]) {
      const event = Object.assign(new Event(type,{cancelable:true}),{button:0,pointerType:"mouse",
        pointerId:1,clientX:aim ? 0 : (point.x+1)*500,clientY:aim ? 0 : (1-point.y)*350});
      canvas.dispatchEvent(event);
    }
  }
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  for (const unit of cockpit.overhead.children) unit.rotation.x=-1.05;
  ui.update(false);
  walker.p.x=-3;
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
