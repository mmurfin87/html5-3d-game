import * as T from "three";
import { tile, destination, wheelStops } from "./ship.ts";
const cube = new T.BoxGeometry();
const material = new T.MeshStandardMaterial({
  roughness: 0.85,
  flatShading: true,
});
const steel = 0x345057,
  dark = 0x1b3036,
  trim = 0xb5c0ae,
  gold = 0xffb532,
  rust = 0xae5033;
export const rise = 1.9;
// Bake repeated static parts into one instanced draw per primitive and group.
export class Parts {
  groups = new Map<T.BufferGeometry, { matrix: T.Matrix4; color: number }[]>();
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    color: number,
    rz = 0,
    geo: T.BufferGeometry = cube,
  ) {
    const m = new T.Matrix4()
      .makeRotationZ(rz)
      .scale(new T.Vector3(w, h, l))
      .setPosition(x, y, z);
    if (!this.groups.has(geo)) this.groups.set(geo, []);
    this.groups.get(geo)!.push({ matrix: m, color });
  }
  finish() {
    const g = new T.Group();
    for (const [geo, parts] of this.groups) {
      const mesh = new T.InstancedMesh(geo, material, parts.length);
      parts.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, new T.Color(color));
      });
      g.add(mesh);
    }
    return g;
  }
}
export function deck(d: number) {
  const parts = new Parts(),
    b = parts.box.bind(parts);
  for (let x = -5; x <= 5; x++)
    for (let z = -7; z <= 7; z++) {
      const t = tile(d, x, z);
      const wood = d === 1;
      b(x, -0.12, z, 1, 0.2, 1, dark);
      b(
        x,
        -0.024,
        z,
        0.988,
        0.048,
        0.988,
        t === "walk"
          ? steel
          : wood
            ? (x + z) % 2
              ? 0xb47b50
              : 0xbd8659
            : d === 0
              ? 0x637575
              : 0x88958e,
      );
      if (t === "walk") {
        for (let i = -2; i <= 2; i++)
          b(x, 0.01, z + i * 0.18, 0.83, 0.02, 0.04, dark);
        const r = x + Math.sign(x) * 0.46;
        if (d === 0 && wheelStops.includes(z)) {
          b(x, 0.025, z, 0.95, 0.045, 0.91, gold);
          for (let j = -2; j <= 2; j++)
            b(x + j * 0.18, 0.055, z, 0.09, 0.03, 0.8, dark);
          continue;
        }
        b(r, 0.32, z, 0.05, 0.65, 0.055, dark);
        for (const y of [0.28, 0.64]) b(r, y, z, 0.055, 0.052, 1, gold);
        b(x - Math.sign(x) * 0.41, 0.02, z, 0.05, 0.02, 1, gold);
      }
      if (t === "wall" || t === "shaft") {
        const edge = Math.abs(x) === 4;
        const h = edge ? 1.64 : t === "shaft" ? 1.7 : 0.69;
        b(x, h / 2, z, 0.99, h, 0.99, steel);
        b(x, h, z, 1, 0.06, 1, trim);
        if (edge) {
          b(x, 1.02, z, 1.025, 0.54, 0.83, dark);
          b(x, 1.02, z, 1.03, 0.39, 0.72, 0xffefaf);
          b(x, 1.02, z, 1.04, 0.45, 0.04, steel);
          b(x, 0.26, z, 1.02, 0.12, 1, rust);
        } else if (t === "shaft") {
          for (let i = -1; i <= 1; i++)
            b(x + i * 0.24, h + 0.04, z, 0.09, 0.03, 0.78, gold);
        } else b(x, h + 0.04, z, 0.9, 0.03, 0.76, 0x54696c);
      }
      if (t === "door") {
        for (const s of [-1, 1]) b(x, 0.01, z + s * 0.41, 1, 0.025, 0.1, gold);
        b(x, 0.01, z, 0.8, 0.02, 0.62, 0x849693);
      }
      if (t === "ladder") {
        const up = destination({ deck: d, x, z })! > d;
        b(x, 0.02, z, 0.98, 0.04, 0.98, dark);
        for (const i of [-1, 1]) {
          b(x + i * 0.44, 0.05, z, 0.09, 0.06, 1, gold);
          b(
            x + i * 0.31,
            up ? 0.78 : 0.33,
            z - 0.32,
            0.056,
            up ? 1.54 : 0.65,
            0.075,
            gold,
          );
        }
        for (let i = 0; i < 5; i++) {
          b(x, 0.055, z - 0.36 + i * 0.18, 0.66, 0.04, 0.074, trim);
          if (up) b(x, 0.2 + i * 0.29, z - 0.32, 0.62, 0.05, 0.095, trim);
          for (const s of [-1, 1])
            b(x + s * 0.44, 0.09, z - 0.4 + i * 0.2, 0.095, 0.02, 0.085, dark);
        }
      }
      if (t === "plant") {
        b(x, 0.18, z, 0.42, 0.36, 0.42, rust);
        for (let i = -1; i <= 1; i++)
          b(
            x + i * 0.15,
            0.51,
            z + i * 0.09,
            0.21,
            0.46,
            0.22,
            i ? 0x498452 : 0x90b750,
            -i * 0.48,
          );
      }
      if (t === "console" || t === "counter") {
        b(x, 0.29, z, 0.96, 0.58, 0.74, dark);
        b(x, 0.59, z, 1, 0.06, 0.8, t === "counter" ? 0xe3bd88 : steel);
        if (t === "console") {
          b(x, 0.75, z + Math.sign(z) * 0.2, 0.75, 0.37, 0.15, dark);
          b(x, 0.77, z + Math.sign(z) * 0.2, 0.64, 0.25, 0.16, 0x5ce4d4);
          for (let i = -1; i <= 1; i++)
            b(
              x + i * 0.17,
              0.64,
              z - Math.sign(z) * 0.18,
              0.1,
              0.04,
              0.1,
              i ? gold : trim,
            );
        } else {
          b(x, 0.7, z, 0.26, 0.16, 0.25, trim);
          b(x, 0.79, z, 0.2, 0.02, 0.2, 0x552f26);
        }
      }
      if (t === "engine" || t === "locker") {
        b(x, 0.5, z, 0.88, 1, 0.83, t === "engine" ? rust : steel);
        for (let i = -2; i <= 2; i++)
          b(x + i * 0.14, 1.01, z, 0.08, 0.035, 0.64, dark);
        b(x, 0.68, z, 0.9, 0.07, 0.86, gold);
      }
      if (t === "bed") {
        b(x, 0.16, z, 0.89, 0.32, 0.99, 0x694437);
        b(x, 0.37, z, 0.84, 0.14, 0.96, 0xe7d6b0);
        b(x, 0.46, z + 0.13, 0.85, 0.09, 0.69, 0x2a777a);
        b(x, 0.48, z - 0.31, 0.62, 0.1, 0.24, 0xffeccc);
      }
      if (t === "table") {
        b(x, 0.28, z, 0.38, 0.56, 0.42, dark);
        b(x, 0.58, z, 0.92, 0.09, 0.85, 0x79432b);
        b(x, 0.64, z, 0.45, 0.025, 0.32, 0xffeac0);
        b(x + 0.28, 0.71, z - 0.22, 0.14, 0.16, 0.14, 0xde7755);
      }
      if (Math.abs(z) === 7) {
        if (z < 0 && Math.abs(x) < 4) {
          b(x, 0.8, z + Math.sign(z) * 0.49, 1, 1.6, 0.04, steel);
          b(x, 1.1, z + Math.sign(z) * 0.49, 0.84, 0.62, 0.055, 0xadd5cb);
        }
        const end = z + Math.sign(z) * 0.47;
        b(x, 0.32, end, 0.055, 0.65, 0.055, dark);
        for (const y of [0.25, 0.62]) b(x, y, end, 1, 0.06, 0.06, gold);
      }
    }
  const g = parts.finish();
  g.position.y = d * rise;
  return g;
}
export function chassis() {
  const parts = new Parts(),
    b = parts.box.bind(parts);
  b(0, -1.05, 0, 9, 1.65, 15, dark);
  for (const s of [-1, 1]) {
    b(s * 4.55, -0.51, 0, 0.4, 0.56, 15, rust);
    b(0, -0.52, s * 7.58, 10, 0.69, 0.35, steel);
    for (let i = -4; i <= 4; i++)
      b(
        i,
        -0.52,
        s * 7.77,
        0.61,
        0.26,
        0.05,
        Math.abs(i) > 2 ? 0xffdb80 : dark,
      );
  }
  const body = parts.finish(),
    wheels: T.Group[] = [];
  const tire = new T.CylinderGeometry(1, 1, 1, 32);
  for (const s of [-1, 1])
    for (const z of [-5, 0, 5]) {
      const p = new Parts();
      p.box(0, 0, 0, 1.94, 1.42, 1.94, 0x202829, Math.PI / 2, tire);
      p.box(s * 0.69, 0, 0, 1.14, 0.19, 1.14, steel, Math.PI / 2, tire);
      p.box(s * 0.81, 0, 0, 0.61, 0.19, 0.61, rust, Math.PI / 2, tire);
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12;
        p.box(
          0,
          Math.cos(a) * 1.94,
          Math.sin(a) * 1.94,
          1.45,
          0.17,
          0.29,
          0x303939,
        );
        if (i % 3 === 0)
          p.box(
            s * 0.81,
            0.86 * Math.cos(a),
            0.86 * Math.sin(a),
            0.1,
            0.14,
            0.14,
            trim,
          );
      }
      const wheel = p.finish();
      wheel.position.set(s * 4.25, -2.44, z);
      body.add(wheel);
      wheels.push(wheel);
    }
  return { body, wheels };
}
export function person() {
  const actor = new T.Group();
  function piece(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    color: number,
  ) {
    const m = new T.Mesh(cube, new T.MeshStandardMaterial({ color }));
    m.scale.set(w, h, l);
    m.position.set(x, y, z);
    actor.add(m);
    return m;
  }
  piece(0, 0.59, 0, 0.35, 0.37, 0.23, 0xe76128);
  piece(0, 0.67, 0, 0.36, 0.053, 0.24, 0xffdf99);
  piece(0, 0.85, -0.02, 0.255, 0.25, 0.24, 0xb87851);
  piece(0, 0.965, 0, 0.3, 0.14, 0.29, 0x212e32);
  piece(0, 0.92, -0.16, 0.29, 0.045, 0.13, 0x212e32);
  piece(0, 0.56, 0.15, 0.25, 0.29, 0.13, 0x464836);
  const limbs = [];
  for (const s of [-1, 1]) {
    const leg = piece(0.093 * s, 0.215, 0, 0.15, 0.43, 0.18, dark);
    const arm = piece(0.218 * s, 0.58, 0, 0.096, 0.355, 0.16, 0xff8c37);
    limbs.push({ leg, arm, s });
  }
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.32, 20),
    new T.MeshBasicMaterial({
      color: 0x16211c,
      transparent: true,
      opacity: 0.36,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.032;
  actor.add(shadow);
  return { actor, limbs };
}

export function roof() {
  const parts = new Parts(),
    b = parts.box.bind(parts);
  b(0, 0, 0, 9.25, 0.19, 15.12, steel);
  for (const s of [-1, 1]) {
    b(s * 4.58, 0, 0, 0.12, 0.22, 15.16, rust);
    for (let i = -3; i <= 3; i++) {
      b(s * 2.45, 0.13, i * 2, 3.1, 0.13, 1.85, dark);
      for (let j = -2; j <= 2; j++) {
        b(s * 2.45 + j * 0.59, 0.21, i * 2, 0.55, 0.04, 1.72, 0x3a637b);
      }
    }
    b(s * 0.62, 0.47, -6, 0.08, 0.86, 0.08, trim);
    b(s * 0.62, 0.94, -6, 0.14, 0.12, 0.14, gold);
  }
  for (let i = -2; i <= 2; i++) b(0, 0.23, i * 2, 1.2, 0.34, 1.4, 0x8c9991);
  const group = parts.finish();
  group.position.y = rise * 3;
  return group;
}

export function wheelGangs() {
  const parts = new Parts(),
    b = parts.box.bind(parts);
  for (const sign of [-1, 1]) {
    const x = sign * 6;
    b(x, -rise - 0.08, 0, 1, 0.14, 15, steel);
    for (let z = -7; z <= 7; z++) {
      const gate = wheelStops.includes(z);
      for (let i = -2; i <= 2; i++)
        b(x, -rise + 0.01, z + i * 0.18, 0.92, 0.03, 0.085, gate ? gold : dark);
      for (const edge of [-1, 1]) {
        const r = x + sign * edge * 0.46;
        if (edge === -1 && gate) continue;
        b(r, -rise + 0.29, z, 0.045, 0.58, 0.045, steel);
        for (const h of [0.18, 0.56]) b(r, -rise + h, z, 0.045, 0.045, 1, gold);
      }
      if (Math.abs(z) === 7)
        b(x, -rise + 0.56, z + Math.sign(z) * 0.47, 0.95, 0.05, 0.05, gold);
      if (!gate) continue;
      for (const i of [-1, 1]) {
        b(
          sign * 5.5,
          -rise / 2 + 0.2,
          z + i * 0.41,
          0.066,
          2.46,
          0.07,
          gold,
          sign * 0.48,
        );
        b(sign * 5.5, -rise - 0.19, z + i * 0.4, 2, 0.16, 0.1, steel);
      }
      for (let k = 1; k < 9; k++)
        b(sign * (5 + k / 9), (-rise * k) / 9, z, 0.18, 0.07, 0.82, trim);
    }
  }
  return parts.finish();
}
