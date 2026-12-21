import * as T from "three";
import { cabItems } from "./furniture.ts";
import type { CabDoors } from "./doors.ts";
import { positionText } from "./doorPlan.ts";

type Console = "dash" | "nav" | "solar";
export type Key = {
  station: Console;
  label: () => string;
  press: () => void;
  active?: () => boolean;
  disabled?: () => boolean;
  danger?: boolean;
};

export function securityKeys(system: CabDoors) {
  const doors = system.leaves;
  let index = doors.findIndex(d => d.name === "Cockpit");
  const selected = () => doors[index];
  const station = "solar";
  function step(delta: number) {
    index = (index + delta + doors.length) % doors.length;
  }
  return {
    previous: {station, label: () => "◀", press: () => step(-1)},
    next: {station, label: () => "▶", press: () => step(1)},
    status: {station, label: () => {
      const d = selected();
      return d.name + "\n" + d.mode + " · " + positionText(d);
    }, press: () => step(1)},
    lock: {station, label: () => "LOCK", danger: true,
      active: () => selected().mode === "Locked", press: () => selected().setMode("Locked")},
    auto: {station, label: () => "AUTO",
      active: () => selected().mode === "Auto", press: () => selected().setMode("Auto")},
    manual: {station, label: () => selected().manualOpen ? "CLOSE" : "OPEN",
      disabled: () => selected().mode === "Locked",
      active: () => selected().manualOpen,
      press() {
        const d = selected();
        if (d.mode === "Locked") return;
        d.setMode("Manual");
        d.toggleManual();
      }},
  } satisfies Record<string, Key>;
}

// The cap itself is the hit target. Its local coordinates follow the console
// in both camera views, including while the driver sits down.
export function keyBank(root: T.Group) {
  const keys = new Map<T.Object3D, Key>();
  const draws: (() => void)[] = [];
  function add(x: number, z: number, width: number, depth: number, key: Key) {
    const base = cabItems[key.station];
    mount(root, base.x+x, .779, base.z+z, width, depth, key);
  }
  let focus: T.Object3D | undefined;
  function panelControl(x:number, z:number, title:string, action:Key, kind:"rocker"|"minus"|"plus"|"stop"|(()=>string)="rocker") {
    const base=cabItems[action.station];
    const beam=typeof kind==="function" ? kind : undefined;
    let until=0;
    const key={...action, press(){
      if (action.disabled?.()) return;
      until=performance.now()+160;
      action.press();
    }};
    const group = new T.Group();
    group.position.set(base.x+x,.746,base.z+z);
    root.add(group);
    function part(w:number,h:number,d:number,color:number,y:number,z=0,parent:T.Object3D=group) {
      const mesh = new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
      mesh.position.set(0,y,z);
      parent.add(mesh);
      keys.set(mesh,key);
      return mesh;
    }
    part(.211,.016,.126,0x23323a,.008);
    const canvas = document.createElement("canvas");
    canvas.width=420;
    canvas.height=252;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#192930";
    ctx.fillRect(0,0,420,252);
    ctx.fillStyle="#ffe9ba";
    ctx.font="bold 60px sans-serif";
    ctx.textAlign="center";
    ctx.fillText(title,210,61,390);
    if (beam) {
      ctx.font="bold 42px sans-serif";
      ["OFF","AUTO","ON"].forEach((label,i)=>ctx.fillText(label,76+i*134,241,122));
    }
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const face=new T.Mesh(new T.PlaneGeometry(.207,.122),new T.MeshBasicMaterial({map}));
    face.rotation.x=-Math.PI/2;
    face.position.y=.0165;
    group.add(face);
    keys.set(face,key);
    const outline=new T.Box3Helper(new T.Box3(
      new T.Vector3(-.106,0,-.064),new T.Vector3(.106,.064,.064)),0xfff191);
    const line=outline.material as T.LineBasicMaterial;
    line.depthTest=false;
    line.depthWrite=false;
    outline.renderOrder=100;
    outline.visible=false;
    group.add(outline);
    let sync:()=>void;
    if (beam) {
      part(.182,.008,.029,0x080f12,.021);
      const grip=part(.051,.034,.048,0xbb8644,.04);
      part(.007,.002,.043,0xffedab,.018,0,grip);
      sync=()=>{ grip.position.x=beam()==="Auto" ? 0 : beam()==="On" ? .066 : -.066; };
    } else if (kind==="stop" || kind==="minus" || kind==="plus") {
      const stop=kind==="stop";
      function disc(radius:number,height:number,y:number,color:number) {
        const mesh=new T.Mesh(new T.CylinderGeometry(radius,radius,height,32),
          new T.MeshStandardMaterial({color}));
        mesh.position.set(0,y,.017);
        group.add(mesh);
        keys.set(mesh,key);
        return mesh;
      }
      disc(.045,.015,.025,stop ? 0xffc129 : 0x8899a3);
      const cap=disc(stop ? .039 : .033,.029,.045,stop ? 0xe32618 : 0x26566a);
      if (!stop) {
        part(.04,.002,.008,0xfff3d8,.015,0,cap);
        if (kind==="plus") part(.008,.002,.04,0xfff3d8,.015,0,cap);
      }
      sync=()=>{cap.position.y=performance.now()<until ? .033 : .045;};
    } else {
      part(.121,.012,.086,0x090f14,.022,.017);
      const rocker=part(.105,.026,.074,0x50626a,.04,.017);
      const lamp=part(.074,.003,.012,0x17282a,.014,-.019,rocker);
      part(.068,.004,.005,0x9caeb0,.014,.022,rocker);
      sync=()=>{
        const on=key.active?.();
        rocker.rotation.x=on ? -.31 : .31;
        lamp.material.emissive.setHex(on ? 0x51ebac : key.disabled?.() ? 0xff8c19 : 0);
      };
    }
    draws.push(()=>{
      outline.visible=!!focus && keys.get(focus)===key;
      sync();
    });
  }
  function mount(parent:T.Object3D, x:number, y:number, z:number, width:number, depth:number, key:Key) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = Math.round(256 * depth / width);
    const ctx = canvas.getContext("2d")!;
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const top = new T.MeshBasicMaterial({map});
    // Sample the dark border on the sides so each key takes one draw call.
    const geometry = new T.BoxGeometry(width,.046,depth);
    const uv = geometry.attributes.uv;
    for (let i=0; i<uv.count; i++)
      if (geometry.attributes.normal.getY(i) !== 1) uv.setXY(i,0,0);
    const cap = new T.Mesh(geometry,top);
    cap.position.set(x,y,z);
    parent.add(cap);
    let until = 0, last = "";
    keys.set(cap, {...key, press() {
      if (key.disabled?.()) return;
      until = performance.now()+160;
      key.press();
    }});
    draws.push(() => {
      if (!parent.visible) return;
      const label = key.label(), disabled = key.disabled?.(), active = key.active?.();
      const down = performance.now() < until;
      const lit = cap === focus && !disabled;
      const state = [label,disabled,active,down,lit].join();
      if (last === state) return;
      last = state;
      cap.position.y = down ? y-.016 : y;
      const h = canvas.height;
      ctx.fillStyle = lit ? "#fff4c0" : "#10232c";
      ctx.fillRect(0,0,256,h);
      ctx.fillStyle = disabled ? "#829098" : down ? "#ffffff" : key.danger ?
        (active ? "#ff6242" : "#ed8765") : active ? "#73ffab" : "#80dbdf";
      const inset = lit ? 10 : 5;
      ctx.fillRect(inset,inset,256-2*inset,h-2*inset);
      if (lit) {
        ctx.fillStyle = "rgba(255,255,255,.22)";
        ctx.fillRect(inset,inset,256-2*inset,h-2*inset);
      }
      ctx.fillStyle = "#0c2028";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lines = label.split("\n");
      const row = h / lines.length;
      ctx.font = "bold "+Math.round(row*.69)+"px sans-serif";
      lines.forEach((line,i) => ctx.fillText(line,128,row*(i+.53),230));
      map.needsUpdate = true;
    });
  }
  return {add, panelControl, keys, update(target?:T.Object3D) {
    focus = target;
    for (const draw of draws) draw();
  }};
}
