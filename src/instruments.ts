import * as T from "three";
import type { Journey } from "./power.ts";

export function instruments(id: string, width: number, depth: number) {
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
    const key =
      id === "dash"
        ? [j.speed, j.batteryLabel].join()
        : id === "solar"
          ? j.generationKW.toFixed(1)
          : id === "nav"
            ? String(j.autopilot)
            : id;
    if (key === last) return;
    last = key;
    c.fillStyle = ink;
    c.fillRect(0, 0, 512, 300);
    if (id === "dash") {
      dial(129, Math.abs(j.speed) / 5, "KM/H");
      dial(383, Math.abs(j.speed) / 5, "RPM");
      c.fillStyle = "#9ed54e";
      c.fillRect(18, 239, (244 * j.charge) / 100, 40);
      label("BAT " + j.batteryLabel + "%", 139, 271, 32, ink);
      label("TEMP " + Math.round(28 + Math.abs(j.speed) * 9) + "°", 390, 270, 32);
    } else if (id === "nav") {
      for (let i = 0; i < 520; i += 50) {
        line([i, 0, i, 300], "#215764", 2);
        line([0, i, 512, i], "#215764", 2);
      }
      line([0, 196, 115, 136, 213, 167, 318, 65, 512, 87], cyan, 10);
      line([185, 180, 214, 122, 239, 180, 214, 167, 185, 180], cream, 9);
      label("N ↑", 435, 56, 42);
      label(j.autopilot ? "AUTO ON" : "STANDBY", 256, 268, 41);
    } else if (id === "solar") {
      c.fillStyle = "#ffd251";
      c.fillRect(0, 0, 512, 300);
      c.fillStyle = ink;
      c.fillRect(32, 22, 448, 114);
      label("+" + key + " kW", 256, 104, 63, "#afff79");
      c.save();
      c.rotate(-0.045);
      c.font = "italic bold 45px cursive";
      c.fillStyle = ink;
      c.fillText("PORT   /   STBD", 252, 204);
      c.restore();
    } else {
      updateMap();
    }
    texture.needsUpdate = true;
  }
  function updateMap() {
    c.fillStyle = "#dcbc88";
    c.fillRect(0, 0, 512, 300);
    for (let i = 0; i < 9; i++)
      line(
        [22 + i * 50, 0, 57 + i * 50, 92, 9 + i * 50, 230, 28 + i * 50, 300],
        "#b09362",
        3,
      );
    line([0, 231, 168, 202, 297, 116, 512, 95], "#548395", 15);
    line([256, 300, 187, 202, 284, 93, 312, 0], "#a13c23", 9);
    label("✥", 431, 81, 85, ink);
    line([15, 12, 15, 286, 497, 286], "#fff4", 13);
  }
  if (id === "map") updateMap();
  return { face, update, chart: id === "map" ? canvas.toDataURL() : "" };
}
