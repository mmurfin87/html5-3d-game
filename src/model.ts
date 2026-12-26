import { alongBed, headingOf } from "./beds.ts";
import {upholstery} from "./lounge.ts";
import { deckRoom } from "./thermal.ts";
import { axles, axleHeight, tireOffset } from "./tires.ts";
import { connections, shaftGuards, guards, type Landing, type Staircase, type StairFlight } from "./staircase.ts";
import { faces, fittings as depths, mount, slots } from "./walls.ts";
import type { CabDoors } from "./doors.ts";
import { definitions } from "./definitions.ts";
import {cabItems,targets,type Target} from "./furniture.ts";
import {instruments,type SurvivorDisplay} from "./instruments.ts";
import type {Journey} from "./power.ts";
import type {Send} from "./commands.ts";
import type {Navigator} from "./navigator.ts";
import * as T from "three";
import { ridgeRise, rise } from "./exterior.ts";
import { verticalMetres } from "./worldScale.ts";
export { ridgeRise, rise };
import {
  tile,
  partition,
  type Layout, isVan,
  roofDeck,
  switchback,
  wheelStops,
  ladderTop,
  frontStairs, rearStairs,
  roadHeight,
  interiorStairs,
} from "./ship.ts";
const cube = new T.BoxGeometry();
const material = new T.MeshLambertMaterial({});
const steel = 0x345057,
  dark = 0x1b3036,
  trim = 0xb5c0ae,
  gold = 0xffb532,
  rust = 0xae5033;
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
  finish(mat: T.Material = material) {
    const g = new T.Group();
    for (const [geo, parts] of this.groups) {
      const mesh = new T.InstancedMesh(geo, mat, parts.length);
      parts.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, new T.Color(color));
      });
      g.add(mesh);
    }
    return g;
  }
}

function perimeterWalls(d: number, plan: Layout, parts: Parts, glass: Parts) {
  const height = rise - 0.22;
  const third = height / 3;
  for (const face of faces) {
    if (face.deck !== d || tile(d,face.x,face.z,plan) === "void") continue;
    const { side, along, width } = mount(face);
    const lateral = face.axis === "x";
    const center = lateral ? face.z : face.x;
    function box(u: number, y: number, inset: number, w: number, h: number,
                 depth: number, color: number, target = parts) {
      const normal = face[face.axis] + side * (0.5 - inset);
      if (lateral) target.box(normal, y, u, depth, h, w, color);
      else target.box(u, y, normal, w, h, depth, color);
    }
    const bands = slots(face, plan);
    bands.forEach((item, i) => {
      const base = i * third;
      if (item === "window") {
        if (bands[i-1] !== "window") {
          let count = 1;
          while (bands[i+count] === "window") count++;
          box(center, base + third * count / 2, -0.03, 0.91, third * count, 0.013, 0x73cce1, glass);
        }
        for (const e of [-1, 1])
          box(center + e * 0.475, base + third / 2, -0.04, 0.05, third, 0.1, steel);
        if (bands[i - 1] !== "window") box(center, base + 0.026, -0.04, 1, 0.052, 0.1, steel);
        if (bands[i + 1] !== "window") box(center, base + third - 0.026, -0.04, 1, 0.052, 0.1, steel);
        return;
      }
      box(center, base + third / 2, -0.025, 1, third, 0.05, 0xdcc49e);
      const pitch = third / 3;
      for (let j = 0; j < 3; j++) {
        const teal = i * 3 + j === 2;
        const y = base + j * pitch;
        box(center, y + pitch / 2, -0.06, 1, pitch, 0.03, teal ? 0x398787 : 0xdeddd0);
        box(center, y + 0.013, -0.08, 1, 0.026, 0.03, teal ? 0x65aaa6 : 0xf5f0dd);
      }
      const depth = depths[item];
      if (!depth) return;
      const desk = item === "desk";
      const board = base + (desk ? third - 0.04 : 0.055);
      box(along, board, depth / 2, width, 0.06, depth, 0x995735);
      for (const e of [-1, 1])
        box(along + e * (width / 2 - 0.045), desk ? board - 0.14 : board + 0.13,
          depth / 4, 0.045, 0.24, depth / 2, steel);
      if (item === "bookcase") {
        box(along, base + third - 0.04, depth / 2, width, 0.06, depth, 0x995735);
        for (let k = 0; k < 5; k++) {
          const h = 0.24 + (k % 3) * 0.045;
          box(along + (k - 2) * 0.08, board + 0.03 + h / 2, 0.12, 0.072, h, 0.17,
            [rust, steel, gold, 0x398787, 0xf1dfb0][k]);
        }
      }
    });
  }
  if (d === -1) return;
  for (const x of [-4.5, 4.5])
    for (const z of [-7.5, 7.5])
      parts.box(x, height / 2, z, 0.2, height, 0.2, trim);
}

export function elevation(deck: number) {
  return (
    deck * rise +
    Math.max(0, -deck - 1) * (roadHeight + 2 * rise) +
    Math.max(0, deck - 2) * (ridgeRise - rise)
  );
}

// The same flight can be batched into separate deck groups for cutaway views.
function drawFlight(
  parts: Parts,
  f: StairFlight,
  origin: number,
  style: "front" | "inside" | "turn",
  segment = 0,
  markers?: Parts,
) {
  const { x: dx, z: dz } = f.direction;
  const grand = style === "inside" && f.start.x === 4 && dz === 1;
  // The Port Bow door's moving edge projects 0.11 cells inside the cab wall.
  const cabPocket = style === "inside" && origin === 0 && f.start.z === -7 && dx !== 0;
  const count = style === "front" ? 11 : style === "inside" ? 9 : 8;
  const y0 = elevation(f.start.deck) - elevation(origin);
  const slope = (elevation(f.end.deck) - elevation(f.start.deck)) / f.run;
  const b = parts.box.bind(parts);
  for (let i = 0; i < count; i++) {
    const t = segment + (i + 0.5) / count;
    const x = f.start.x + dx * (0.5 + t),
      z = f.start.z + dz * (0.5 + t);
    const y = y0 + slope * t;
    // Self-powered tread markers stay visible when the main bus opens.
    for(const side of [-1,1]) markers?.box(x+side*dz*.31,y+.024,z-side*dx*.31,
      dx?.044:.094,.012,dz?.044:.094,0x81e5cd);
    const width = cabPocket ? 0.76 : style === "inside" ? 0.87 : 0.91;
    const depth = 1.15 / count;
    b(
      x,
      y - 0.055,
      z,
      dx ? depth : width,
      0.11,
      dz ? depth : width,
      style === "front" ? 0xe69b18 : grand ? 0x905335 : steel,
    );
    if (grand) {
      // A burgundy runner between brass bindings leaves the tread lights exposed.
      b(x, y + 0.005, z, 0.48, 0.01, depth, 0x842d37);
      for (const side of [-1, 1]) b(x + side * 0.25, y + 0.005, z, 0.02, 0.01, depth, gold);
    }
    if (style !== "turn")
      b(
        x - dx * 0.04,
        y + 0.01,
        z - dz * 0.04,
        dx ? 0.035 : width,
        0.02,
        dz ? 0.035 : width,
        style === "front" ? trim : gold,
      );
    for (const side of [-1, 1]) {
      // Keep the rising handrail inside the fixed shaft guards.
      const offset = cabPocket && side * dx < 0 ? 0.35 : style !== "front" && origin < 2 ? 0.39 : 0.46;
      const rx = x + side * dz * offset,
        rz = z + side * dx * offset;
      b(rx, y + 0.3, rz, 0.045, 0.63, 0.045, dark);
      if (style === "front") {
        if (i === 0)
          b(
            f.start.x + dx,
            y0 + slope / 2 + 0.61,
            rz,
            Math.hypot(1, slope),
            0.055,
            0.055,
            gold,
            Math.atan(slope),
          );
      } else {
        b(rx, y + 0.58, rz, dx ? depth : 0.06, 0.15, dz ? depth : 0.06, gold);
      }
    }
  }
}

function drawLanding(parts: Parts, s: Staircase, p: Landing, origin: number, plan: Layout, striped = true) {
  const { x, z, deck } = p,
    y = elevation(deck) - elevation(origin);
  const b = parts.box.bind(parts);
  b(x, y - 0.09, z, 1, 0.18, 1, steel);
  const across = s === frontStairs;
  for (let i = -2; i <= 2; i++)
    b(
      x + (across ? i * 0.18 : 0),
      y + 0.01,
      z + (across ? 0 : i * 0.18),
      across ? 0.08 : 0.83,
      0.02,
      across ? 0.91 : 0.07,
      striped ? gold : dark,
    );
  for (const edge of guards(s, p, (a, b) => {
    const kind = tile(deck, a, b, plan);
    return kind !== "void" && kind !== "stairs";
  })) {
    const rx = x + edge.x * 0.46,
      rz = z + edge.z * 0.46;
    b(rx, y + 0.32, rz, 0.055, 0.65, 0.055, dark);
    for (const h of [0.28, 0.64])
      b(rx, y + h, rz, edge.z ? 1 : 0.05, 0.05, edge.x ? 1 : 0.05, gold);
  }
}

function interior(parts: Parts, s: Staircase, d: number, plan: Layout, markers:Parts) {
  if (d < s.landings[0].deck || d > s.landings.at(-1)!.deck) return;
  for (const f of s.flights) {
    for (let i = 0; i < f.run; i++)
      if (Math.floor(f.start.deck) + i === d)
        drawFlight(parts, f, d, f.thirds === 1 ? "turn" : "inside", i,markers);
  }
  for (const p of s.landings)
    if (!Number.isInteger(p.deck) && Math.floor(p.deck) === d) drawLanding(parts, s, p, d, plan);
  // Protect the shaft perimeter except where a flight meets this deck.
  for (const { c, edge } of shaftGuards(s, d)) {
    // The cab bulkhead already guards this side. Leave the sliding pocket free.
    if (d === 0 && c.z === -7 && c.x >= -3 && c.x < 0 && edge.z === -1) continue;
    const rx = c.x + edge.x * 0.46,
      rz = c.z + edge.z * 0.46;
    const horizontal = s.flights.some((f) => f.direction.x !== 0);
    parts.box(rx, 0.29, rz, edge.x ? 0.06 : horizontal ? 1 : 0.86, 0.58, edge.z ? 0.06 : 1, dark);
    parts.box(rx, 0.58, rz, edge.x ? 0.07 : horizontal ? 1 : 0.85, 0.06, edge.z ? 0.07 : 1, gold);
  }
}

// Floor landings can serve two independent flights. Rotate their markings
// into the first flight's local frame and draw a double arrow for a pair.
function markLanding(parts: Parts, stairs: Staircase[], p: Landing) {
  const exits = stairs.flatMap((s) => connections(s, p));
  const { x: dx, z: dz } = exits[0].direction;
  function mark(u: number, v: number, y: number, w: number, l: number, color: number) {
    parts.box(p.x + dz * u + dx * v, y, p.z - dx * u + dz * v, dx ? l : w, 0.03, dx ? w : l, color);
  }
  mark(0, 0, 0.015, 0.97, 0.98, dark);
  for (const i of [-1, 1]) {
    mark(i * 0.42, 0, 0.046, 0.1, 0.97, gold);
    if (exits.length === 2) {
      for (const side of [-1, 1]) mark(i * 0.08, side * 0.22, 0.055, 0.12, 0.14, 0xffe9a4);
    } else {
      mark(i * 0.13, 0.07, 0.055, 0.13, 0.36, 0xffe9a4);
      mark(i * 0.067, 0.26, 0.056, 0.12, 0.1, 0xffe9a4);
    }
  }
  if (exits.length === 2) mark(0, 0, 0.055, 0.1, 0.72, gold);
  else mark(0, -0.22, 0.054, 0.32, 0.1, gold);
}

export function deck(d: number, plan: Layout) {
  const parts = new Parts(),
    b = parts.box.bind(parts);
  const stairs = interiorStairs(plan);
  const markers=new Parts();
  for (const s of stairs) interior(parts,s,d,plan,markers);
  for (let x = -5; x <= 5; x++)
    for (let z = d === 0 && x === 5 ? -8 : -7; z <= 7; z++) {
      const t = tile(d, x, z, plan);
      if (t === "void") continue;
      if (t === "stairs") continue;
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
      if (d === roofDeck)
        for (const side of [-1, 1]) {
          b(side * 0.46, 0.32, z, 0.05, 0.65, 0.055, dark);
          for (const y of [0.28, 0.64])
            b(side * 0.46, y, z, 0.055, 0.052, 1, gold);
        }
      // Exposed edges close automatically as the footprint grows. The fixed
      // outer perimeter already has its own wall fittings.
      if (t === "room") {
        for (const side of [-1,1]) {
          for (const axis of ["x","z"] as const) {
            const dx = axis === "x" ? side : 0, dz = axis === "z" ? side : 0;
            if (tile(d,x+dx,z+dz,plan) !== "void" ||
                faces.some(f => f.deck === d && f.x === x && f.z === z &&
                  f.axis === axis && Math.sign(f[axis]) === side)) continue;
            for (const [y,h,color] of [[0.76,1.52,steel],[1.56,0.08,gold]]) {
              b(x+dx*0.46,y,z+dz*0.46,dx ? 0.08 : 1,h,dz ? 0.08 : 1,color);
            }
          }
        }
      }
      if (t === "walk") {
        for (let i = -2; i <= 2; i++)
          b(x, 0.01, z + i * 0.18, 0.83, 0.02, 0.04, dark);
        if (d !== roofDeck) {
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
      }
      if (t === "pen") {
        b(x,.065,z,1,.13,1,0x915134);
        b(x,.14,z,1,.05,1,0xdcb264);
        for(let i=0;i<10;i++)b(x-.4+i*31%81/100,.169,z-.4+i*23%79/100,.09,.01,.025,i%2?0xffdf87:0xb98244);
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
          if(tile(d,x+dx,z+dz,plan,stairs)==="pen")continue;
          const u=x+dx*.47,v=z+dz*.47;
          for(const y of [.3,.56])b(u,y,v,dx?.055:1,.08,dz?.055:1,0xd28850);
          b(u+dz*.47,.35,v-dx*.47,.09,.7,.09,0x915134);
          b(u+dz*.47,.71,v-dx*.47,.115,.05,.115,0xffd080);
        }
      }
      if (t === "crop") {
        b(x, 0.18, z, 0.96, 0.36, 0.97, 0x8a4928);
        b(x, 0.37, z, 0.88, 0.05, 0.89, 0x483127);
        for (let k = -1; k <= 1; k++) {
          const h = 0.6 + Math.abs(Math.sin(x * 32 + z * 13 + k)) * 0.62;
          b(x + k * 0.25, h * 0.5 + 0.23, z, 0.04, h - 0.25, 0.05, 0x536129);
          for (let j = 0; j < 4; j++)
            b(
              x + k * 0.25 + (j % 2 ? 0.095 : -0.095),
              0.45 + ((h - 0.45) * j) / 4,
              z + (j % 2 ? 0.16 : -0.16),
              0.29,
              0.19,
              0.4,
              [0x407634, 0x619c27, 0x94be36, 0x79ab28][j],
              j % 2 ? 0.5 : -0.5,
            );
          if (k === 0 || z % 2 === 0)
            b(x + k * 0.25, h - 0.07, z + 0.22, 0.13, 0.14, 0.14, 0xe9481a);
        }
      }
      if (t === "wall") {
        const panel = partition(d, x, z, plan);
        const paint = d === 1 ? 0x895635 : steel;
        if (panel.across) {
          b(x, 0.84, z, 1, 1.68, 0.08, paint);
          b(x, 0.69, z, 1, 0.06, 0.1, trim);
        }
        if (panel.lengthwise) {
          b(x, 0.84, z, 0.08, 1.68, 1, paint);
          b(x, 0.69, z, 0.1, 0.06, 1, trim);
        }
      }
      if (t === "door") {
        for (const s of [-1, 1]) b(x, 0.01, z + s * 0.41, 1, 0.025, 0.1, gold);
        b(x, 0.01, z, 0.8, 0.02, 0.62, 0x849693);
      }
      if (t === "platform") {
        b(x, 0.015, z, 0.98, 0.03, 0.98, steel);
        for (const side of [-1, 1])
          b(x + side * 0.43, 0.04, z, 0.07, 0.025, 0.95, gold);
        for (let i = -2; i <= 2; i++)
          b(x, 0.04, z + i * 0.17, 0.73, 0.02, 0.055, trim);
      }
      if (t === "landing") markLanding(parts,stairs,{deck:d,x,z});
      if (t==="sofa" || t==="pillow") upholstery(parts,{deck:d,x,z},t==="sofa",plan);
      if (t === "tree") {
        const sisal=0xdfae70, teal=0x287371, fleece=0xffe6b6;
        b(x,.05,z,.86,.1,.86,teal);
        b(x,.52,z,.16,.95,.16,sisal);
        for(let j=1;j<11;j++)b(x,j*.08+.1,z,.175,.014,.175,0xa57749);
        for(const side of [-1,1]){
          b(x+side*.25,.51+side*.15,z,.46,.075,.5,teal);
          b(x+side*.25,.56+side*.15,z,.44,.03,.48,fleece);
        }
        b(x,.97,z,.8,.085,.8,teal);
        b(x,1.04,z,.75,.065,.75,fleece);
        b(x,.84,z+.32,.012,.21,.012,sisal);
        b(x,.715,z+.32,.09,.1,.09,0xef8753);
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
      if (t === "counter") {
        b(x, 0.29, z, 0.96, 0.58, 0.74, dark);
        b(x, 0.59, z, 1, 0.06, 0.8, 0xe3bd88);
        b(x, 0.7, z, 0.26, 0.16, 0.25, trim);
        b(x, 0.79, z, 0.2, 0.02, 0.2, 0x552f26);
      }
      if (t === "engine" || t === "locker") {
        b(x, 0.5, z, 0.88, 1, 0.83, t === "engine" ? rust : steel);
        for (let i = -2; i <= 2; i++)
          b(x + i * 0.14, 1.01, z, 0.08, 0.035, 0.64, dark);
        b(x, 0.68, z, 0.9, 0.07, 0.86, gold);
      }
      const heading = headingOf(t);
      if (heading) {
        // Frame, mattress, blanket and pillow, from the middle of the cell with the pillow.
        const lengthwise = heading === "N" || heading === "S";
        for (const [along, y, w, h, l, color] of [[-0.5, 0.16, 0.89, 0.32, 1.99, 0x694437], [-0.5, 0.37, 0.84, 0.14, 1.96, 0xe7d6b0],
          [-0.63, 0.46, 0.85, 0.09, 1.69, 0x2a777a], [0.31, 0.48, 0.62, 0.1, 0.24, 0xffeccc]]) {
          const at = alongBed({ x, z, heading }, along);
          b(at.x, y, at.z, lengthwise ? w : l, h, lengthwise ? l : w, color);
        }
      }
      if (t === "table") {
        for(const dx of [-.37,.37])for(const dz of [-.33,.33])
          b(x+dx,.28,z+dz,.075,.56,.075,dark);
        b(x, 0.58, z, 0.92, 0.09, 0.85, 0x79432b);
        b(x, 0.64, z, 0.45, 0.025, 0.32, 0xffeac0);
        b(x + 0.28, 0.71, z - 0.22, 0.14, 0.16, 0.14, 0xde7755);
      }
      const gangwayEnd = d === 0 && Math.abs(x) === 5 && (z === 7 || (x === 5 && z === -8));
      if (gangwayEnd || (d > 2 && Math.abs(z) === 7)) {
        if (z === 7 && x === 0 && d >= 2) continue;
        const end = z + Math.sign(z) * 0.47;
        b(x, 0.32, end, 0.055, 0.65, 0.055, dark);
        for (const y of [0.25, 0.62]) b(x, y, end, 1, 0.06, 0.06, gold);
      }
    }
  const level=finishDeck(d, plan, parts);
  if(markers.groups.size)level.add(markers.finish(new T.MeshBasicMaterial()));
  if(d===roofDeck) level.add(radioMast());
  return level;
}

export function finishDeck(d: number, plan: Layout, parts = new Parts()) {
  const panes = new Parts();
  if (d <= 2 && !isVan(plan)) perimeterWalls(d, plan, parts, panes);
  const g = parts.finish();
  if (panes.groups.size) {
    const material = new T.MeshBasicMaterial({ transparent:true, opacity:.25, depthWrite:false });
    material.userData.zone = deckRoom(d);
    g.add(panes.finish(material));
  }
  g.position.y = d === roofDeck ? 2 * rise + ridgeRise : d * rise;
  return g;
}
function serviceDeck(shell: Parts, plan: Layout) {
  const p = new Parts(),
    b = p.box.bind(p);
  const copper = 0xdc7438,
    cyan = 0x67efed;
  // Build the cutaway directly from the walkable plan, including motor plinths.
  for (let z = -10; z <= 7; z++) {
    for (let x = -2; x <= 2; x++) {
      if (tile(-1, x, z, plan) === "void") continue;
      b(x, -0.09, z, 1, 0.16, 1, dark);
      b(x, -0.01, z, 0.96, 0.025, 0.96, steel);
      for (const s of [-1, 1]) {
        if (!x) b(s * 0.39, 0.01, z, 0.035, 0.015, 0.86, gold);
        if (tile(-1, x + s, z, plan) === "void") {
          const edge = x + s * 0.54;
          if (z < -9) {
            b(edge, 0.4, z, 0.08, 0.85, 1, dark);
            b(edge, 0.84, z, 0.09, 0.05, 1, trim);
          } else if (z >= -7) {
            // Open gangway from Engineering, and around the motors.
            b(edge, 0.38, z, 0.055, 0.76, 0.055, steel);
            b(edge, 0.76, z, 0.065, 0.055, 1, gold);
            b(edge, 0.46, z, 0.045, 0.04, 1, trim);
            if (z % 2 === 0) b(edge - s * 0.035, 0.64, z, 0.02, 0.08, 0.06, cyan);
          }
        }
        // The radiator panels already enclose the bow on both sides of the door.
        if (tile(-1, x, z + s, plan) !== "void" || (z === -9 && s < 0)) continue;
        if (z >= 3) {
          const edge = z + s * 0.54;
          b(x, 0.38, edge, 0.055, 0.76, 0.055, steel);
          b(x, 0.76, edge, 1, 0.055, 0.065, gold);
          b(x, 0.46, edge, 1, 0.04, 0.045, trim);
          // Hangers carry the deck where the walls used to.
          if (Math.abs(x) === 2) b(x + Math.sign(x) * 0.54, 0.86, edge, 0.09, 1.72, 0.09, dark);
        } else
          shell.box(x, -1.06, z + s * 0.54, 1, 1.68, 0.08, steel);
      }
    }
  }
  const drum = new T.CylinderGeometry(1, 1, 1, 20);
  for (const s of [-1, 1]) {
    // The live switchboards mount above the orange power trunks.
    for (const x of [.76, 1, 1.94, 2.17]) {
      b(s*x, .12, -7.56, .058, .24, .062, copper);
      b(s*x, .13, -7.56, .075, .055, .075, dark);
    }
    for (const h of [0.15, 0.29])
      b(s * 0.5, h, -2.6, 0.055, 0.06, 10.2, copper);
    // Coaxial traction motors with cooling fins, exposed windings and output hubs.
    b(s * 1.5, 0.1, 5.1, 1.96, 0.2, 2.8, dark);
    const ring = (x: number, r: number, w: number, color: number) =>
      b(s * x, 0.89, 5.1, r, w, r, color, Math.PI / 2, drum);
    ring(2.69, 0.24, 1.1, trim);
    ring(1.55, 0.68, 1.86, steel);
    for (let i = 0; i < 10; i++) ring(1.12 + i * 0.1, 0.76, 0.05, 0x468888);
    for (const x of [0.93, 2.22]) {
      ring(x, 0.71, 0.24, copper);
      for (const offset of [-0.14, 0.14]) ring(x + offset, 0.75, 0.06, trim);
    }
    ring(0.64, 0.46, 0.14, dark);
    ring(2.52, 0.39, 0.22, gold);
    b(s * 1.55, 1.57, 5.1, 0.61, 0.16, 0.48, dark);
    b(s * 1.55, 1.66, 5.1, 0.43, 0.04, 0.08, cyan);
  }
  const group = p.finish();
  group.position.y = -rise;
  return group;
}
export function chassis(plan: Layout) {
  const parts = new Parts(),
    b = parts.box.bind(parts);
  const yellow = 0xe69b18,
    black = 0x22212a;
  const tire = new T.CylinderGeometry(1, 1, 1, 40);
  // Keep structure below the service floor and above head height.
  b(0, -2.12, -2.5, 1.1, 0.1, 10, dark);
  b(0, -2.12, 5, 5.2, 0.1, 5, dark);
  b(0, -0.19, 0, 5.2, 0.06, 15, dark);
  for (const side of [-1, 1]) {
    b(side * 1.87, -1.43, -9.45, 2.72, 2.78, 0.18, black);
    for (let i = 3; i <= 16; i++)
      b(side * i * 0.18, -1.4, -9.56, 0.036, 2.5, 0.04, 0x625446);
    for (let i = -5; i <= 5; i++)
      b(side * 1.82, i * 0.21 - 1.42, -9.6, 2.6, 0.056, 0.1, 0x4b4038);
    b(side * 0.55, -1.03, -9.63, 0.08, 1.82, 0.09, gold);
  }
  b(0, -2.57, -8.45, 5.28, 1, 1.95, yellow);
  b(0, -0.25, -9.54, 1, 0.12, 0.12, steel);

  b(0, -3, -9.61, 7.65, 0.41, 0.58, yellow);
  b(0, -0.11, -8.51, 8.8, 0.18, 2.32, yellow);
  const { z } = ladderTop;
  const fixed = new Parts(),
    lower = new Parts();
  for (const f of frontStairs.flights)
    drawFlight(f.start.deck === -2 ? lower : fixed,f,f.end.deck,"front");
  for (const p of frontStairs.landings)
    drawLanding(p.deck === -2 ? lower : fixed,frontStairs,p,p.deck === -2 ? -1 : 0,plan);
  b(3, -0.08, -10, 3, 0.16, 1, steel);
  fixed.box(3, -0.08, z, 1, 0.16, 1, steel);
  b(3, 0.61, z - 0.46, 1, 0.055, 0.06, gold);
  b(3.46, 0.61, z, 0.06, 0.055, 1, gold);
  b(4, 0.61, -10.46, 1, 0.055, 0.06, gold);
  for (const x of [3.46, 4.46]) b(x, 0.3, -10.46, 0.055, 0.62, 0.055, steel);
  // Turn the rail outboard at the starboard gangway, leaving the crossing clear.
  const front = -10.46, rear = -8.47;
  b(4.46, 0.62, (front + rear) / 2, 0.07, 0.07, rear - front, gold);
  for (const post of [-9.5, rear])
    b(4.46, 0.3, post, 0.055, 0.62, 0.055, steel);
  b(1, 0.6, -9.49, 1, 0.065, 0.06, gold);
  for (const x of [0.54, 1.46]) b(x, 0.29, -9.49, 0.05, 0.62, 0.05, steel);
  for (let i = 0; i < 14; i++)
    b(2.5, 0.002, -9.43 + i * 0.14, 3.82, 0.023, 0.12, 0xa87546);
  for (const s of [-1, 1]) {
    const x = s * 3.61;
    b(x, -0.2, -9.57, 1.48, 0.73, 0.38, yellow);
    b(x, -0.22, -9.82, 1.29, 0.52, 0.18, black);
    for (const k of [-1, 1])
      b(x + k * 0.3, -0.22, -9.94, 0.44, 0.25, 0.1, 0xfffedd);
    b(x, -3, -9.94, 0.25, 0.19, 0.18, black);
    b(s * 4, -0.33, 0.1, 1.1, 0.29, 15, yellow);
    for (let i = -1; i <= 1; i++) {
      b(s * 3.98, -1.32, i * 1.68, 1.8, 1.51, 1.57, black);
      b(s * 4.92, -1.32, i * 1.68, 0.1, 1.33, 1.38, 0x595b59);
      b(s * 4.99, -1.35, i * 1.68, 0.09, 0.5, 1.09, dark);
      for (let j = -2; j <= 2; j++)
        b(s * 5.05, -1.35, i * 1.68 + j * 0.17, 0.055, 0.32, 0.09, 0x5beaff);
      for (const e of [-1, 1])
        b(s * 4.99, -1.32, i * 1.68 + e * 0.65, 0.1, 1.16, 0.055, yellow);
    }
    for (let j = 0; j < 3; j++)
      b(s * (4.5 + j * 0.11), -0.57, 0, 0.083, 0.09, 5.85, 0xd8651b);
  }
  const body = new T.Group(),
    service = serviceDeck(parts, plan),
    shell = parts.finish(),
    engineering = finishDeck(-1, plan),
    wheels: T.Group[] = [];
  // Both wheels rotate about the same X axis, so batch them per axle.
  for (const z of axles) {
    const p = new Parts();
    for (const s of [-1, 1]) {
      function disc(offset: number, r: number, w: number, color: number) {
        p.box((tireOffset + offset) * s, 0, 0, r, w, r, color, Math.PI / 2, tire);
      }
      disc(0, 2.02, 1.98, 0x231f20);
      disc(0.96, 1.84, 0.17, 0x302b29);
      disc(1.04, 1.31, 0.16, black);
      disc(1.13, 1.09, 0.09, 0x4ac5cf);
      disc(1.18, 1.02, 0.09, steel);
      disc(1.26, 0.77, 0.19, yellow);
      disc(1.36, 0.42, 0.12, 0xab651d);
      for (let i = 0; i < 36; i++) {
        const a = (i * Math.PI) / 18;
        for (const e of [-1, 1]) {
          const angle = a + e * 0.028;
          const m = new T.Matrix4()
            .makeRotationX(angle)
            .multiply(new T.Matrix4().makeRotationY(e * 0.27))
            .scale(new T.Vector3(1, 0.16, 0.27))
            .setPosition(
              s * tireOffset + e * 0.5,
              Math.cos(angle) * 2.01,
              Math.sin(angle) * 2.01,
            );
          if (!p.groups.has(cube)) p.groups.set(cube, []);
          p.groups.get(cube)!.push({ matrix: m, color: 0x393332 });
        }
        if (i % 3 === 0)
          p.box(
            s * 5.37,
            0.61 * Math.cos(a),
            0.61 * Math.sin(a),
            0.084,
            0.084,
            0.084,
            trim,
          );
      }
    }
    const axle = p.finish();
    axle.position.set(0, axleHeight, z);
    body.add(axle);
    wheels.push(axle);
  }
  const stairs = lower.finish();
  stairs.position.y = -rise;
  shell.add(engineering);
  body.add(shell, service, fixed.finish(), stairs);
  return { body, wheels, stairs, shell, service, engineering };
}
export const outfit = { shirt: 0xe76128, sleeve: 0xff8c37, trim: 0xffdf99, skin: 0xb87851, hair: 0x212e32, pack: 0x464836, legs: dark };
// From the floor to the top of the hair, for the player and everyone aboard.
export const personHeight = 1.8 / verticalMetres;
// How much larger than it is modelled a person is drawn. They stand .045 above the floor.
export const bodyScale = (personHeight - .045) / 1.035;
// How far a larger person sinks so that they still rest on a seat.
export const seatDrop = .41 * (bodyScale - 1);
// From the floor to the eyes of someone standing.
export const eyeHeight = 1.68 / verticalMetres;
// How much larger than life others look in first person. Eyes are at their real
// height, so they are life size.
export const eyeScale = 1;
export function person(wear = outfit) {
  const actor = new T.Group();
  actor.scale.setScalar(bodyScale);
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
  const torso = new Parts();
  torso.box(0, 0.59, 0, 0.35, 0.37, 0.23, wear.shirt);
  torso.box(0, 0.67, 0, 0.36, 0.053, 0.24, wear.trim);
  torso.box(0, 0.85, -0.02, 0.255, 0.25, 0.24, wear.skin);
  torso.box(0, 0.965, 0, 0.3, 0.14, 0.29, wear.hair);
  torso.box(0, 0.92, -0.16, 0.29, 0.045, 0.13, wear.hair);
  torso.box(0, 0.56, 0.15, 0.25, 0.29, 0.13, wear.pack);
  actor.add(torso.finish(new T.MeshStandardMaterial()));
  const limbs = [];
  for (const s of [-1, 1]) {
    const leg = piece(0.093 * s, 0.215, 0, 0.15, 0.43, 0.18, wear.legs);
    const arm = piece(0.218 * s, 0.58, 0, 0.096, 0.355, 0.16, wear.sleeve);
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
  // Held at the waist with the blade reaching ahead of the feet.
  const parts = new Parts();
  parts.box(0, 0, 0, 0.035, 0.62, 0.035, 0x9a6a3c);
  parts.box(0, 0.31, 0, 0.16, 0.04, 0.05, 0x212e32);
  parts.box(0, -0.38, -0.02, 0.3, 0.24, 0.03, 0x4aa3b5);
  const blade = parts.finish(new T.MeshStandardMaterial());
  blade.position.set(0, -0.1, -0.35);
  blade.rotation.x = 0.8;
  const spade = new T.Group();
  spade.position.y = 0.56;
  spade.add(blade);
  spade.visible = false;
  actor.add(spade);
  return { actor, limbs, spade, shadow };
}

export function rearGangway(plan: Layout) {
  const lower = new Parts(), upper = new Parts();
  for (let x = -4; x <= 4; x++) {
    drawLanding(lower,rearStairs,{x,z:8,deck:2},2,plan,x === switchback[0].x);
    // The Habitat wall ends 0.22 below the deck. Tie into the slab at
    // its edge, then deepen the supports outside the window frames.
    if (x % 2 === 0) {
      lower.box(x, -0.19, 7.58, 0.13, 0.05, 0.16, dark);
      lower.box(x, -0.255, 8.07, 0.13, 0.15, 0.82, dark);
    }
  }
  for (const f of rearStairs.flights) {
    const parts = f.end.deck === roofDeck ? upper : lower;
    drawFlight(parts,f,2,"turn");
    drawLanding(parts,rearStairs,f.end,2,plan);
  }
  const base = lower.finish(), top = upper.finish();
  base.position.y = top.position.y = 2 * rise;
  return { base, top };
}

// Mount the enclosure outboard with its service door facing the gangway.
export function powerBoard(id:string,x:number,z:number) {
  const p=new Parts();
  p.box(0,0,0,.48,.42,.18,dark);
  p.box(0,0,.10,.41,.34,.04,0xe69b18);
  p.box(.12,0,.13,.045,.12,.04,steel);
  const board=p.finish();
  board.name=id+".powerBoard";
  board.position.set(x+Math.sign(x)*.10,.55,z);
  board.rotation.y=-Math.sign(x)*Math.PI/2;
  return board;
}

export const radioBeacon=new T.MeshBasicMaterial({color:0xff482a});
function radioMast() {
  const p=new Parts();
  p.box(0,.11,0,.19,.22,.24,dark);
  p.box(0,1.67,0,.055,3.35,.055,steel);
  for(let i=0;i<6;i++)
    p.box(0,3.1,-.45+i*.18,.93-i*.08,.035,.035,dark);
  p.box(0,3.1,0,.04,.04,1.26,dark);
  const mast=p.finish();
  mast.name="radio.mast";
  const beacon=new T.Mesh(new T.BoxGeometry(.09,.09,.09),radioBeacon);
  beacon.position.y=3.36;
  mast.add(beacon);
  mast.position.set(.46,0,6);
  const board=powerBoard("radio",mast.position.x,mast.position.z);
  board.position.sub(mast.position);
  mast.add(board);
  return mast;
}

// Follow the wall mullions up to the rafters, splitting the door bay at the ridge.
function greenhouseGables(frame: Parts, color: number) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const posts = [-4.5, -3.5, -2.5, -1.5, -.5, 0, .5, 1.5, 2.5, 3.5, 4.5];
  const height = (x: number) => 1.36 * (1 - Math.abs(x) / 4.5);
  for (const z of [-7.5, 7.5]) {
    frame.box(0, 1.68, z, 9, .06, .08, color);
    for (let i = 1; i < posts.length; i++) {
      const left = posts[i - 1], right = posts[i];
      const a = height(left), b = height(right);
      if (b > 0) frame.box(right, 1.68 + b / 2, z, .055, b, .08, color);
      // Restart the frost texture at each pane, including the triangular tips.
      const n = positions.length / 3;
      positions.push(left, 1.68, z, right, 1.68, z, right, 1.68 + b, z, left, 1.68 + a, z);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      if (b > 0) indices.push(n, n + 1, n + 2);
      if (a > 0) indices.push(n, n + 2, n + 3);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function roof() {
  const p = new Parts(),
    b = p.box.bind(p),
    glass = new Parts();
  const frame = 0x594838;
  for (const s of [-1, 1]) {
    const tilt = -s * Math.atan(1.36 / 4.5);
    glass.box(s * 2.25, 2.36, 0, 4.7, 0.029, 15, 0xb4efff, tilt);
    b(s * 4.5, 1.68, 0, 0.13, 0.14, 15, frame);
    for (let j = -5; j <= 5; j++)
      b(s * 2.25, 2.36, j * 1.5, 4.72, 0.083, 0.08, frame, tilt);
    b(s * 2.25, 2.39, 0, 0.05, 0.06, 15, frame);
    b(s * 0.53, 0.85, 7.5, 0.08, 1.7, 0.09, gold);
    for (const z of [-4, 0, 4]) {
      // Suspend the lamps from the sloped glazing at their actual height.
      const hangerTop = 3.04 - 1.8 * Math.tan(Math.abs(tilt)) - 0.015;
      b(s * 1.8, (hangerTop + 1.845) / 2, z, 0.03, hangerTop - 1.845, 0.03, dark);
      b(s * 1.8, 1.78, z, 0.52, 0.13, 0.52, 0xc3822c);
      b(s * 1.8, 1.67, z, 0.36, 0.12, 0.36, 0xffe794);
    }
  }
  b(0, 3.06, 0, 0.13, 0.12, 15.15, frame);
  const gables = greenhouseGables(p, frame);
  const g = p.finish(),
    windows = glass.finish();
  const pane = new T.MeshStandardMaterial({
    transparent: true,
    opacity: 0.19,
    depthWrite: false,
    roughness: 0.23,
  });
  pane.userData.zone = "Greenhouse";
  windows.children.forEach((m) => ((m as T.Mesh).material = pane));
  const endGlass = pane.clone();
  endGlass.side = T.DoubleSide;
  endGlass.forceSinglePass = true;
  g.add(windows, new T.Mesh(gables, endGlass));
  g.position.y = rise * 2;
  return g;
}
export function wheelGangs() {
  const parts = new Parts(),
    b = parts.box.bind(parts);
  for (const sign of [-1, 1]) {
    const x = sign * 7;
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
          sign * 6,
          -rise / 2 + 0.2,
          z + i * 0.41,
          0.066,
          2.46,
          0.07,
          gold,
          sign * 0.48,
        );
        b(sign * 6, -rise - 0.19, z + i * 0.4, 3, 0.16, 0.1, steel);
      }
      for (let k = 1; k < 9; k++)
        b(sign * (5.5 + k / 9), (-rise * k) / 9, z, 0.18, 0.07, 0.82, trim);
    }
  }
  return parts.finish();
}
export function fittings() {
  const p = new Parts(),
    b = p.box.bind(p),
    light = new Parts();
  b(-1.5, 1.68, -8.45, 4.25, 0.19, 2.13, gold);
  b(-1.5, 0.69, -9.49, 3.98, 0.06, 0.08, 0x74fdfa);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      b(s * 3.69, -0.68 - i * 0.17, -8.6, 0.062, 0.07, 1.26, 0xaa651c);
    }
    // Mount the amber markers on the headlight housings below the walkways.
    for (let j = -1; j <= 1; j++)
      light.box(s * 3.99 + j * 0.14, 0.21, -9.57, 0.1, 0.09, 0.2, 0xffb244);
  }
  for (let j = 0; j < 4; j++)
    light.box(-2.95 + j * 0.84, 1.71, -9.59, 0.42, 0.09, 0.12, 0xe2ffff);
  const g = p.finish();
  g.add(light.finish(new T.MeshBasicMaterial()));
  return g;
}
function cabLabel(text: string, color: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0c1f2c";
  ctx.fillRect(0, 0, 256, 72);
  ctx.fillStyle = "#" + color.toString(16).padStart(6, "0");
  ctx.textAlign = "center";
  ctx.font = "bold 38px sans-serif";
  ctx.fillText(text, 128, 50, 234);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const label = new T.Mesh(
    new T.PlaneGeometry(1.47, 0.42),
    new T.MeshBasicMaterial({ map }),
  );
  label.rotation.x = -1.02;
  return label;
}
function cabWalls() {
  const group = new T.Group();
  const frame = new Parts();
  const b = frame.box.bind(frame);
  const pane = new T.MeshBasicMaterial({
    transparent: true,
    opacity: 0.23,
    color: 0x64cadd,
    depthWrite: false,
  });
  pane.userData.zone = "Cab";
  function windowPane(parent: T.Group, width: number) {
    const glass = new T.Mesh(new T.BoxGeometry(width, 0.68, 0.018), pane);
    glass.position.y = 1.08;
    parent.add(glass);
    return glass;
  }
  // Rear bulkhead and solid forward side panels.
  b(-2, 0.8, -7.49, 3, 1.6, 0.08, steel);
  for (const x of [-3, -2, -1]) {
    b(x, 0.96, -7.54, 0.88, 0.92, 0.035, dark);
    b(x, 0.96, -7.565, 0.81, 0.85, 0.027, 0x657978);
    b(x, 1.34, -7.59, 0.72, 0.035, 0.03, gold);
  }
  for (const x of [-3.5, 0.5]) {
    b(x, 0.8, -9, 0.07, 1.6, 1, steel);
  }
  group.add(frame.finish());
  const serviceDoor = new T.Group();
  serviceDoor.position.y = -rise;
  const greenhouseDoor = new T.Group();
  greenhouseDoor.position.y = elevation(2);
  const sideDoors = new T.Group();
  group.add(sideDoors);
  const leaves = definitions.homeship.doors.map(({ x, z, axis, name, deck, room, slide }) => {
    const jamb = new T.Group();
    jamb.position.set(x, 0, z);
    if (axis === "x") jamb.rotation.y = -Math.PI / 2;
    const casing = new Parts();
    casing.box(0, 1.535, 0, 1, 0.13, 0.12, dark);
    for (const edge of [-0.49, 0.49])
      casing.box(edge, 0.76, 0, 0.035, 1.52, 0.08, steel);
    jamb.add(casing.finish());
    const panel = new T.Group();
    const leaf = new Parts();
    const paint = axis === "x" ? 0xd99328 : 0x448e8c;
    leaf.box(0, 0.375, 0, 0.98, 0.73, 0.05, paint);
    leaf.box(0, 1.45, 0, 0.98, 0.06, 0.05, paint);
    for (const edge of [-0.44, 0.44])
      leaf.box(edge, 1.08, 0, 0.1, 0.68, 0.05, paint);
    for (const face of [-1, 1]) {
      leaf.box(0, 0.31, face * 0.029, 0.81, 0.42, 0.012, steel);
      leaf.box(0, 0.07, face * 0.03, 0.95, 0.045, 0.015, trim);
      const label = cabLabel(name.toUpperCase(), 0xffda82);
      label.scale.set(0.62, 0.72, 0.72);
      label.position.set(0, 0.31, face * 0.04);
      label.rotation.x = 0;
      label.rotation.y = face === 1 ? 0 : Math.PI;
      panel.add(label);
    }
    const glass = windowPane(panel, 0.78);
    glass.material = pane.clone();
    glass.material.userData.zone = room;
    // The exposed edge travels with the door and stays visible at the
    // pocket mouth. The leaf still travels a full cell for collision checks.
    const finish = new T.MeshLambertMaterial();
    panel.name = name+" door";
    panel.add(leaf.finish(finish));
    const edge = new T.Mesh(new T.BoxGeometry(.20,1.44,.22),new T.MeshLambertMaterial({color:paint}));
    edge.position.y = .74;
    const top = new T.Mesh(new T.BoxGeometry(1,.1,.29),edge.material);
    top.position.y = 1.68;
    panel.add(edge,top);
    const lamp = new T.MeshBasicMaterial();
    const strip = new T.Mesh(new T.BoxGeometry(.72, .07, .14), lamp);
    strip.position.y = 1.58;
    jamb.add(panel, strip);
    (deck === -1 ? serviceDoor : deck === 2 ? greenhouseDoor : Math.abs(x) === 4.5 ? sideDoors : group).add(jamb);
    return {name,slide,panel,finish,glass,edge,top,strip};
  });
  return {
    group, serviceDoor, greenhouseDoor, sideDoors, leaves,
    update(doors: CabDoors, full: boolean) {
      // Lower the walls in the overhead cutaway so the seat and aisle stay visible.
      greenhouseDoor.scale.y = group.scale.y = serviceDoor.scale.y = full ? 1 : 0.26;
      leaves.forEach(({name,slide,panel,edge,top,strip}) => {
        // The model has every homeship door. Others stay shut out of sight.
        const door = doors.leaf(name) ?? {slide, open:0, mode:"Auto"};
        panel.position.x = door.slide * door.open;
        edge.position.x = -.48*door.slide;
        // In cutaway, expose the door's upper surface above the fixed frame.
        // Only the part outside the pocket is visible from above.
        top.visible = !full && door.open<1;
        top.scale.x = 1-door.open;
        top.position.x = -panel.position.x/2;
        edge.scale.y = full ? 1 : 1.21;
        edge.position.y = full ? .74 : .88;
        // Keep the mode indicator visible beside the cutaway surface.
        strip.position.z = full ? 0 : .17;
        strip.scale.z = full ? 1 : .32;
        strip.material.color.setHex(door.mode === "Manual" ? 0x509aff : 0x52fabc);
      });
    },
  };
}
export function cab(send: Send, navigator: Navigator, beatty = false) {
  const p = new Parts(),
    b = p.box.bind(p),
    labels = [];
  // Continuous row from the port gangway across both consoles.
  b(-1.5, -0.1, -8, 4, 0.19, 1, steel);
  for (let x = -3; x <= 0; x++)
    for (const z of [-8, -9]) b(x, 0.01, z, 0.99, 0.03, 0.99, 0x526367);
  const extension = new Parts();
  extension.box(-4.5, 0, -8, 2, 0.045, 0.96, 0x82653f);
  for (const x of [-5.44, -4.5, -3.56])
    extension.box(x, 0.29, -8.46, 0.055, 0.63, 0.06, gold);
  extension.box(-4.5, 0.6, -8.46, 2, 0.06, 0.06, gold);
  extension.box(-5.45, 0.6, -8, 0.05, 0.06, 1, gold);
  const glass = new T.Mesh(
    new T.BoxGeometry(4, 1.5, 0.06),
    new T.MeshBasicMaterial({
      color: 0x40b9cc,
      transparent: true,
      opacity: 0.28,
    }),
  );
  glass.material.userData.zone = "Cab";
  glass.position.set(-1.5, 0.76, -9.54);
  labels.push(glass);
  b(-1.5, 1.54, -9.54, 4, 0.14, 0.12, steel);
  for (const x of [-3.5, -1.5, 0.5]) b(x, 0.81, -9.51, 0.09, 1.65, 0.12, gold);

  b(0.49, 0.03, -8, 0.11, 0.04, 0.95, gold);
  const patio = cabLabel("PATIO →", gold);
  patio.position.set(1.48, 0.048, -8);
  patio.rotation.x = -Math.PI / 2;
  const ladder = cabLabel("↑ STEPS", gold);
  ladder.position.set(2, 0.06, -9);
  ladder.rotation.x = -Math.PI / 2;
  extension.box(-4.5,-.1,-8,2,.19,1,steel);

  const sign = cabLabel("CAB   ↑", gold);
  sign.position.set(0, 0.06, -6.7);
  sign.rotation.x = -Math.PI / 2;
  const port = cabLabel("CAB   →", gold);
  port.position.set(-4.5, 0.06, -8);
  port.rotation.x = -Math.PI / 2;
  const g = p.finish();
  const truckOnly = extension.finish();
  truckOnly.add(patio,ladder,port);
  g.add(...labels, sign, truckOnly);
  const walls = cabWalls();
  g.add(walls.group);
  // The bow and patio doors belong to the truck's outboard walkways.
  for (const leaf of walls.leaves) {
    const jamb = leaf.panel.parent!;
    if (jamb.position.z === -7.5 && jamb.position.x !== 0) walls.sideDoors.add(jamb);
  }
  return { ...furnishCab(g,send,navigator,beatty), walls, truckOnly };
}

function furnishCab(root: T.Group, send: Send, navigator: Navigator, beatty: boolean) {
  const stick=new T.Group();
  const survivor:SurvivorDisplay={};
  const updates: ((j: Journey) => void)[] = [];
  const faces:T.MeshBasicMaterial[]=[];
  const groups = new Map<Target, T.Group>();
  const disc = new T.CylinderGeometry(0.5, 0.5, 1, 12);
  const red = 0xe94724,
    wood = 0x93522e;
  function mount(id: Target, p: Parts, x: number, z: number) {
    const mat = new T.MeshLambertMaterial();
    const group = p.finish(mat);
    group.position.set(x, 0, z);
    group.userData.target = id;
    groups.set(id, group);
    root.add(group);
    return group;
  }
  for (const id of ["dash", "nav", "solar", "map", "seat"] as const) {
    const { x, z, width: w, depth: d } = cabItems[id];
    const p = new Parts(),
      b = p.box.bind(p);
    if (id === "seat") {
      b(0, 0.2, 0, 0.34, 0.36, 0.36, steel);
      b(0, 0.39, 0, w, 0.13, d, wood);
      b(0, 0.48, -0.07, 0.53, 0.08, 0.52, 0xcf8045);
      b(0, 0.7, 0.275, 0.6, 0.61, 0.15, wood);
      b(0, 0.98, 0.26, 0.39, 0.17, 0.15, 0xc77a49);
      for (const s of [-1, 1]) b(0.29 * s, 0.56, 0, 0.07, 0.14, 0.5, dark);
      mount(id, p, x, z);
      continue;
    }
    const table = id === "map",
      solar = id === "solar",
      nav = id === "nav";
    const color = table ? wood : solar ? gold : steel;
    b(0, 0.35, 0, w - 0.06, 0.65, d - 0.05, table ? 0x603825 : dark);
    b(0, 0.68, 0, w, 0.13, d, color);
    for (let i = -2; i <= 2; i++)
      b(i * 0.115, 0.42, d / 2 - 0.02, 0.065, 0.21, 0.025, color);
    const display = instruments(
      id,
      table ? 0.81 : nav ? 0.76 : 0.85,
      table ? 0.47 : nav ? 0.28 : solar ? 0.31 : 0.37,
      beatty, send, navigator, solar ? survivor : undefined,
    );
    if (solar) {
      display.face.rotation.x+=.62;
      const bezel=new T.Mesh(new T.BoxGeometry(.88,.34,.035),new T.MeshStandardMaterial({color:dark}));
      bezel.position.z=-.019;
      display.face.add(bezel);
      display.face.name="Survivor display";
    }
    display.face.position.set(0, solar ? .935 : .75, nav ? -0.01 : solar ? -.105 : table ? 0 : -0.05);
    updates.push(display.update);
    if(!table) faces.push(display.face.material);
    if (table) {
      for (let i = -4; i <= 4; i++)
        b(i * 0.1, 0.746, 0, 0.002, 0.002, d, 0x512c20);
      const cover = new T.Mesh(
        new T.BoxGeometry(0.84, 0.016, 0.495),
        new T.MeshBasicMaterial({
          color: 0xb8faff,
          transparent: true,
          opacity: 0.14,
        }),
      );
      cover.position.set(x, 0.762, z);
      cover.userData.target = id;
      root.add(cover);
    } else if (solar) {
      b(0,.839,-.16,.65,.188,.065,dark);
      for (const i of [-1, 0, 1]) {
        b(
          0.32 + i * 0.045,
          0.53,
          d / 2 - 0.01,
          0.024,
          0.4,
          0.02,
          i === 0 ? dark : rust,
        );
        b(
          0.21 + i * 0.045,
          0.33,
          d / 2 - 0.01,
          0.25,
          0.024,
          0.02,
          i === 0 ? dark : rust,
        );
      }
    } else {
      b(0, 0.72, -d / 2 + 0.02, w, 0.13, 0.04, trim);
      if (nav) {
        b(0, 0.77, 0.2, 0.18, 0.05, 0.18, dark, 0, disc);
        const lever=new Parts();
        lever.box(0,0.11,0,0.055,0.23,0.055,steel);
        lever.box(0,0.22,0,0.12,0.105,0.12,dark,0,disc);
        lever.box(0,0.245,0,0.122,0.015,0.122,gold,0,disc);
        stick.add(lever.finish());
        stick.position.set(x,0.78,z+0.2);
        stick.userData.target="nav";
        root.add(stick);
      }
    }
    mount(id, p, x, z).add(display.face);
  }
  const speaker=new T.Vector3(.152,.051,0);
  const overhead=new T.Group();
  root.add(overhead);
  function monitor(id:"radio"|"weather",canvas:HTMLCanvasElement){
    const radio=id==="radio";
    const {left,right}=targets[id];
    const width=right-left;
    const housing=new Parts();
    const black=0x10191e;
    const height=radio ? .194:.282;
    housing.box(0,0,-.049,width,height,.09,radio?0x22272a:dark);
    housing.box(0,radio ? .125:.15,-.06,.12,radio ? .08:.055,.05,steel);
    housing.box(0,-height/2,-.046,width-.01,.009,.075,radio?black:gold);
    if(!radio){
      housing.box(-.232,0,-.049,.184,height,.09,steel);
      housing.box(.225,0,-.049,.17,height,.09,steel);
    }
    if(radio){
      const box=housing.box.bind(housing);
      const knob=new T.CylinderGeometry(.5,.5,1,32).rotateX(Math.PI/2);
      const charcoal=0x34393d, silver=0x899699;
      box(-.047,.002,0,.186,.128,.015,black);
      for(const side of [-1,1]) box(side*.208,0,.002,.013,.194,.019,black);
      function dial(x:number,y:number,size:number){
        box(x,y,.004,size,size,.016,silver,0,knob);
        box(x,y,.018,size*.91,size*.91,.025,black,0,knob);
        box(x,y,.031,size*.74,size*.74,.004,charcoal,0,knob);
        box(x,y+size*.29,.034,.003,size*.18,.003,trim);
      }

      dial(.076,.042,.035);
      dial(.076,-.04,.035);
      for(let k=-4;k<=4;k++) box(speaker.x,speaker.y+k*.007,0,.079,.004,.011,black);
      function key(x:number,y:number,color=charcoal){
        box(x,y,.005,.026,.014,.016,color);
        box(x,y,.014,.012,.002,.002,trim);
      }
      for(let k=0;k<6;k++) key(-.123+k*.031,-.077);
      key(-.172,-.077);
      key(.076,0);
      key(.076,-.077);
      box(-.1,.08,.001,.075,.009,.011,silver);
      for(let k=0;k<5;k++) box(-.016+k*.014,.08,.003,.01,.005,.012,k===0?gold:black);
    }
    const unit=housing.finish(new T.MeshLambertMaterial());
    unit.position.set((left+right)/2,1.435,-9.29);
    if(radio) speaker.add(unit.position);
    unit.userData.target=id;
    unit.name=id+".receiver";
    groups.set(id,unit);
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    const face=new T.Mesh(new T.PlaneGeometry(radio ? .173 : .26,radio ? .115 : .26),new T.MeshBasicMaterial({map:texture}));
    if(radio) face.position.set(-.047,.002,.009);
    face.name=id+".display";
    unit.add(face);
    overhead.add(unit);
    return texture;
  }
  const radarMap=monitor("weather",document.querySelector<HTMLCanvasElement>("#scope")!);
  const barometer=groups.get("weather")!;
  const beacon=new T.Mesh(new T.BoxGeometry(.23,.035,.05),new T.MeshBasicMaterial({color:0x500b0b}));
  beacon.name="cab.warningLamp";
  beacon.position.set(0,-.163,-.018);
  barometer.add(beacon);
  const radioMap=monitor("radio",document.querySelector<HTMLCanvasElement>("#spectrum")!);
  function radioDial(name:string,x:number,y:number,r:number) {
    const mount=new T.Group();
    mount.position.set(x,y,0);
    mount.name="radio."+name;
    groups.get("radio")!.add(mount);
    const parts=new Parts();
    const cylinder=new T.CylinderGeometry(1,1,1,40).rotateX(Math.PI/2);
    parts.box(0,0,.006,r,r,.018,0x899699,0,cylinder);
    parts.box(0,0,.022,r*.91,r*.91,.027,0x10191e,0,cylinder);
    parts.box(0,0,.036,r*.78,r*.78,.004,0x34393d,0,cylinder);
    for(let k=0;k<32;k++){
      const a=k*Math.PI/16;
      parts.box(-r*.91*Math.sin(a),r*.91*Math.cos(a),.023,.003,.004,.024,0x485053,a);
    }
    const grip=parts.finish();
    const mark=new T.Mesh(new T.BoxGeometry(.005,r*.62,.003),new T.MeshBasicMaterial({color:0xffdc83}));
    mark.position.set(0,r*.43,.039);
    grip.add(mark);
    mount.add(grip);
    const canvas=document.createElement("canvas");
    canvas.width=256; canvas.height=84;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#102128"; ctx.fillRect(0,0,256,84);
    ctx.fillStyle="#ffe8bc"; ctx.textAlign="center"; ctx.font="bold 77px monospace";
    ctx.fillText(name,128,68);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const label=new T.Mesh(new T.PlaneGeometry(2*r,.65*r),new T.MeshBasicMaterial({map}));
    label.position.set(0,r*1.35,.009);
    mount.add(label);
    return {mount,grip,r};
  }
  const radioDials={volume:radioDial("VOL",-.171,-.012,.03),tuning:radioDial("TUNE",.152,-.035,.043)};
  const outline = new T.Box3Helper(new T.Box3(), 0xfff191);
  root.add(outline);
  function update(j: Journey, selected?: Target) {
    stick.rotation.x=-j.throttle*0.55;
    stick.rotation.z=-j.steering*0.5;
    for (const draw of updates) draw(j);
    const night=j.lights.cab==="Red" && j.bus.delivered.dome>0;
    for(const face of faces)face.color.setHex(night?0xff6652:0xffffff);
    outline.visible = !!selected;
    for (const [id, g] of groups) {
      const mat = (g.children[0] as T.Mesh).material as T.MeshLambertMaterial;
      mat.emissive.setHex(id === selected ? 0x594919 :
        night && id!=="map" ? 0x380704 : 0);
      if (id === selected) outline.box.setFromObject(g).expandByScalar(0.012);
    }
  }
  return { root, survivor, radioDials, update, stick, overhead, speaker, radarMap, radioMap, barometer, beacon };
}
