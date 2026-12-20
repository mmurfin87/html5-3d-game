import * as T from "three";
import { cabItems } from "./furniture.ts";
import type { CabDoors } from "./doors.ts";
import { positionText } from "./doorPlan.ts";

type Door = CabDoors["leaves"][number];
type Console = "dash" | "nav" | "solar";
export type Key = {
  station: Console | Door;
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
  function add(x: number, z: number, width: number, depth: number, key: Omit<Key,"station"> & {station:Console}) {
    const base = cabItems[key.station];
    mount(root, base.x+x, .779, base.z+z, width, depth, key);
  }
  let focus: T.Object3D | undefined;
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
  function doorRail(jamb:T.Object3D, station:Door) {
    const rail = new T.Group();
    rail.name = station.name + " controls";
    jamb.add(rail);
    const locked = () => station.mode === "Locked";
    function manual(open:boolean) {
      if (locked()) return;
      station.setMode("Manual");
      if (station.manualOpen !== open) station.toggleManual();
    }
    const buttons: Key[] = [
      {station, label:()=> "LOCK", active:locked, danger:true, press:()=>station.setMode("Locked")},
      {station, label:()=> "AUTO", active:()=>station.mode==="Auto", press:()=>station.setMode("Auto")},
      ...[true,false].map(open => ({
        station, label:()=> open ? "OPEN" : "CLOSE", disabled:locked,
        active:()=>station.mode==="Manual" && station.manualOpen===open,
        press:()=>manual(open),
      })),
    ];
    buttons.forEach((key,i)=>mount(rail,(i-1.5)*.242,0,0,.236,.17,key));
    return rail;
  }
  return {add, keys, doorRail, update(target?:T.Object3D) {
    focus = target;
    for (const draw of draws) draw();
  }};
}
