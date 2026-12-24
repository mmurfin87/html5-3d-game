import { roofCamera, tornadoTarget } from "../src/roofCamera.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { security } from "../src/security.ts";
import { Monitors } from "../src/consoles.ts";
import { pens } from "../src/pen.ts";
import { elevation } from "../src/model.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

function setup(t,pack,ptz) {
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
  let pen = pens(structure.plan)[0];
  const monitors = new Monitors(structure);
  const monitor = security(new T.Group(), structure, () => pen,pack,undefined,ptz,undefined,undefined,monitors);
  // What the world does before each frame.
  const activity=(...news)=>{monitors.activity(...news);monitor.update();};
  const wait=seconds=>{monitors.step(seconds);monitor.update();};
  const weatherAlert=target=>{monitors.warn(target?.title);monitor.weatherAlert(target);monitor.update();};
  const camera = new T.PerspectiveCamera();
  camera.position.set(-2,1.24,-8.02);
  camera.lookAt(-1.4,1.4,-9.29);
  camera.updateMatrixWorld();
  const [left,right]=monitor.receivers;
  return {activity,wait,weatherAlert,monitor,element,left,right,pen,refresh:(r=left)=>monitor.due(r,camera,true),remove:()=>pen=undefined};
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
  const {activity,wait,monitor,element,left,right,refresh}=setup(t,{dogs:pets,height:()=>1});
  assert.equal(left.mode,"Tour");
  assert.equal(right.mode,"Motion");
  wait(8);
  assert.equal(left.index,1);
  assert.equal(right.index,3);
  assert.ok(refresh(right));
  assert.ok(!refresh(right));
  activity("Scout chases Miso",0,1);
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
  activity("Chicken fight");
  assert.equal(element("feedName").textContent,"Scout");
  element("feedMotion").onclick();
  assert.equal(element("feedName").textContent,"Chicken pen");
  element("feedLeft").onclick();
  element("feedStay").onclick();
  wait(8);
  assert.equal(left.index,1);
  element("feedRight").onclick();
  element("feedTour").onclick();
  wait(8);
  assert.equal(right.index,4);
  element("feedLeft").onclick();
  element("feedMotion").onclick();
  element("feedRight").onclick();
  activity("Scout spots a zombie",1);
  assert.equal(left.index,5);
  assert.equal(element("feedName").textContent,"Miso");
  assert.ok(!refresh(left));
  assert.ok(refresh(right));
});

test("weather takes priority on Motion and follows a moving center until the warning clears",t=>{
  const roof=new T.Group();
  roof.position.y=elevation(3);
  const ptz=roofCamera(roof, structure);
  const pack={dogs:[{name:"Scout",x:0,z:1,deck:1}],height:()=>1};
  const {activity,weatherAlert,monitor,element,left,right,refresh}=setup(t,pack,ptz);
  assert.ok(refresh(right));
  const alert=tornadoTarget({x:42,y:1060},1000,{x:40,y:1050,depth:1});
  weatherAlert(alert);
  assert.equal(element("feedName").textContent,"Roof PTZ");
  assert.equal(left.index,0);
  assert.ok(refresh(right));
  weatherAlert(alert);
  assert.ok(!refresh(right));
  monitor.open();
  const centered=target=>{
    assert.ok(refresh(right));
    right.lens.updateMatrixWorld();
    const projected=target.center.clone().project(right.lens);
    assert.ok(Math.hypot(projected.x,projected.y)<1e-6);
    assert.ok(Math.abs(projected.z)<1);
  };
  centered(alert);
  const wide=right.lens.fov;
  activity("Scout spots a zombie",0);
  const distant=tornadoTarget({x:-900,y:1300},1600);
  weatherAlert(distant);
  centered(distant);
  assert.ok(right.lens.fov<wide);
  const storm={title:"Incoming storm",center:new T.Vector3(10,12,-80),radius:30};
  weatherAlert(storm);
  centered(storm);
  assert.match(element("feedEvent").textContent,/Incoming storm/);
  assert.equal(element("ptzPad").hidden,true);
  weatherAlert();
  assert.equal(element("feedName").textContent,"Scout");
  monitor.select(1);
  assert.equal(element("ptzPad").hidden,false);
  element("ptz1").onclick();
  element("ptz2").onclick();
  element("ptz5").onclick();
  assert.ok(refresh(right));
  assert.equal(right.lens.fov,32);
  const direction=right.lens.getWorldDirection(new T.Vector3());
  assert.ok(direction.x>0 && direction.y>0 && direction.z<0);
});

test("the expanded toggle mirrors the selected cab lever and leaves the other alone",t=>{
  const {monitor,element,left,right}=setup(t);
  const toggle=element("feedToggle");
  assert.equal(toggle.value,"1");
  element("feedRight").onclick();
  assert.equal(toggle.value,"2");
  toggle.value="0";
  toggle.oninput();
  assert.equal(right.mode,"Stay");
  assert.ok(right.lever.rotation.x<0);
  assert.equal(left.mode,"Tour");
  monitor.setMode(left,"Motion");
  assert.equal(toggle.value,"0");
  element("feedLeft").onclick();
  assert.equal(toggle.value,"2");
  assert.ok(left.lever.rotation.x>0);
  monitor.setMode(left,"Tour");
  assert.equal(toggle.value,"1");
  assert.equal(left.lever.rotation.x,0);
});

test("walking defers cached previews and stationary frames refresh one at a time",t=>{
  const {monitor,element,left,right}=setup(t);
  const camera=new T.PerspectiveCamera();
  camera.position.set(-2,1.24,-8.02);
  camera.lookAt(-1.4,1.4,-9.29);
  camera.updateMatrixWorld();
  assert.deepEqual(monitor.pending(camera,true,true,0),[]);
  assert.deepEqual(monitor.pending(camera,true,false,249),[]);
  assert.equal(monitor.pending(camera,true,false,250)[0],left);
  assert.equal(left.target.width,192);
  assert.equal(left.lens.far,24);
  assert.deepEqual(monitor.pending(camera,true,false,449),[]);
  assert.equal(monitor.pending(camera,true,false,450)[0],right);
  assert.deepEqual(monitor.pending(camera,true,false,650),[]);
  element("#feedRate").value="0";
  element("#feedRate").onchange();
  assert.deepEqual(monitor.pending(camera,true,true),[left]);
  assert.deepEqual(monitor.pending(camera,true,true),[right]);
  assert.equal(right.target.width,192);
  element("#feedRate").value="2";
  monitor.open();
  assert.equal(monitor.pending(camera,false,true).length,1);
  assert.equal(left.target.width,960);
  assert.equal(left.lens.far,260);
});

test("each preview brings in smaller meshes independently and reuses shadows",t=>{
  const {monitor,left,right}=setup(t);
  const scene=new T.Scene();
  const meshes=[2,.6,.2,.01].map(radius=>{
    const mesh=new T.Mesh(new T.SphereGeometry(radius));
    mesh.position.z=-10;
    scene.add(mesh);
    return mesh;
  });
  meshes[1].layers.enable(3);
  let count,shadows;
  const renderer={
    shadowMap:{autoUpdate:true},getRenderTarget:()=>null,setRenderTarget(){},
    render(scene,lens){
      count=meshes.filter(m=>m.layers.test(lens.layers)).length;
      shadows=this.shadowMap.autoUpdate;
    }
  };
  function capture(r,expected,expanded=false){
    monitor.capture(r,renderer,scene);
    assert.equal(count,expected);
    assert.equal(shadows,expanded);
    assert.equal(renderer.shadowMap.autoUpdate,true);
    assert.equal(scene.matrixWorldAutoUpdate,true);
    assert.equal(meshes[1].layers.mask,9);
    assert.ok(meshes.every(m=>m.layers.isEnabled(0)));
  }
  capture(left,1);
  capture(left,2);
  capture(right,1);
  capture(left,3);
  capture(left,3);
  monitor.select(1,left);
  capture(left,1);
  monitor.pending(new T.PerspectiveCamera(),false,false);
  capture(right,1);
  monitor.open();
  capture(left,4,true);
});

test("monitor power gates previews, expanded feeds and queued captures independently",t=>{
  const {activity,wait,monitor,element,left,right}=setup(t);
  const camera=new T.PerspectiveCamera();
  camera.position.set(-2,1.24,-8.02);
  camera.lookAt(-1.4,1.4,-9.29);
  camera.updateMatrixWorld();
  element("#feedRate").value="0";
  monitor.togglePower(left);
  assert.equal(left.video.color.getHex(),0);
  assert.equal(left.display.visible,false);
  assert.deepEqual(monitor.pending(camera,true,false),[right]);
  monitor.togglePower(right);
  activity("Motion");
  wait(30);
  assert.deepEqual(monitor.pending(camera,true,false),[]);
  monitor.open();
  assert.deepEqual(monitor.pending(camera,true,false),[]);
  assert.equal(element("noSignal").textContent,"MONITOR OFF");
  // A queued capture must return before touching renderer or scene state.
  monitor.capture(left,null,null);
  monitor.capture(right,null,null);
  element("feedPower").onclick();
  assert.deepEqual(monitor.pending(camera,true,false),[left]);
  assert.equal(left.video.color.getHex(),0xffffff);
  assert.equal(left.display.visible,true);
  monitor.focus(1);
  assert.deepEqual(monitor.pending(camera,true,false),[]);
  assert.equal(right.target.width,192);
});
