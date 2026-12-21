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
  assert.equal(keys.status().name,"Cockpit");
  const names=new Set();
  for (const d of doors.leaves) {
    names.add(keys.status().name);
    keys.select.press();
  }
  assert.deepEqual(names,new Set(doors.leaves.map(d=>d.name)));
  const dial=keys.select.rotary;
  dial.turn(dial.max);
  assert.equal(keys.status().name,doors.leaves.at(-1).name);
  dial.turn(dial.min);
  const port=doors.leaves[0];
  keys.mode.press();
  assert.equal(port.mode,"Locked");
  keys.manual.press();
  assert.equal(port.manualOpen,false);
  const mode=keys.mode.rotary;
  mode.turn(0);
  assert.equal(keys.status().mode,"Manual");
  assert.equal(port.mode,"Locked");
  mode.commit(false);
  assert.equal(keys.status().mode,"Locked");
  keys.mode.press();
  keys.manual.press();
  assert.equal(port.manualOpen,true);
  mode.turn(mode.max);
  mode.commit(true);
  assert.equal(port.mode,"Auto");
  assert.equal(port.manualOpen,false);
  keys.manual.press();
  assert.equal(port.mode,"Auto");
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
  let aim = false, armed = false, captured = true, canInteract = true;
  const ui = cabControls(walker,j,cockpit,camera,canvas,()=>false,
    new Set(),()=>"",()=>aim,{canvas:element(),sound:{}},false,()=>aim && captured,()=>canInteract,()=>armed);
  const door = walker.doors.leaves[2];
  function click(x,z=-9.046,y=.802,events=["pointerdown","pointerup","click"],pointerType="mouse") {
    cockpit.root.updateMatrixWorld(true);
    const point = new T.Vector3(x,y,z);
    if (aim) camera.lookAt(point);
    camera.updateMatrixWorld();
    point.project(camera);
    for (const type of events) {
      const event = Object.assign(new Event(type,{cancelable:true}),{button:0,pointerType,
        pointerId:1,clientX:aim ? 0 : (point.x+1)*500,clientY:aim ? 0 : (1-point.y)*350});
      canvas.dispatchEvent(event);
    }
  }
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  for (const unit of cockpit.overhead.children) unit.rotation.x=-1.05;
  ui.update(false);
  // The cockpit and patio doors are both in reach. Only the targeted
  // deadbolt should change, even when the other door is closer.
  Object.assign(walker.p,{x:.12,z:-8.1});
  cockpit.walls.update(walker.doors,false);
  ui.update(false);
  const bolt = cockpit.root.getObjectByName("Cockpit deadbolt");
  const knob = bolt.getObjectByName("thumbturn");
  const brass = knob.children[0].material;
  const display = bolt.getObjectByName("mode window");
  assert.equal(display.parent,bolt);
  assert.equal(display.material.name,"Auto");
  assert.equal(knob.children[0].geometry.parameters.radiusBottom,.094);
  for (const mesh of bolt.children)
    if (mesh.isMesh && mesh.material.visible)
      assert.ok((mesh.geometry.parameters.radiusBottom ?? 0)<=.107);
  const leaf = cockpit.walls.leaves[2];
  assert.equal(cockpit.root.getObjectByName("Cockpit pull"),undefined);
  const turn = Math.PI/3;
  assert.equal(knob.rotation.y,-turn);
  click(0,-7.7,.59,["pointermove"]);
  ui.update(false);
  assert.ok(brass.emissive.getHex());
  assert.equal(ui.focusedDoor,door);
  const outline=bolt.getObjectByName("door selection");
  assert.ok(outline instanceof T.Box3Helper && outline.visible);
  assert.equal(outline.material.color.getHex(),0xfff191);
  assert.ok(outline.box.containsPoint(new T.Vector3(0,.121,0)));
  assert.ok(outline.box.max.x<.14);
  armed=true;
  ui.update(false);
  assert.ok(outline.visible && outline.parent===bolt);
  click(0,-7.7,.59);
  assert.equal(door.mode,"Auto");
  assert.ok(ui.useFocusedControl());
  assert.equal(door.mode,"Locked");
  door.setMode("Auto");
  armed=false;
  for (const mode of ["Locked","Manual","Auto"]) {
    assert.ok(ui.useFocusedControl());
    ui.update(false);
    assert.equal(door.mode,mode);
    assert.equal(display.material.name,mode);
    assert.equal(walker.doors.leaves[1].mode,"Auto");
  }
  canvas.dispatchEvent(new Event("pointerleave"));
  ui.update(false);
  assert.equal(ui.useFocusedControl(),false);
  assert.equal(outline.visible,false);
  assert.equal(brass.emissive.getHex(),0);
  click(0,-7.7,.59);
  assert.equal(door.mode,"Locked");
  ui.update(false);
  assert.equal(knob.rotation.y,turn);
  click(.3,-7.5,.45,["pointermove"]);
  ui.update(false);
  assert.ok(leaf.finish.emissive.getHex());
  assert.equal(ui.onDeadbolt,false);
  click(.3,-7.5,.45);
  assert.equal(door.mode,"Locked");
  assert.equal(door.manualOpen,false);
  // Begin at the left stop and trace a clockwise arc toward twelve o'clock.
  function arc(a,events,type="mouse") {
    click(.12*Math.sin(a),-7.7-.12*Math.cos(a),.59,events,type);
  }
  arc(-turn,["pointerdown"]);
  arc(-turn/2,["pointermove"]);
  ui.update(false);
  assert.ok(knob.rotation.y>0 && knob.rotation.y<turn);
  assert.equal(door.mode,"Locked");
  arc(0,["pointermove"]);
  ui.update(false);
  assert.equal(display.material.name,"Manual");
  assert.equal(door.mode,"Locked");
  arc(0,["pointercancel"]);
  ui.update(false);
  assert.equal(knob.rotation.y,turn);
  assert.equal(display.material.name,"Locked");
  for (const type of ["mouse","touch"]) {
    door.setMode("Locked");
    ui.update(false);
    arc(-turn,["pointerdown"],type);
    arc(-turn/2,["pointermove"],type);
    arc(0,["pointermove","pointerup","click"],type);
    assert.equal(door.mode,"Manual");
    ui.update(false);
    assert.equal(Math.abs(knob.rotation.y),0);
  }
  click(.3,-7.5,.45,["pointermove"]);
  ui.update(false);
  assert.equal(ui.focusedDoor,door);
  assert.ok(ui.useFocusedControl());
  assert.ok(door.manualOpen);
  const frame = outline.parent;
  const fixedBox = outline.box.clone();
  const worldBox = () => {
    frame.updateWorldMatrix(true,false);
    return outline.box.clone().applyMatrix4(frame.matrixWorld);
  };
  const closed = worldBox();
  for (const dt of [.08,1]) {
    walker.doors.step(walker.p,0,0,dt);
    cockpit.walls.update(walker.doors,false);
    ui.update(false);
    assert.ok(door.open>0);
    assert.equal(ui.focusedDoor,door);
    assert.ok(outline.visible && outline.parent===frame);
    assert.ok(outline.box.equals(fixedBox) && worldBox().equals(closed));
  }
  assert.equal(door.open,1);
  click(.3,-7.5,.45,["pointerdown","pointerup","click"],"touch");
  walker.doors.step(walker.p,0,0,1);
  assert.equal(door.open,0);
  assert.equal(door.manualOpen,false);
  aim = true;
  camera.position.set(.12,1.35,-8.1);
  cockpit.walls.update(walker.doors,true);
  ui.update(false);
  // Equipped shotgun uses the center reticle even with a free mouse.
  armed=true;
  camera.lookAt(0,1.38,-7.683);
  for (const locked of [true,false]) {
    captured=locked;
    ui.update(false);
    assert.equal(ui.focusedDoor,door);
    assert.equal(ui.onDeadbolt,true);
    assert.ok(outline.visible && outline.parent===bolt);
    assert.ok(brass.emissive.getHex());
    click(0,-7.683,1.38);
    assert.equal(ui.twisting,false);
    assert.equal(door.mode,"Manual");
    for (const mode of ["Auto","Locked","Manual"]) {
      assert.ok(ui.useFocusedControl());
      assert.equal(door.mode,mode);
      ui.update(false);
    }
  }
  canInteract=false;
  ui.update(false);
  assert.equal(ui.useFocusedControl(),false);
  assert.equal(outline.visible,false);
  assert.equal(brass.emissive.getHex(),0);
  canInteract=true;
  camera.lookAt(0,.65,-7.5);
  ui.update(false);
  assert.equal(ui.focusedDoor,door);
  assert.ok(outline.visible && outline.parent===frame);
  assert.ok(outline.box.max.x-outline.box.min.x>1);
  click(0,-7.5,.65);
  assert.equal(door.manualOpen,false);
  assert.ok(ui.useFocusedControl());
  assert.equal(door.manualOpen,true);
  assert.ok(ui.useFocusedControl());
  assert.equal(door.manualOpen,false);
  armed=false;
  captured=true;
  // Locked-cursor drags use relative motion and suppress the following click.
  document.pointerLockElement=canvas;
  click(0,-7.683,1.38,["pointerdown"]);
  assert.equal(ui.twisting,true);
  for (let i=0;i<11;i++)
    canvas.dispatchEvent(Object.assign(new Event("pointermove"),{pointerId:1,movementX:3,movementY:0}));
  click(0,-7.683,1.38,["pointerup","click"]);
  assert.equal(ui.twisting,false);
  assert.equal(door.mode,"Auto");
  document.pointerLockElement=null;
  door.setMode("Manual");
  camera.lookAt(0,.65,-7.5);
  ui.update(false);
  assert.ok(leaf.finish.emissive.getHex());
  const firstPersonBox=worldBox();
  click(0,-7.5,.65);
  assert.ok(door.manualOpen);
  walker.doors.step(walker.p,0,0,1);
  assert.equal(door.open,1);
  cockpit.walls.update(walker.doors,true);
  ui.update(false);
  assert.equal(ui.focusedDoor,door);
  assert.ok(outline.visible && outline.parent===frame && worldBox().equals(firstPersonBox));
  walker.p.z=-6.8;
  camera.position.z=-6.8;
  cockpit.walls.update(walker.doors,true);
  ui.update(false);
  camera.lookAt(-.48,.85,-7.39);
  ui.update(false);
  assert.equal(ui.focusedDoor,door);
  assert.ok(leaf.edge.material.emissive.getHex());
  assert.ok(ui.useFocusedControl());
  assert.equal(door.manualOpen,false);
  assert.equal(door.mode,"Manual");
  click(0,-7.417,1.38);
  assert.equal(door.mode,"Auto");
  click(-.48,-7.39,.64);
  assert.equal(door.mode,"Auto");
  assert.equal(door.manualOpen,false);
  for (const d of walker.doors.leaves) {
    const dx = d.axis==="x" ? -.7 : 0;
    const dz = d.axis==="z" ? .7 : 0;
    Object.assign(walker.p,{deck:d.deck,x:d.x+dx,z:d.z+dz});
    camera.position.set(walker.p.x,elevation(d.deck)+1.35,walker.p.z);
    ui.update(false);
    const x = d.x+(dx ? -.083 : 0);
    const z = d.z+(dz ? .083 : 0);
    click(x,z,elevation(d.deck)+1.38);
    assert.equal(d.mode,"Locked",d.name);
    d.setMode("Manual");
    d.toggleManual();
    walker.doors.step(walker.p,0,0,1);

    for (const firstPerson of [true,false]) {
      aim=firstPerson;
      cockpit.walls.update(walker.doors,firstPerson);
      if (firstPerson) {
        camera.lookAt(d.x,elevation(d.deck)+.9,d.z);
      } else {
        camera.position.set(d.x,elevation(d.deck)+5,d.z+2);
        camera.lookAt(d.x,elevation(d.deck),d.z);
        ui.update(false);
        click(d.x,d.z,elevation(d.deck)+.45,["pointermove"]);
      }
      ui.update(false);
      armed=true;
      ui.update(false);
      assert.ok(outline.visible && outline.parent.name===d.name+" doorway");
      assert.ok(outline.box.equals(fixedBox));
      assert.equal(ui.focusedDoor?.name,d.name);
      assert.equal(ui.onDeadbolt,false);
      assert.ok(ui.useFocusedControl());
      assert.equal(d.manualOpen,false,d.name);
      armed=false;
      d.toggleManual();
    }
    d.setMode("Auto");
    walker.doors.step(walker.p,0,0,1);
    cockpit.walls.update(walker.doors,true);
    aim=true;
  }
  walker.p.deck=0;
  aim=false;
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  Object.assign(walker.p,{x:-3,z:-8.2});
  cockpit.walls.update(walker.doors,false);
  ui.update(false);
  click(0,-7.7,.59);
  assert.equal(door.mode,"Auto");
  click(-1.115);
  assert.equal(door.mode,"Auto");
  click(-3.34,-9.017);
  assert.equal(ui.view.headlights,"On");
  armed=true;
  click(-3.34,-9.017,.78,["pointermove"]);
  ui.update(false);
  let outlined;
  cockpit.root.traverseVisible(node=>{ if(node instanceof T.Box3Helper) outlined=node; });
  assert.ok(outlined);
  assert.ok(ui.useFocusedControl());
  assert.equal(ui.view.headlights,"Off");
  aim=true;
  camera.position.set(-3,1.55,-8.2);
  click(-2.66,-9.017,.786,["pointermove"]);
  ui.update(false);
  assert.equal(outlined.visible,false);
  assert.equal(ui.useFocusedControl(),false);
  click(-3.115,-9.017,.786,["pointermove"]);
  ui.update(false);
  const before=ui.view.cabLight;
  assert.ok(ui.useFocusedControl());
  assert.equal(ui.view.cabLight,!before);
  armed=aim=false;
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  click(-3.115,-9.017,.786,["pointerdown","pointerup","click"],"touch");
  assert.equal(j.lights.cab,"Red");
  assert.ok(ui.view.cabLight);
  click(-2.885,-9.017,.786,["pointermove"]);
  ui.update(false);
  assert.equal(ui.useFocusedControl(),false);
  walker.p.x=-1.45;
  click(-2.31,-8.971);
  assert.equal(j.autopilot,false);
  armed=true;
  click(-1.72,-9.395,.79,["pointermove"]);
  ui.update(false);
  assert.ok(ui.useFocusedControl());
  armed=false;
  assert.ok(j.stepsRequestedUp);
  j.stairLift=1;
  click(-2.31,-8.971);
  assert.ok(j.autopilot);
  click(-1.69,-8.971);
  assert.equal(j.autopilot,false);
  click(-2.345,-9.378,.828);
  assert.equal(j.cruise,4.9);
  aim=armed=true;
  camera.position.set(-1.55,1.55,-8.2);
  click(-2.345,-9.378,.828,["pointermove"]);
  ui.update(false);
  assert.ok(ui.useFocusedControl());
  assert.equal(j.cruise,4.8);
  aim=armed=false;
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  for (const type of ["mouse","touch"]) {
    j.cruise=5;
    click(-2.345,-9.378,.828,["pointerdown"],type);
    assert.ok(ui.twisting);
    click(-2.57,-9.378,.828,["pointermove"],type);
    assert.ok(j.cruise<5);
    const setting=j.cruise;
    click(-2.57,-9.378,.828,["pointerup","click"],type);
    assert.equal(ui.twisting,false);
    assert.equal(j.cruise,setting);
  }
  // The switches must not obscure their legends from either camera.
  cockpit.root.updateMatrixWorld(true);
  const legends=[];
  cockpit.root.traverse(mesh=>{
    if (mesh.geometry?.parameters?.width===.211 && mesh.geometry.parameters.height===.067)
      legends.push(mesh);
  });
  assert.equal(legends.length,10);
  for (const face of legends) {
    const x=Math.round(face.getWorldPosition(new T.Vector3()).x);
    for (const eye of [new T.Vector3(x,1.24,-8.02),new T.Vector3(-1.5,5.081,-6.3035)]) {
      for (const y of [-.022,.022]) {
        const aim=face.localToWorld(new T.Vector3(0,y,0));
        const ray=new T.Raycaster(eye,aim.sub(eye).normalize());
        const hit=ray.intersectObject(cockpit.root).find(h=>h.object.isMesh && h.object.visible);
        assert.ok(hit?.object===face,"visible legend at "+face.parent.parent.position.toArray());
      }
    }
  }
  const screen=cockpit.root.getObjectByName("Survivor display");
  for (const eye of [new T.Vector3(-2,1.24,-8.02),new T.Vector3(-1,1.35,-8.2),new T.Vector3(-1.5,5,-6.3)]) {
    for (const x of [-.29,.16]) for (const y of [-.12,.11]) {
      const point=screen.localToWorld(new T.Vector3(x,y,0));
      const ray=new T.Raycaster(eye,point.sub(eye).normalize());
      const hit=ray.intersectObject(cockpit.root).find(h=>h.object.isMesh && h.object.visible);
      assert.ok(hit?.object===screen,"visible Survivor readout at "+eye.toArray());
    }
  }
  walker.p.x=-1;
  click(-1.115);
  assert.equal(cockpit.survivor.status().name,"Engineering");
  click(-1.115,-9.029,.828,["pointerdown"],"touch");
  assert.ok(ui.twisting);
  click(-1.115,-9.029,.828,["pointercancel"],"touch");
  for(let i=1;i<walker.doors.leaves.length;i++) click(-1.115);
  assert.equal(cockpit.survivor.status().name,"Cockpit");
  click(-.885);
  assert.equal(door.mode,"Locked");
  aim = true;
  for (const unit of cockpit.overhead.children) unit.rotation.x=.15;
  camera.position.set(-1,1.35,-8.2);
  armed=true;
  click(-.885,-9.029,.828,["pointermove"]);
  ui.update(false);
  assert.ok(ui.useFocusedControl());
  assert.equal(door.mode,"Manual");
  armed=false;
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
