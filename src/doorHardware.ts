import * as T from "three";
import { knobGesture } from "./knob.ts";
import type { cab } from "./model.ts";
import type { CabDoors } from "./doors.ts";

type Door = CabDoors["leaves"][number];
const stops = ["Locked","Manual","Auto"] as const;
const step = Math.PI/3;
const angle = (door:Door) => (stops.indexOf(door.mode)-1)*step;

// The fixed spindle carries one enamel indication at a time. Share the
// three faces across doors, including when a remote control changes mode.
function indicator(mode:Door["mode"],label:string,color:string) {
  const canvas=document.createElement("canvas");
  canvas.width=256;
  canvas.height=112;
  const c=canvas.getContext("2d")!;
  c.fillStyle="#171711";
  c.fillRect(0,0,256,112);
  c.fillStyle=color;
  c.fillRect(7,8,242,97);
  c.fillStyle="#101b20";
  c.textAlign="center";
  c.textBaseline="middle";
  c.font="900 83px sans-serif";
  c.fillText(label,128,60,226);
  c.fillStyle="rgba(255,255,255,.26)";
  c.fillRect(7,8,242,7);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map,name:mode});
}

export function doorHardware(doors:CabDoors, leaves:ReturnType<typeof cab>["walls"]["leaves"]) {
  const faces={
    Locked:indicator("Locked","LOCK","#ff866b"),
    Manual:indicator("Manual","MAN","#91d7ff"),
    Auto:indicator("Auto","AUTO","#80e6ba"),
  };
  const lens=new T.PlaneGeometry(.106,.046).rotateX(-Math.PI/2);
  // Preserve a little room for fingers tracing an arc outside the brass.
  const touchArea=new T.CylinderGeometry(.14,.14,.1,32);
  const invisible=new T.MeshBasicMaterial({visible:false});
  // Keep selection fixed to the jamb. Only the rendered leaf and its
  // collision surface slide into the pocket.
  const opening=new T.BoxGeometry(1,1.73,.29).translate(0,.865,0);
  opening.computeBoundingBox();
  const steel = new T.MeshLambertMaterial({color:0x53636a});
  const index = new T.MeshBasicMaterial({color:0xfff1b0});
  const hardware = doors.leaves.map((door,i)=>{
    const {panel,finish,glass,edge} = leaves[i];
    const lock = new T.Group();
    lock.name=door.name+" deadbolt";
    const brass = new T.MeshLambertMaterial({color:0xe4ac51});
    const thumbturn = new T.Group();
    thumbturn.name="thumbturn";
    lock.add(thumbturn);
    function part(parent:T.Group, geometry:T.BufferGeometry, material:T.Material,x:number,y:number,z:number) {
      const mesh=new T.Mesh(geometry,material);
      mesh.position.set(x,y,z);
      parent.add(mesh);
    }
    part(lock,new T.CylinderGeometry(.099,.107,.06,40),steel,0,0,0);
    part(thumbturn,new T.CylinderGeometry(.086,.094,.025,40),brass,0,.043,0);
    // Rounded thumb grip with a single enamel stripe pointing at the detent.
    part(thumbturn,new T.BoxGeometry(.046,.066,.134),brass,0,.084,0);
    for (const end of [-1,1])
      part(thumbturn,new T.CylinderGeometry(.023,.023,.066,16),brass,0,.084,end*.067);
    part(thumbturn,new T.BoxGeometry(.014,.003,.021),index,0,.118,-.075);
    // A stationary inset keeps lettering level as the two brass ends turn.
    part(lock,new T.CylinderGeometry(.06,.063,.068,40),steel,0,.086,0);
    const display=new T.Mesh(lens,faces[door.mode]);
    display.name="mode window";
    display.position.y=.121;
    lock.add(display);
    // Measure the visible knob before adding its larger touch target.
    const lockBox=new T.Box3().setFromObject(lock);
    const doorway=new T.Mesh(opening,invisible);
    doorway.name=door.name+" doorway";
    panel.parent!.add(lock,doorway);
    part(lock,touchArea,invisible,0,.05,0);
    return {door,lock,lockBox,panel,thumbturn,display,brass,finish,glass,edge,doorway};
  });
  type Hardware = typeof hardware[number];
  type Target = {item:Hardware; bolt:boolean};
  function place(p:{x:number;z:number;deck:number},eyes:boolean,overview:boolean,reachable:(door:Door)=>boolean,drag?:Target) {
    for (const {door,lock,thumbturn,panel,display,doorway} of hardware) {
      doorway.visible=!overview && reachable(door);
      // Keep the first-person hit area behind the independently usable lock.
      doorway.scale.z=eyes ? .12/.29 : 1;
      if (doorway.visible) doorway.updateWorldMatrix(true,false);
      lock.visible=!overview && p.deck===door.deck && Math.hypot(door.x-p.x,door.z-p.z)<3;
      if (!lock.visible) continue;
      panel.updateWorldMatrix(true,true);
      const scale=lock.parent!.parent!.scale.y;
      const face=(door.axis==="x" ? door.x-p.x : p.z-door.z)<0 ? -1 : 1;
      // Offset the overhead dial to leave the sliding surface exposed.
      lock.position.set(0,eyes ? 1.38 : 1.73+.04/scale,eyes ? face*.083 : -.20);
      if (drag?.item.thumbturn!==thumbturn) thumbturn.rotation.y=-angle(door);
      const slot=Math.round(-thumbturn.rotation.y/step)+1;
      display.material=faces[stops[slot]];
      lock.scale.y=1/scale;
      lock.rotation.set(eyes ? Math.PI/2 : 0,eyes && face<0 ? Math.PI : 0,0,"YXZ");
      lock.updateWorldMatrix(true,true);
    }
  }
  function target(hit:T.Intersection|undefined, reachable:(door:Door)=>boolean): Target|undefined {
    if (!hit) return;
    for (let node:T.Object3D|null=hit.object;node;node=node.parent) {
      const item=hardware.find(h=>node===h.lock || node===h.doorway || node===h.panel);
      if (!item) continue;
      if (!reachable(item.door)) return;
      // A visible panel edge can intercept the ray in front of the fixed
      // target, but the part inside the wall must not extend the target.
      if (node===item.panel && Math.abs(item.doorway.worldToLocal(hit.point.clone()).x)>.5) return;
      const bolt=node===item.lock;
      return {item,bolt};
    }
  }
  const outline=new T.Box3Helper(new T.Box3(),0xfff191);
  outline.name="door selection";
  outline.raycast=()=>{};
  function focus(t?:Target) {
    for (const item of hardware) {
      item.brass.emissive.setHex(t?.item===item && t.bolt ? 0x73552b : 0);
      const tint = t?.item===item && !t.bolt ? 0x685632 : 0;
      item.glass.material.opacity = tint ? .44 : .23;
      item.finish.emissive.setHex(tint);
      item.edge.material.emissive.setHex(tint);
    }
    outline.visible=!!t;
    if (!t) return;
    const {lock,lockBox,doorway}=t.item;
    const parent=t.bolt ? lock : doorway;
    if (outline.parent!==parent) parent.add(outline);
    outline.box.copy(t.bolt ? lockBox : opening.boundingBox!).expandByScalar(.012);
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
