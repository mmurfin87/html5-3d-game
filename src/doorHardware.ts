import * as T from "three";
import { knobGesture } from "./knob.ts";
import type { cab } from "./model.ts";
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

export function doorHardware(doors:CabDoors, leaves:ReturnType<typeof cab>["walls"]["leaves"]) {
  const plate = escutcheon();
  const steel = new T.MeshLambertMaterial({color:0x53636a});
  const index = new T.MeshBasicMaterial({color:0xfff1b0});
  const hardware = doors.leaves.map((door,i)=>{
    const {panel,finish,glass,edge} = leaves[i];
    const lock = new T.Group();
    lock.name=door.name+" deadbolt";
    panel.parent!.add(lock);
    const brass = new T.MeshLambertMaterial({color:0xe4ac51});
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
    part(thumbturn,new T.CylinderGeometry(.086,.094,.025,40),brass,0,.043,0);
    // Rounded thumb grip with a single enamel stripe pointing at the detent.
    part(thumbturn,new T.BoxGeometry(.046,.066,.134),brass,0,.084,0);
    for (const end of [-1,1])
      part(thumbturn,new T.CylinderGeometry(.023,.023,.066,16),brass,0,.084,end*.067);
    part(thumbturn,new T.BoxGeometry(.014,.003,.057),index,0,.118,-.052);
    return {door,lock,panel,thumbturn,brass,finish,glass,edge};
  });
  type Hardware = typeof hardware[number];
  type Target = {item:Hardware; bolt:boolean};
  function place(p:{x:number;z:number;deck:number},eyes:boolean,overview:boolean,drag?:Target) {
    for (const {door,lock,thumbturn,panel} of hardware) {
      lock.visible=!overview && p.deck===door.deck && Math.hypot(door.x-p.x,door.z-p.z)<3;
      if (!lock.visible) continue;
      panel.updateWorldMatrix(true,true);
      const scale=lock.parent!.parent!.scale.y;
      const face=(door.axis==="x" ? door.x-p.x : p.z-door.z)<0 ? -1 : 1;
      // Offset the overhead dial to leave the sliding surface exposed.
      lock.position.set(0,eyes ? 1.38 : 1.73+.04/scale,eyes ? face*.083 : -.20);
      if (drag?.item.thumbturn!==thumbturn) thumbturn.rotation.y=-angle(door);
      lock.scale.y=1/scale;
      lock.rotation.set(eyes ? Math.PI/2 : 0,eyes && face<0 ? Math.PI : 0,0,"YXZ");
      lock.updateWorldMatrix(true,true);
    }
  }
  function target(hit:T.Intersection|undefined, reachable:(door:Door)=>boolean): Target|undefined {
    if (!hit) return;
    for (let node:T.Object3D|null=hit.object;node;node=node.parent) {
      const item=hardware.find(h=>node===h.lock || node===h.panel);
      if (!item) continue;
      if (!reachable(item.door)) return;
      const bolt=node===item.lock;
      return {item,bolt};
    }
  }
  function focus(t?:Target) {
    for (const item of hardware) {
      item.brass.emissive.setHex(t?.item===item && t.bolt ? 0x73552b : 0);
      const tint = t?.item===item && !t.bolt ? 0x685632 : 0;
      item.glass.material.opacity = tint ? .44 : .23;
      item.finish.emissive.setHex(tint);
      item.edge.material.emissive.setHex(tint);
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
