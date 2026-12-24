import { formatTemp, roadSpeed, units } from "./units.ts";
import { mapTable } from "./mapTable.ts";
import * as T from "three";
import type { Journey } from "./power.ts";
import type { Send } from "./commands.ts";
import type { Navigator } from "./navigator.ts";

export type SurvivorDisplay = {status?:()=>{camper:boolean,total:number,locked:boolean,open:number}};

export function survivorPower(j: Journey) {
  const {load,solar,battery,runtime}=j.bus;
  const power=(kw:number)=>kw>0 && kw<1 ? Math.round(kw*1000)+" W" : kw.toFixed(2)+" kW";
  const remaining=!j.mainOnline ? "BUS OFF" : battery>0 ? "CHARGING"
    : !j.storedKWh ? "EMPTY" : battery===0 ? "STEADY"
    : runtime<1/60 ? "<1 min" : runtime<1 ? Math.floor(runtime*60)+" min"
    : runtime>=10000 ? "9999+ h" : runtime.toFixed(1)+" h";
  return {load:power(load),generation:power(solar),remaining};
}

export function instruments(id: string, width: number, depth: number, beatty: boolean, send: Send, navigator: Navigator, survivor?:SurvivorDisplay) {
  if (id === "map") return mapTable(width,depth,beatty,send,navigator);
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 300;
  const c = canvas.getContext("2d")!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const face = new T.Mesh(
    new T.PlaneGeometry(width, depth),
    new T.MeshBasicMaterial({ map: texture }),
  );
  face.rotation.x = -Math.PI / 2;
  const ink = "#102934",
    cyan = "#62ebed",
    cream = "#ffe8b0",
    red = "#ff603c";
  function label(
    text: string,
    x: number,
    y: number,
    size: number,
    color = cream,
  ) {
    c.fillStyle = color;
    c.font = "bold " + size + "px monospace";
    c.textAlign = "center";
    c.fillText(text, x, y);
  }
  function line(points: number[], color: string, w = 5) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    for (let i = 0; i < points.length; i += 2)
      c.lineTo(points[i], points[i + 1]);
    c.stroke();
  }
  function dial(x: number, value: number, text: string) {
    c.save();
    c.translate(x, 112);
    for (const [r, color] of [
      [108, "#bcc7ba"],
      [99, ink],
    ] as const) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(0, 0, r, 0, 7);
      c.fill();
    }
    for (let i = 0; i <= 12; i++) {
      c.save();
      c.rotate(-2.3 + (i * 4.6) / 12);
      line([0, -91, 0, -74], i > 10 ? red : cream);
      c.restore();
    }
    label(text, 0, 54, 26);
    c.rotate(-2.3 + 4.6 * value);
    line([0, 12, 0, -77], red, 9);
    c.restore();
  }
  let last = "";
  function update(j: Journey) {
    const door=survivor?.status?.();
    const power=id==="solar" ? survivorPower(j) : undefined;
    const key =
      id === "dash"
        ? [units.speed, units.temperature, j.speed, j.batteryLabel].join()
        : id === "solar"
          ? [power?.load,power?.generation,power?.remaining,j.batteryLabel,Math.round(j.extension*100),door?.camper,door?.total,door?.locked,door?.open].join()
          : id === "nav"
            ? [units.speed,j.autopilot,j.cruise].join()
            : id;
    if (key === last) return;
    last = key;
    c.fillStyle = ink;
    c.fillRect(0, 0, 512, 300);
    if (id === "dash") {
      dial(129, Math.abs(j.speed) / 5, units.speed);
      dial(383, Math.abs(j.speed) / 5, "RPM");
      c.fillStyle = "#9ed54e";
      c.fillRect(18, 239, (244 * j.charge) / 100, 40);
      label("BAT " + j.batteryLabel + "%", 139, 271, 32, ink);
      label("TEMP " + formatTemp(28 + Math.abs(j.speed) * 9, 0), 390, 270, 32);
    } else if (id === "nav") {
      for (let i = 0; i < 520; i += 50) {
        line([i, 0, i, 300], "#215764", 2);
        line([0, i, 512, i], "#215764", 2);
      }
      line([0, 196, 115, 136, 213, 167, 318, 65, 512, 87], cyan, 10);
      line([185, 180, 214, 122, 239, 180, 214, 167, 185, 180], cream, 9);
      label("N ↑", 435, 56, 42);
      label((j.autopilot ? "AUTO " : "SET ") + roadSpeed(j.cruise), 256, 268, 41);
    } else if (power && door?.camper) {
      label("BATTERY",124,42,29);
      label(j.batteryLabel+"%",124,115,68,cyan);
      label(power.remaining,124,163,32);
      label("SOLAR",380,42,29);
      label(power.generation,380,82,35,"#afff79");
      label("LOAD",380,125,29);
      label(power.load,380,165,35,"#ffbf67");
      line([20,191,492,191],"#40737c",3);
      const closed = (door.locked ? "LOCKDOWN" : "AUTO DOORS")+" · CLOSED";
      label(door.open ? door.open+" / "+door.total+" OPEN" : closed,256,263,door.open ? 45 : 32,door.open ? "#ffbf67" : cyan);
    } else if (power) {
      line([256,10,256,290],"#40737c",3);
      line([10,144,502,144],"#40737c",3);
      label("SOLAR "+Math.round(j.extension*100)+"%",128,45,31);
      label(power.generation,128,111,41,"#afff79");
      label("TOTAL LOAD",384,45,31);
      label(power.load,384,111,41,"#ffbf67");
      label("BAT "+j.batteryLabel+"%",128,194,32);
      label(power.remaining,128,262,43,cyan);
      if (door) {
        label("DOORS",384,185,32);
        label(door.locked ? "LOCKDOWN" : "AUTO",384,232,38,door.locked ? "#ff8566" : "#afff79");
        label(door.open ? door.open+" OPEN" : "ALL CLOSED",384,278,32,door.open ? cream : "#afff79");
      }
    }
    texture.needsUpdate = true;
  }
  return { face, update };
}
