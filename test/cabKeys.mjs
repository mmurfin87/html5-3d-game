import {security} from "../src/security.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {Walker, Structure, homeship } from "../src/ship.ts";
import {Journey} from "../src/power.ts";
import {cabControls} from "../src/cabControls.ts";
import {cab,elevation} from "../src/model.ts";

const structure = new Structure(homeship());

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
  const mode=Object.assign(element(),{value:"rain",selectedOptions:[{text:"Precipitation"}]});
  const range=Object.assign(element(),{value:"6000",selectedOptions:[{text:"6 km"}]});
  let changes=0,clears=0;
  for(const input of [mode,range])input.addEventListener("change",()=>changes++);
  const notice=element();
  t.mock.timers.enable({apis:["setTimeout"]});
  const controls={controlNotice:notice,radarMode:mode,radarRange:range,radarClear:{click:()=>clears++}};
  const dialog=Object.assign(element(),{showModal(){this.open=true;},close(){this.open=false;}});
  globalThis.document = {...element(),body:element(),createElement:element,getElementById:id=>controls[id]??element(),
    querySelector:s=>s==="dialog[open]" ? null : s.startsWith("dialog") ? dialog : element()};
  globalThis.window = element();
  globalThis.Option = class {};
  t.after(()=>{ delete globalThis.document; delete globalThis.window; delete globalThis.Option; });
  const cockpit = cab();
  const monitor=security(cockpit.overhead, structure,()=>undefined);
  let opened=0;
  controls.cameras={click:()=>opened++};
  const walker = new Walker({deck:0,x:-1,z:-8.2}, structure);
  const j = new Journey(structure);
  const camera = new T.PerspectiveCamera(44,10/7,.06,260);
  const canvas = element();
  let aim = false, armed = false, captured = true, canInteract = true;
  const sound={volume:80,muted:false,auto:true,squelch:30};
  const ui = cabControls(walker,j,cockpit,camera,canvas,()=>false,
    new Set(),()=>"",()=>aim,{canvas:element(),sound},false,()=>aim && captured,()=>canInteract,()=>armed,monitor);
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
  function checkPanelShortcuts() {
    for(const key of ["r","p"]) {
      const event=Object.assign(new Event("keydown",{cancelable:true}),{key,code:"Key"+key.toUpperCase()});
      window.dispatchEvent(event);
      assert.ok(!event.defaultPrevented);
      assert.ok(!dialog.open);
    }
  }
  walker.p.x=-2;
  armed=true;
  checkPanelShortcuts();
  armed=false;
  const radar=cockpit.barometer;
  function pointRadar(name,events,type="mouse") {
    const node=radar.getObjectByName(name);
    const local=name.startsWith("radar.") ? new T.Vector3(0,-.013,.02) : new T.Vector3();
    const p=node.localToWorld(local);
    click(p.x,p.z,p.y,events,type);
    return node;
  }
  walker.p.x=-2.23;
  const toggle=pointRadar("radar.MODE",["pointermove"]);
  ui.update(false);
  assert.ok(toggle.children.some(child=>child instanceof T.Box3Helper && child.visible));
  pointRadar("radar.MODE");
  assert.equal(mode.value,"wind");
  pointRadar("radar.RANGE",["pointerdown","pointerup","click"],"touch");
  assert.equal(range.value,"1500");
  assert.equal(changes,2);
  for(const [name,id] of [["radar.RADAR","scanner"],["radar.DISPLAY","display"],
    ...["probe","humidity","pressure","speed","vane"].map(id=>["weather."+id,id])]){
    pointRadar(name);
    assert.equal(j.switches[id],false,name);
    ui.update(false);
    const handle=radar.getObjectByName(name).getObjectByName("rocker");
    const indicator=handle.getObjectByName("indicator");
    assert.equal(indicator.material.color.getHex(),0xffa359);
    const circuit=id==="scanner"?"radar":"weather";
    j.toggleBreaker(circuit);
    ui.update(false);
    assert.equal(indicator.material.color.getHex(),0);
    assert.ok(handle.rotation.y<0);
    j.toggleBreaker(circuit);
    ui.update(false);
    assert.equal(indicator.material.color.getHex(),0xffa359);
    pointRadar(name);
    assert.equal(j.switches[id],true,name);
    ui.update(false);
    assert.ok(handle.rotation.y>0);
    assert.equal(indicator.material.color.getHex(),0x76ffbf);
  }
  ui.update(false);
  const paddle=toggle.getObjectByName("toggle");
  const rangeToggle=radar.getObjectByName("radar.RANGE");
  const width=rangeToggle.position.x-toggle.position.x+toggle.children[0].geometry.parameters.width;
  assert.ok(Math.abs(width-.166)<1e-6);
  assert.ok(paddle.rotation.x>0);
  mode.value="rain";
  ui.update(false);
  assert.ok(paddle.rotation.x<0);
  aim=armed=true;
  camera.position.set(-2.23,1.35,-8.2);
  for(const unit of cockpit.overhead.children)unit.rotation.x=.15;
  for(const name of ["radar.MODE","radar.RANGE","radar.silence","cab.warningLamp"]) {
    pointRadar(name,["pointermove"]);
    ui.update(false);
    assert.ok(ui.useFocusedControl(),name);
  }
  assert.equal(mode.value,"wind");
  assert.equal(range.value,"6000");
  assert.equal(clears,2);
  assert.equal(changes,4);
  aim=armed=false;
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  for(const unit of cockpit.overhead.children)unit.rotation.x=-1.05;
  const {volume,tuning}=cockpit.radioDials;
  function knobPoint(dial) {
    return dial.mount.localToWorld(new T.Vector3(0,0,.042));
  }
  function pointDial(dial,events,type="mouse") {
    const p=knobPoint(dial);
    click(p.x,p.z,p.y,events,type);
  }
  walker.p.x=-1.68;
  for(const [dial,initial,final] of [[volume,80,0],[tuning,1,10]]) {
    const value=()=>dial===volume?sound.volume:ui.channel;
    assert.equal(value(),initial);
    pointDial(dial,["pointermove"]);
    ui.update(false);
    assert.ok(dial.mount.children.some(c=>c instanceof T.Box3Helper && c.visible));
    const start=dial.grip.rotation.z;
    pointDial(dial,["pointerdown"],"touch");
    assert.ok(ui.twisting);
    const p=knobPoint(dial).project(camera);
    canvas.dispatchEvent(Object.assign(new Event("pointermove"),{pointerType:"touch",pointerId:1,
      clientX:(1+p.x)*500+(dial===volume?-200:200),clientY:(1-p.y)*350}));
    pointDial(dial,["pointerup","click"],"touch");
    ui.update(false);
    assert.equal(ui.twisting,false);
    assert.equal(value(),final);
    assert.notEqual(dial.grip.rotation.z,start);
  }
  pointDial(tuning);
  assert.equal(ui.channel,1);
  pointDial(volume);
  assert.equal(sound.volume,5);
  aim=armed=true;
  for(const unit of cockpit.overhead.children) unit.rotation.x=.15;
  camera.position.set(-1.68,1.35,-8.2);
  for(const dial of [volume,tuning]) {
    pointDial(dial,["pointermove"]);
    ui.update(false);
    assert.ok(ui.useFocusedControl());
  }
  assert.equal(ui.channel,2);
  assert.equal(sound.volume,10);
  armed=false;
  document.pointerLockElement=canvas;
  pointDial(volume,["pointerdown"]);
  assert.ok(ui.twisting);
  canvas.dispatchEvent(Object.assign(new Event("pointermove"),{pointerId:1,movementX:200,movementY:0}));
  pointDial(volume,["pointerup","click"]);
  assert.equal(sound.volume,100);
  document.pointerLockElement=null;
  aim=false;
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  for(const unit of cockpit.overhead.children) unit.rotation.x=-1.05;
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
  const turn = Math.PI/6;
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
  assert.equal(door.mode,"Manual");
  door.setMode("Auto");
  armed=false;
  for (const mode of ["Manual","Auto"]) {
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
  assert.equal(door.mode,"Manual");
  ui.update(false);
  assert.equal(knob.rotation.y,turn);
  click(.3,-7.5,.45,["pointermove"]);
  ui.update(false);
  assert.ok(leaf.finish.emissive.getHex());
  assert.equal(ui.onDeadbolt,false);
  click(.3,-7.5,.45);
  assert.ok(door.manualOpen);
  click(.3,-7.5,.45);
  assert.equal(door.manualOpen,false);
  // Begin at the left stop and trace a clockwise arc to the right stop.
  function arc(a,events,type="mouse") {
    click(.12*Math.sin(a),-7.7-.12*Math.cos(a),.59,events,type);
  }
  arc(-turn,["pointerdown"]);
  arc(-turn/2,["pointermove"]);
  ui.update(false);
  assert.ok(knob.rotation.y>0 && knob.rotation.y<turn);
  assert.equal(door.mode,"Manual");
  arc(turn,["pointermove"]);
  ui.update(false);
  assert.equal(display.material.name,"Auto");
  assert.equal(door.mode,"Manual");
  arc(turn,["pointercancel"]);
  ui.update(false);
  assert.equal(knob.rotation.y,turn);
  assert.equal(display.material.name,"Manual");
  for (const type of ["mouse","touch"]) {
    door.setMode("Manual");
    ui.update(false);
    arc(-turn,["pointerdown"],type);
    arc(-turn/2,["pointermove"],type);
    arc(turn,["pointermove","pointerup","click"],type);
    assert.equal(door.mode,"Auto");
    ui.update(false);
    assert.equal(knob.rotation.y,-turn);
  }
  door.setMode("Manual");
  arc(-turn,["pointerdown"],"touch");
  arc(-turn*.8,["pointermove","pointerup"],"touch");
  assert.equal(door.mode,"Auto");
  door.setMode("Manual");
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
    for (const mode of ["Auto","Manual"]) {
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
    assert.equal(d.mode,"Manual",d.name);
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
  // Engaging PILOT with the steps down blinks both lamps until they are up.
  const lamps=()=>{
    const colors=[[-2.31,.204],[-1.72,-.22]].map(([x])=>{
      const group=cockpit.root.children.find(g=>g.position?.y===.746 && Math.abs(g.position.x-x)<.01);
      let color;
      group.traverse(m=>{if(m.geometry?.parameters?.width===.074 && m.geometry.parameters.height===.003)color=m.material.emissive.getHex();});
      return color;
    });
    return colors;
  };
  const now=t.mock.method(performance,"now",()=>0);
  const at=ms=>{now.mock.mockImplementation(()=>ms);ui.update(false);return lamps();};
  const lit=700*10, dark=lit+350, mint=0x76ffbf, amber=0xffa359;
  assert.deepEqual(at(dark),[amber,amber]);
  click(-2.31,-8.971);
  assert.ok(j.pilotWaiting);
  assert.deepEqual(at(lit),[mint,amber]);
  assert.deepEqual(at(dark),[0,0]);
  assert.deepEqual(at(lit+700),[mint,amber]);
  // Without drive power PILOT is dark, refuses and says why.
  j.toggleBreaker("traction");
  assert.deepEqual(at(lit),[0,amber]);
  click(-2.31,-8.971);
  assert.equal(j.autopilot,false);
  assert.equal(notice.textContent,"No drive power · Check Engineering");
  assert.equal(notice.hidden,false);
  t.mock.timers.tick(2600);
  assert.ok(notice.hidden);
  assert.deepEqual(at(lit),[0,amber]);
  j.toggleBreaker("traction");
  assert.deepEqual(at(dark),[amber,amber]);
  // Taps survive a rolling finger and a second one, but not a drag.
  function touch(id,steps) {
    cockpit.root.updateMatrixWorld(true);
    const p=new T.Vector3(-2.31,.802,-8.971).project(camera);
    for(const [type,dx] of steps)
      canvas.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{button:0,pointerType:"touch",
        pointerId:id,clientX:(1+p.x)*500+dx,clientY:(1-p.y)*350}));
  }
  touch(1,[["pointerdown",0],["pointermove",10],["pointerup",10]]);
  assert.ok(j.autopilot);
  touch(1,[["pointerdown",0],["pointermove",10],["pointerup",10],["click",10]]);
  assert.equal(j.autopilot,false,"a following click does not press twice");
  touch(1,[["pointerdown",0],["pointermove",30],["pointermove",0],["pointerup",0],["click",0]]);
  assert.equal(j.autopilot,false);
  touch(1,[["pointerdown",300]]);
  touch(2,[["pointerdown",0],["pointerup",0]]);
  assert.ok(j.autopilot);
  touch(1,[["pointercancel",300]]);
  const under=ui.tapAt({clientX:0,clientY:0});
  assert.equal(under,undefined);
  now.mock.restore();
  armed=true;
  click(-1.72,-9.395,.79,["pointermove"]);
  ui.update(false);
  assert.ok(ui.useFocusedControl());
  armed=false;
  assert.ok(j.stepsRequestedUp);
  j.stairLift=1;
  assert.ok(j.autopilot && !j.pilotWaiting);
  const [steady]=[0,350].map(ms=>{const m=t.mock.method(performance,"now",()=>ms);ui.update(false);m.mock.restore();return lamps();});
  assert.deepEqual(steady,[0x76ffbf,0x76ffbf]);
  assert.deepEqual(lamps(),steady);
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
  assert.equal(legends.length,8);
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
  const doors=walker.doors.leaves;
  const allManualClosed=()=>doors.every(d=>d.mode==="Manual" && !d.manualOpen);
  door.setMode("Manual");
  door.toggleManual();
  door.open=1;
  click(-.76);
  assert.ok(allManualClosed());
  assert.equal(cockpit.survivor.status().manual,doors.length);
  assert.ok(cockpit.survivor.status().open>0);
  door.toggleManual();
  assert.ok(door.manualOpen);
  click(-.76);
  assert.ok(allManualClosed());
  walker.doors.setAll("Auto");
  aim = true;
  for (const unit of cockpit.overhead.children) unit.rotation.x=.15;
  camera.position.set(-1,1.35,-8.2);
  armed=true;
  click(-.76,-9.029,.805,["pointermove"]);
  ui.update(false);
  assert.ok(ui.useFocusedControl());
  assert.ok(allManualClosed());
  armed=false;
  walker.doors.setAll("Auto");
  aim = false;
  walker.p.x=-1.45;
  ui.use("seat");
  assert.ok(ui.seated);
  camera.position.set(-2,1.24,-8.02);
  for(const node of [monitor.receivers[0].screen,monitor.receivers[0].dial]) {
    const point=node.getWorldPosition(new T.Vector3());
    camera.lookAt(point);
    click(point.x,point.z,point.y);
  }
  assert.equal(opened,1);
  assert.equal(monitor.receivers[0].dial.rotation.z,Math.PI/4);
  const [left,right]=monitor.receivers;
  for(const unit of [left,right]){
    const rocker=unit.monitor.getObjectByName("rocker");
    const p=rocker.getWorldPosition(new T.Vector3());
    camera.lookAt(p);
    click(p.x,p.z,p.y);
    assert.equal(unit.powered,false);
    ui.update(false);
    const light=rocker.getObjectByName("indicator");
    assert.equal(light.material.color.getHex(),0xffa359);
    assert.equal((unit===left?right:left).powered,true);
    click(p.x,p.z,p.y);
    assert.equal(unit.powered,true);
    ui.update(false);
    assert.equal(light.material.color.getHex(),0x76ffbf);
    const other=unit===left?right:left;
    const before=other.mode;
    for(const {name,face} of unit.legends){
      const point=face.getWorldPosition(new T.Vector3());
      camera.lookAt(point);
      click(point.x,point.z,point.y);
      assert.equal(unit.mode,name);
      assert.equal(other.mode,before);
      assert.equal(Math.sign(unit.lever.rotation.x),["Stay","Tour","Motion"].indexOf(name)-1);
    }
    const tip=unit.lever.children[1].getWorldPosition(new T.Vector3());
    camera.lookAt(tip);
    click(tip.x,tip.z,tip.y);
    assert.equal(unit.mode,"Stay");
  }
  camera.lookAt(-1,.8,-9.1);
  click(-.76,-9.029,.805,["pointerdown","pointerup","click"],"touch");
  assert.ok(allManualClosed());
  const deployed = j.requested;
  click(-1.34);
  assert.equal(j.requested,!deployed);
  camera.lookAt(tuning.mount.getWorldPosition(new T.Vector3()));
  pointDial(volume);
  assert.equal(sound.volume,95);
  pointDial(tuning);
  assert.equal(ui.channel,3);
  ui.update(false);
  const rotation=tuning.grip.rotation.z;
  const preset=tuning.mount.parent.localToWorld(new T.Vector3(-.123+5*.031,-.077,.015));
  click(preset.x,preset.z,preset.y);
  ui.update(false);
  assert.equal(ui.channel,6);
  assert.notEqual(tuning.grip.rotation.z,rotation);
  checkPanelShortcuts();
  const power=tuning.mount.parent.localToWorld(new T.Vector3(-.172,.074,.015));
  click(power.x,power.z,power.y);
  assert.equal(j.switches.radio,false);
  ui.update(false);
  const radioRocker=cockpit.overhead.getObjectByName("radio.power").getObjectByName("rocker");
  const radioLight=radioRocker.getObjectByName("indicator");
  assert.equal(radioLight.material.color.getHex(),0xffa359);
  j.lightning("Radio mast");
  ui.update(false);
  assert.equal(radioLight.material.color.getHex(),0);
  for(const r of monitor.receivers)
    assert.equal(r.monitor.getObjectByName("indicator").material.color.getHex(),0);
  j.resetBreaker("radio");
  ui.update(false);
  assert.equal(radioLight.material.color.getHex(),0xffa359);
  assert.ok(radioRocker.rotation.y<0);
  assert.equal(sound.muted,false);
  click(power.x,power.z,power.y);
  assert.equal(j.switches.radio,true);
  ui.update(false);
  assert.ok(radioRocker.rotation.y>0);
  assert.equal(radioLight.material.color.getHex(),0x76ffbf);
  const radioScreen=cockpit.overhead.getObjectByName("radio.display").getWorldPosition(new T.Vector3());
  click(radioScreen.x,radioScreen.z,radioScreen.y,["pointermove"]);
  ui.update(false);
  assert.ok(ui.useFocusedControl());
  assert.ok(dialog.open && !ui.radarOpen);
  ui.use();
  assert.ok(!dialog.open);
  camera.lookAt(radar.getWorldPosition(new T.Vector3()));
  pointRadar("radar.MODE");
  assert.equal(mode.value,"rain");
  pointRadar("radar.silence",["pointerdown","pointerup","click"],"touch");
  assert.equal(clears,3);
  pointRadar("weather.display",["pointermove"]);
  ui.update(false);
  assert.ok(ui.useFocusedControl());
  assert.ok(ui.radarOpen);
});
