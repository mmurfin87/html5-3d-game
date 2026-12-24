import {security} from "../src/security.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {Walker, Structure, homeship } from "../src/ship.ts";
import {Journey} from "../src/power.ts";
import {cabItems} from "../src/furniture.ts";
import {cabControls} from "../src/cabControls.ts";
import {cab,elevation} from "../src/model.ts";
import { stepDoors } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";
import { hands } from "./support/hands.mjs";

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
  const walker = new Walker({deck:0,x:-1,z:-8.2}, new Vehicle(structure));
  const j = new Journey(structure, new Clock());
  const camera = new T.PerspectiveCamera(44,10/7,.06,260);
  const canvas = element();
  let aim = false, armed = false, captured = true, canInteract = true;
  const sound={volume:80,muted:false,auto:true,squelch:30};
  const {me,send} = hands(walker,undefined,undefined,undefined,j);
  const ui = cabControls(walker,me,send,j,cockpit,camera,canvas,()=>false,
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
  // Every door opens and closes with a press, from both views and with either
  // pointer. The outline stays on the frame while the leaf slides.
  const rest=()=>stepDoors(walker.doors, {deck:9,x:0,z:0},0,0,5);
  const tap=["pointerdown","pointerup","click"];
  walker.doors.setAuto(false);
  for(const d of walker.doors.leaves) for(const firstPerson of [true,false]) for(const type of ["mouse","touch"]) {
    const note=[d.name,firstPerson,type].join();
    const y=elevation(d.deck), at=firstPerson ? .9 : .45;
    Object.assign(walker.p,{deck:d.deck,x:d.x-(d.axis==="x"?1:0),z:d.z+(d.axis==="z"?1:0)});
    aim=firstPerson;
    if(firstPerson) camera.position.set(walker.p.x,y+1.35,walker.p.z);
    else {
      camera.position.set(d.x,y+5,d.z+2);
      camera.lookAt(d.x,y,d.z);
    }
    cockpit.walls.update(walker.doors,firstPerson);
    ui.update(false);
    click(d.x,d.z,y+at,["pointermove"]);
    ui.update(false);
    assert.equal(ui.focusedDoor,d,note);
    const outline=cockpit.walls.leaves[walker.doors.leaves.indexOf(d)].panel.parent.getObjectByName("door selection");
    assert.ok(outline?.visible,note);
    click(d.x,d.z,y+at,tap,type);
    rest();
    assert.equal(d.open,1,note);
    assert.equal(walker.doors.leaves.filter(o=>o.open).length,1);
    cockpit.walls.update(walker.doors,firstPerson);
    ui.update(false);
    assert.equal(ui.focusedDoor,d,note);
    click(d.x,d.z,y+at,tap,type);
    rest();
    assert.equal(d.open,0,note);
    // E works on the outlined door, even with the shotgun out.
    armed=true;
    ui.update(false);
    click(d.x,d.z,y+at,tap,"mouse");
    assert.ok(!d.manualOpen);
    assert.ok(ui.useFocusedControl());
    assert.ok(d.manualOpen);
    armed=false;
    d.press();
    rest();
  }
  // Out of reach, a press says what to do instead of nothing.
  aim=true;
  Object.assign(walker.p,{deck:0,x:0,z:-5.7});
  camera.position.set(0,1.35,-5.7);
  cockpit.walls.update(walker.doors,true);
  ui.update(false);
  click(0,-7.5,.9);
  rest();
  assert.equal(door.open,0);
  assert.equal(notice.textContent,"Move closer to the door");
  // An automatic door still answers a press, then shuts itself.
  walker.doors.setAuto(true);
  walker.p.z=camera.position.z=-6.5;
  ui.update(false);
  click(0,-7.5,.9);
  stepDoors(walker.doors, walker.p,0,0,1);
  assert.equal(door.open,1);
  rest();
  assert.equal(door.open,0);
  walker.p.deck=0;
  aim=false;
  camera.position.set(-1.5,5.081,-6.3035);
  camera.lookAt(-1.5,.44,-8.42);
  Object.assign(walker.p,{x:-3,z:-8.2});
  cockpit.walls.update(walker.doors,false);
  ui.update(false);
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
  Object.assign(j,{requested:false,extension:0});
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
  // With the panels out, PILOT and SOLAR blink. Answering with SOLAR leaves only its lamp blinking.
  const wingLamps=ms=>{
    const m=t.mock.method(performance,"now",()=>ms);
    ui.update(false);
    m.mock.restore();
    return [cabItems.nav.x-.31,cabItems.solar.x-.34].map(x=>{
      const group=cockpit.root.children.find(g=>g.position?.y===.746 && Math.abs(g.position.x-x)<.01);
      let color;
      group.traverse(m=>{if(m.geometry?.parameters?.width===.074 && m.geometry.parameters.height===.003)color=m.material.emissive.getHex();});
      return color;
    });
  };
  Object.assign(j,{requested:true,extension:1});
  assert.deepEqual(wingLamps(0),[0x76ffbf,0x76ffbf]);
  assert.deepEqual(wingLamps(350),[0,0]);
  j.command("solar");
  assert.deepEqual(wingLamps(0),[0x76ffbf,0xffa359]);
  assert.deepEqual(wingLamps(350),[0x76ffbf,0]);
  j.extension=0;
  assert.deepEqual(wingLamps(350),[0x76ffbf,0xffa359]);
  Object.assign(j,{requested:true,extension:1});
  j.command("nav");
  assert.deepEqual(wingLamps(350),[0xffa359,0x76ffbf]);
  Object.assign(j,{requested:false,extension:0});
  j.command("nav");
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
  assert.equal(legends.length,9);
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
  // AUTO DOORS and LOCKDOWN each do one thing however often they are pressed,
  // and exactly one of them glows.
  const glows=()=>{
    ui.update(false);
    return [-1.05,-.76].map(x=>{
      let glow;
      cockpit.root.children.find(g=>g.position?.y===.746 && Math.abs(g.position.x-x)<.01)
        .traverse(m=>{if(m.geometry?.parameters?.radiusTop===.043)glow=m.material.emissive.getHex()>0;});
      return glow;
    });
  };
  for(let i=0;i<2;i++) {
    click(-.76);
    assert.ok(allManualClosed());
    assert.deepEqual(glows(),[false,true]);
    assert.ok(cockpit.survivor.status().locked);
  }
  for(let i=0;i<2;i++) {
    click(-1.05);
    assert.ok(walker.doors.auto && doors.every(d=>d.mode==="Auto"));
    assert.deepEqual(glows(),[true,false]);
  }
  doors[0].secured="Auto";
  assert.deepEqual(glows(),[false,true],"a crew lockdown shows too");
  doors[0].secured=undefined;
  walker.doors.setAuto(false);
  door.press();
  door.open=1;
  click(-.76);
  assert.ok(allManualClosed());
  assert.equal(walker.doors.auto,false);
  assert.ok(cockpit.survivor.status().open>0);
  door.press();
  assert.ok(door.manualOpen);
  click(-.76);
  assert.ok(allManualClosed());
  walker.doors.setAuto(true);
  aim = true;
  for (const unit of cockpit.overhead.children) unit.rotation.x=.15;
  camera.position.set(-1,1.35,-8.2);
  armed=true;
  click(-.76,-9.029,.805,["pointermove"]);
  ui.update(false);
  assert.ok(ui.useFocusedControl());
  assert.ok(allManualClosed());
  armed=false;
  walker.doors.setAuto(true);
  aim = false;
  walker.p.x=-1.45;
  walker.vehicle.seats.take("driver", "p2");
  ui.use("seat");
  assert.ok(!ui.seated, "someone else is driving");
  walker.vehicle.seats.leave("driver", "p2");
  ui.use("seat");
  assert.ok(ui.seated);
  assert.equal(walker.vehicle.seats.occupant("driver"), "p1");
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
  const monitorLights=()=>monitor.receivers.map(r=>r.monitor.getObjectByName("indicator").material.color.getHex());
  assert.ok(monitorLights().every(Boolean));
  j.lightning("PTZ camera");
  ui.update(false);
  assert.deepEqual(monitorLights(),[0,0]);
  j.resetBreaker("cameras");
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
