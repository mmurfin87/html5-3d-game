import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Journey } from "../src/power.ts";
import { climatePlant } from "../src/thermostats.ts";
import { rise } from "../src/model.ts";
import { Structure, Walker, homeship } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";
import { Vehicle } from "../src/vehicle.ts";
import { hands } from "./support/hands.mjs";

const structure = new Structure(homeship());

test("wall thermostats expose each zone in both views and keep diagnostics on the LCD",t=>{
  const ctx=new Proxy({},{get:()=>()=>{}});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  globalThis.window=new EventTarget();
  t.after(()=>{delete globalThis.document;delete globalThis.window;});
  const j=new Journey(structure, new Clock());
  const player={x:0,z:0,deck:0}, walker=new Walker(player,new Vehicle(structure));
  const plant=climatePlant(j,hands(walker,undefined,undefined,undefined,j).send);
  const levels=[0,1,2].map(()=>new T.Group());
  const vent=plant.root.getObjectByName("indicator");
  const color=()=>{
    plant.update(levels,false);
    return vent.material.color.getHex();
  };
  const roomControl=j.controls.Engineering;
  roomControl.vent=false;
  assert.equal(color(),0xffa359);
  j.toggleBreaker("hvac");
  assert.equal(color(),0);
  roomControl.vent=true;
  assert.equal(color(),0);
  j.toggleBreaker("hvac");
  assert.equal(color(),0x76ffbf);
  const canvas=Object.assign(new EventTarget(),{
    getBoundingClientRect:()=>({width:1000,height:700,left:0,top:0}),setPointerCapture(){}
  });
  const camera=new T.PerspectiveCamera(45,10/7,.05,100);
  let room,aim,armed,opened;
  const ui=plant.bind(canvas,camera,player,()=>room,()=>aim,()=>armed,r=>opened=r);
  function pointer(type,point,dx=0) {
    const p=point.clone().project(camera);
    canvas.dispatchEvent(Object.assign(new Event(type),{button:0,pointerId:1,pointerType:"touch",
      clientX:500*(1+p.x)+dx,clientY:350*(1-p.y)}));
  }
  for(const [name,deck,z] of [["Engineering",-1,-9.21],["Cab",0,-7.65],["Storage",0,-7.36],
    ["Habitat",1,-7.36],["Greenhouse",2,-7.36]]) {
    room=name;
    const x=room==="Engineering"?-1.6:room==="Cab"?-1:-2, y=deck*rise+1.19, side=room==="Cab"?-1:1;
    Object.assign(player,{x,z:z+side,deck});
    const c=j.controls[room];
    for(const overhead of [false,true]) {
      plant.update(levels,false,overhead?room:undefined,player);
      aim=armed=!overhead;
      camera.position.set(x,y+(overhead?4:.16),z+(overhead?1.5:side));
      for(const [part,u,v,d] of [["TEMP",.215,.096,.094],["MODE",.351,.096,.094],
        ["VENT",.347,-.09,.068],["",-.135,0,.024]]) {
        // Overhead, every panel faces the camera and leans out from its top edge.
        const drop=.23-v, sin=Math.sin(.65), cos=Math.cos(.65);
        const point=overhead?new T.Vector3(x+u,y+.23-drop*cos+d*sin,z+.041+drop*sin+d*cos)
          :new T.Vector3(x+side*u,y+v,z+side*(.041+d));
        camera.lookAt(point);
        camera.updateMatrixWorld();
        assert.equal(plant.target(camera,room,player)?.name,part,name+" "+part+" "+overhead);
        const before={...c};
        opened=undefined;
        if(aim) {
          assert.ok(ui.refresh());
          assert.ok(ui.use());
        } else {
          pointer("pointerdown",point);
          if(part==="TEMP")pointer("pointermove",point,160);
          pointer("pointerup",point);
          assert.equal(ui.twisting,false);
        }
        if(part==="TEMP")assert.equal(c.target,aim?before.target+1:30);
        if(part==="MODE")assert.notEqual(c.mode,before.mode);
        if(part==="VENT")assert.equal(c.vent,!before.vent);
        if(!part)assert.equal(opened,room);
      }
      assert.equal(plant.target(camera,room,{x:x+5,z}),undefined);
      // Out of reach, the panel returns to its upright place on the wall.
      plant.update(levels,false,room,{x:x+5,z});
      const lcd=plant.root.children.flatMap(g=>g.children).flatMap(g=>g.children)
        .filter(m=>m.geometry?.type==="PlaneGeometry")
        .find(m=>m.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(x,y,z))<.3);
      assert.ok(lcd.getWorldDirection(new T.Vector3()).distanceTo(new T.Vector3(0,0,side))<1e-6);
    }
  }
});
