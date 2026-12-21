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
export const speedAngle=(value:number)=>(value-2.75)*Math.PI/3;

export function keyBank(root: T.Group) {
  const keys = new Map<T.Object3D, Key>();
  const draws: (() => void)[] = [];
  function add(x: number, z: number, width: number, depth: number, key: Key) {
    const base = cabItems[key.station];
    mount(root, base.x+x, .779, base.z+z, width, depth, key);
  }
  let focus: T.Object3D | undefined;
  function panelControl(x:number, z:number, title:string, action:Key, kind:"rocker"|{speed:()=>number}|"stop"|(()=>string)="rocker") {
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
    // A tilted plaque rises above the switch, clear of the grip at seated eye height.
    function plaque(x:number,y:number,z:number,w:number,h:number,tilt:number) {
      const backing=part(w,.012,h,0x14222c,y,z);
      backing.position.x=x;
      backing.rotation.x=tilt;
      const canvas=document.createElement("canvas");
      canvas.width=512;
      canvas.height=Math.round(512*h/w);
      const ctx=canvas.getContext("2d")!;
      const map=new T.CanvasTexture(canvas);
      map.colorSpace=T.SRGBColorSpace;
      const face=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
      face.rotation.x=-Math.PI/2;
      face.position.y=.0065;
      backing.add(face);
      keys.set(face,key);
      return (text:string,color="#fff1c9")=>{
        ctx.fillStyle="#10212a";
        ctx.fillRect(0,0,512,canvas.height);
        ctx.fillStyle=color;
        ctx.textAlign="center";
        ctx.textBaseline="middle";
        ctx.font="bold "+Math.round(canvas.height*.85)+"px monospace";
        ctx.fillText(text,256,canvas.height*.53,488);
        map.needsUpdate=true;
      };
    }
    plaque(0,.094,-.048,.211,.067,.72)(title);
    part(.208,.065,.018,0x192930,.048,-.061);
    if (beam) plaque(0,.019,.05,.207,.032,.32)(title==="CAB"?"OFF WHITE RED":"OFF  AUTO  ON");
    const speed=typeof kind==="object" ? kind.speed : undefined;
    const outline=new T.Box3Helper(new T.Box3(
      new T.Vector3(-.106,0,-.079),new T.Vector3(speed ? .307 : .106,.125,.069)),0xfff191);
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
      sync=()=>{
        const mode=beam();
        grip.position.x=mode==="Off" ? -.066 : mode==="Auto" || mode==="White" ? 0 : .066;
        grip.material.emissive.setHex(mode==="Red"?0xff1504:mode==="White"?0xffca83:0);
      };
    } else if (kind==="stop" || speed) {
      const stop=kind==="stop";
      function disc(radius:number,height:number,y:number,color:number) {
        const mesh=new T.Mesh(new T.CylinderGeometry(radius,radius,height,32),
          new T.MeshStandardMaterial({color}));
        mesh.position.set(0,y,.017);
        group.add(mesh);
        keys.set(mesh,key);
        return mesh;
      }
      disc(.049,.015,.025,stop ? 0xffc129 : 0xb18b52);
      const cap=disc(.043,stop ? .029 : .05,stop ? .045 : .056,stop ? 0xe32618 : 0x243945);
      if (speed) {
        const stripe=part(.008,.003,.036,0xffda86,.026,-.02,cap);
        stripe.material.emissive.setHex(0x99702c);
        const display=plaque(.208,.068,0,.196,.1,.72);
        part(.196,.045,.074,0x14222c,.035,0).position.x=.208;
        let last=-1;
        sync=()=>{
          const value=speed();
          if (value===last) return;
          last=value;
          cap.rotation.y=-speedAngle(value);
          display((value*6.48).toFixed(1),"#78ffbe");
        };
      } else sync=()=>{cap.position.y=performance.now()<until ? .033 : .045;};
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
    return {key,group};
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
