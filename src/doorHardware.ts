import * as T from "three";
import type { CabDoors } from "./doors.ts";

type Door = CabDoors["leaves"][number];
const stops = ["Locked","Manual","Auto"] as const;
const pitch = .21;
const stop = (x:number) => T.MathUtils.clamp(Math.round(x/pitch)+1,0,2);

function escutcheon() {
  const canvas = document.createElement("canvas");
  canvas.width=768;
  canvas.height=256;
  const c=canvas.getContext("2d")!;
  c.fillStyle="#83745b";
  c.fillRect(0,0,768,256);
  c.fillStyle="#202c30";
  c.fillRect(6,6,756,244);
  c.fillStyle="#080f12";
  c.fillRect(48,124,672,88);
  c.font="bold 52px sans-serif";
  c.textAlign="center";
  ["LOCK","MAN","AUTO"].forEach((text,i)=>{
    const x=384+(i-1)*224;
    c.fillStyle=["#ff9877","#9ddcff","#83efba"][i];
    c.fillText(text,x,66);
    c.fillRect(x-5,80,10,36);
  });
  for (const x of [24,744]) for (const y of [25,231]) {
    c.fillStyle="#abb2a6";
    c.beginPath();
    c.arc(x,y,11,0,Math.PI*2);
    c.fill();
    c.fillStyle="#273134";
    c.fillRect(x-8,y-2,16,4);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map});
}

export function doorHardware(doors:CabDoors, panels:T.Group[]) {
  const plate = escutcheon();
  const steel = new T.MeshLambertMaterial({color:0x53636a});
  const barrel = new T.CylinderGeometry(.032,.032,.43,20).rotateZ(Math.PI/2);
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
    const slider = new T.Group();
    slider.name="slider";
    lock.add(slider);
    function part(parent:T.Group, geometry:T.BufferGeometry, material:T.Material,x:number,y:number,z:number) {
      const mesh=new T.Mesh(geometry,material);
      mesh.position.set(x,y,z);
      parent.add(mesh);
    }
    part(lock,new T.PlaneGeometry(.72,.24).rotateX(-Math.PI/2),plate,0,0,0);
    for (const side of [-1,1]) {
      part(lock,new T.BoxGeometry(.075,.086,.098),steel,side*.305,.034,.038);
      part(pull,new T.CylinderGeometry(.03,.03,.09,12),steel,side*.108,.045,0);
    }
    part(slider,barrel,brass,0,.04,.038);
    part(slider,new T.CylinderGeometry(.026,.026,.07,16),brass,0,.09,.038);
    part(slider,new T.CylinderGeometry(.06,.053,.044,24),brass,0,.13,.038);
    part(slider,new T.CylinderGeometry(.039,.039,.005,24),steel,0,.154,.038);
    part(pull,new T.CylinderGeometry(.028,.028,.26,16).rotateZ(Math.PI/2),grip,0,.09,0);
    pull.children.at(-1)!.name="grip";
    // Give the space inside the handle the same hit area as the metal.
    part(pull,new T.BoxGeometry(.29,.115,.13),new T.MeshBasicMaterial({visible:false}),0,.054,0);
    return {door,lock,pull,panel,slider,brass,grip,mount};
  });
  type Hardware = typeof hardware[number];
  type Target = {item:Hardware; bolt:boolean; x:number};
  function place(p:{x:number;z:number;deck:number},eyes:boolean,overview:boolean,drag?:Target) {
    for (const {door,lock,pull,slider,panel,mount} of hardware) {
      lock.visible=pull.visible=!overview && p.deck===door.deck && Math.hypot(door.x-p.x,door.z-p.z)<3;
      if (!lock.visible) continue;
      panel.updateWorldMatrix(true,true);
      mount.visible=!eyes;
      const scale=lock.parent!.parent!.scale.y;
      const face=(door.axis==="x" ? door.x-p.x : p.z-door.z)<0 ? -1 : 1;
      // The fixed selector remains available when the leaf is pocketed.
      lock.position.set(0,eyes ? 1.48 : 1.62+.02/scale,eyes ? face*.083 : 0);
      // Stop the pull at the jamb so a fully open leaf can be retrieved.
      const x=door.slide*Math.min(.4,door.open-.32);
      pull.position.set(x,eyes ? .64 : 1.62+.02/scale,eyes ? face*.06 : .22);
      if (drag?.item.slider!==slider) slider.position.x=(stops.indexOf(door.mode)-1)*pitch;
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
      return {item,bolt,x:item.lock.worldToLocal(hit.point.clone()).x};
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
    door.setMode(stops[stop(t.x)]);
  }
  function slide(t:Target,ray:T.Ray,commit:boolean) {
    const {lock,slider,door}=t.item;
    const local=ray.clone().applyMatrix4(lock.matrixWorld.clone().invert());
    const point=local.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-.06),new T.Vector3());
    if (!point) return;
    if (commit) door.setMode(stops[stop(point.x)]);
    else slider.position.x=T.MathUtils.clamp(point.x,-pitch,pitch);
  }
  return {place,target,focus,press,slide};
}
