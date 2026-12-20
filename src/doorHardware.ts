import * as T from "three";
import { knobGesture } from "./knob.ts";
import type { CabDoors } from "./doors.ts";

type Door = CabDoors["leaves"][number];
const stops = ["Locked","Manual","Auto"] as const;
const step = Math.PI/3;
const angle = (door:Door) => (stops.indexOf(door.mode)-1)*step;

function escutcheon() {
  const canvas = document.createElement("canvas");
  canvas.width=canvas.height=512;
  const c=canvas.getContext("2d")!;
  c.fillStyle="#172529";
  c.fillRect(0,0,512,512);
  c.font="bold 34px sans-serif";
  c.textAlign="center";
  ["LOCK","MAN","AUTO"].forEach((text,i)=>{
    const a=(i-1)*step;
    c.fillStyle=["#ff9877","#9ddcff","#83efba"][i];
    c.fillText(text,256+Math.sin(a)*191,267-Math.cos(a)*191);
    c.save();
    c.translate(256,256);
    c.rotate(a);
    c.fillRect(-5,-160,10,28);
    c.restore();
  });
  for (const x of [117,395]) {
    c.fillStyle="#abb2a6";
    c.beginPath();
    c.arc(x,396,12,0,Math.PI*2);
    c.fill();
    c.fillStyle="#273134";
    c.fillRect(x-9,394,18,4);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map});
}

export function doorHardware(doors:CabDoors, panels:T.Group[]) {
  const plate = escutcheon();
  const steel = new T.MeshLambertMaterial({color:0x53636a});
  const index = new T.MeshBasicMaterial({color:0xfff1b0});
  const hardware = doors.leaves.map((door,i)=>{
    const panel = panels[i], jamb = panel.parent!;
    const lock = new T.Group(), pull = new T.Group();
    lock.name=door.name+" deadbolt";
    pull.name=door.name+" pull";
    jamb.add(lock,pull);
    const brass = new T.MeshLambertMaterial({color:0xe4ac51});
    const grip = new T.MeshLambertMaterial({color:0xe5b865});
    const mount = new T.Mesh(new T.BoxGeometry(.29,.034,.30),steel);
    mount.position.set(0,-.018,-.103);
    pull.add(mount);
    const thumbturn = new T.Group();
    thumbturn.name="thumbturn";
    lock.add(thumbturn);
    function part(parent:T.Group, geometry:T.BufferGeometry, material:T.Material,x:number,y:number,z:number) {
      const mesh=new T.Mesh(geometry,material);
      mesh.position.set(x,y,z);
      parent.add(mesh);
    }
    part(lock,new T.CylinderGeometry(.196,.204,.034,48),brass,0,-.012,0);
    part(lock,new T.CircleGeometry(.186,48).rotateX(-Math.PI/2),plate,0,.006,0);
    part(lock,new T.CylinderGeometry(.099,.107,.023,40),steel,0,.018,0);
    for (const side of [-1,1]) {
      part(pull,new T.CylinderGeometry(.03,.03,.09,12),steel,side*.108,.045,0);
    }
    part(thumbturn,new T.CylinderGeometry(.086,.094,.025,40),brass,0,.043,0);
    // Rounded thumb grip with a single enamel stripe pointing at the detent.
    part(thumbturn,new T.BoxGeometry(.046,.066,.134),brass,0,.084,0);
    for (const end of [-1,1])
      part(thumbturn,new T.CylinderGeometry(.023,.023,.066,16),brass,0,.084,end*.067);
    part(thumbturn,new T.BoxGeometry(.014,.003,.057),index,0,.118,-.052);
    part(pull,new T.CylinderGeometry(.028,.028,.26,16).rotateZ(Math.PI/2),grip,0,.09,0);
    pull.children.at(-1)!.name="grip";
    // Give the space inside the handle the same hit area as the metal.
    part(pull,new T.BoxGeometry(.29,.115,.13),new T.MeshBasicMaterial({visible:false}),0,.054,0);
    return {door,lock,pull,panel,thumbturn,brass,grip,mount};
  });
  type Hardware = typeof hardware[number];
  type Target = {item:Hardware; bolt:boolean};
  function place(p:{x:number;z:number;deck:number},eyes:boolean,overview:boolean,drag?:Target) {
    for (const {door,lock,pull,thumbturn,panel,mount} of hardware) {
      lock.visible=pull.visible=!overview && p.deck===door.deck && Math.hypot(door.x-p.x,door.z-p.z)<3;
      if (!lock.visible) continue;
      panel.updateWorldMatrix(true,true);
      mount.visible=!eyes;
      const scale=lock.parent!.parent!.scale.y;
      const face=(door.axis==="x" ? door.x-p.x : p.z-door.z)<0 ? -1 : 1;
      // The fixed selector remains available when the leaf is pocketed.
      lock.position.set(0,eyes ? 1.38 : 1.62+.02/scale,eyes ? face*.083 : 0);
      // Stop the pull at the jamb so a fully open leaf can be retrieved.
      const x=door.slide*Math.min(.4,door.open-.32);
      pull.position.set(x,eyes ? .64 : 1.62+.02/scale,eyes ? face*.06 : .27);
      if (drag?.item.thumbturn!==thumbturn) thumbturn.rotation.y=-angle(door);
      for (const group of [lock,pull]) {
        group.scale.y=1/scale;
        group.rotation.set(eyes ? Math.PI/2 : 0,eyes && face<0 ? Math.PI : 0,0,"YXZ");
        group.updateWorldMatrix(true,true);
      }
    }
  }
  function target(hit:T.Intersection|undefined, reachable:(door:Door)=>boolean): Target|undefined {
    if (!hit) return;
    for (let node:T.Object3D|null=hit.object;node;node=node.parent) {
      const item=hardware.find(h=>node===h.lock || node===h.pull || node===h.panel);
      if (!item) continue;
      if (!reachable(item.door)) return;
      const bolt=node===item.lock;
      if (!bolt && item.door.mode!=="Manual") return;
      return {item,bolt};
    }
  }
  function focus(t?:Target) {
    for (const item of hardware) {
      item.brass.emissive.setHex(t?.item===item && t.bolt ? 0x73552b : 0);
      item.grip.emissive.setHex(t?.item===item && !t.bolt ? 0x806335 : 0);
    }
  }
  function press(t:Target) {
    const {door}=t.item;
    if (!t.bolt) return door.toggleManual();
    door.setMode(stops[(stops.indexOf(door.mode)+1)%stops.length]);
  }
  function twist(t:Target,camera:T.Camera,canvas:HTMLCanvasElement,e:PointerEvent,aimed:boolean) {
    const {lock,thumbturn,door}=t.item;
    const center=lock.localToWorld(new T.Vector3(0,.1,0));
    const gesture=knobGesture(center,camera,canvas,e,aimed,angle(door),-step,step);
    return {
      move(event:PointerEvent) {
        const value=gesture.move(event);
        if (value!==undefined) thumbturn.rotation.y=-value;
        return gesture.moved;
      },
      commit() {
        door.setMode(stops[Math.round(gesture.angle/step)+1]);
      },
    };
  }
  return {place,target,focus,press,twist};
}
