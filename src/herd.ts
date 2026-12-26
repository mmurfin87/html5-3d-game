import { chance } from "./chance.ts";
import type { Point } from "./roaming.ts";

// A herd is a crowd of zombies with nobody near enough to tell them apart. It walks
// as one. Each member is only a place in it, with no mind of its own and nothing to
// work out from one tick to the next. Whoever comes close finds a zombie there.

// Within this of the truck or of anyone on foot, a zombie is its own. Units.
export const ring = 40;
// Beyond this, one with nothing on its mind goes back to being part of a herd.
export const parting = 55;
// A herd this far from everyone is gone, and a handful of stragglers sooner, as a
// zombie by itself would be.
export const forgotten = 300;
export const lost = (h: Herd) => h.left < 8 ? 125 : forgotten;
// How many zombies all the herds may hold between them, and how many herds.
export const multitude = 6000;
export const mostHerds = 64;
// How far a straggler can be from the edge of a herd and still fall in with it.
const reach = 12;
// Nobody stands closer to another than this, and a herd of one covers `room` squared.
const gap = 0.6, room = 0.62;
// Units a second. Whoever is faster holds back until it is on its own.
const pace = 1.45;

export type Herd = {
  readonly id: number; // Its own for as long as the page or the server runs.
  // The middle of it, beside the vehicle as everything outside is.
  x: number;
  z: number;
  turn: number; // How far round the ground has carried its members' places.
  heading: number; // The way it walks.
  moving: number; // From 0, standing, up to 1.
  phase: number; // The stride they share. Each is this far through its own, plus `beat`.
  turnIn: number; // Seconds before it wanders another way.
  target?: Point; // What it has noticed.
  held?: Point; // What it may come no nearer to, while there is no room for more of its own.
  radius: number; // Out to the furthest place in it.
  left: number; // Members still in it.
  readonly size: number; // How tall they are drawn.
  // The level of the ground under its middle, and how that slopes along its own axes.
  rise: number;
  slopeX: number;
  slopeZ: number;
  // Each member's place, in the herd's own frame, and what is its own about it.
  ox: Float32Array;
  oz: Float32Array;
  beat: Float32Array;
  sway: Float32Array; // How far it faces from the way the herd walks.
  pace: Float32Array; // How fast it walks by itself.
  ids: Int32Array;
  out: Uint8Array; // Set for a place nobody is in.
  // Counts up whenever someone joins or leaves, for whoever draws it.
  changes: number;
  shaped: number; // And whenever a place in it is somewhere new.
};

let made = 0;
const empty = (places: number, x: number, z: number, heading: number, size: number, id = ++made, turnIn = 6 + chance() * 12): Herd => ({
  id, x, z, turn: 0, heading, moving: 1, phase: 0, turnIn, radius: 0, left: 0, size,
  rise: 0, slopeX: 0, slopeZ: 0,
  ox: new Float32Array(places), oz: new Float32Array(places), beat: new Float32Array(places),
  sway: new Float32Array(places), pace: new Float32Array(places), ids: new Int32Array(places),
  out: new Uint8Array(places).fill(1), changes: 0, shaped: 0,
});

// Scatter them as a crowd stands: pressed together in knots, thin between, ragged at
// the edge, and nobody on top of anybody.
function scatter(h: Herd, count: number) {
  const waves = Array.from({ length: 3 }, () => {
    const way = chance() * full, long = 5 + chance() * 9;
    return { x: Math.cos(way) * full / long, z: Math.sin(way) * full / long, phase: chance() * full };
  });
  const lobes = [chance() * full, chance() * full];
  for (let reach = room * Math.sqrt(count) + 0.5; ; reach *= 1.1) {
    // Squares too small for two to stand in, so each holds the number of whoever is there.
    const side = gap / Math.SQRT2, across = Math.ceil(2.8 * reach / side) + 8, taken = new Int32Array(across * across).fill(-1);
    const square = (v: number) => Math.floor(v / side) + (across >> 1);
    let i = 0;
    for (let tries = 0; i < count && tries < 40 * count; tries++) {
      const way = chance() * full;
      const r = reach * Math.sqrt(chance()) * (1 + 0.22 * Math.sin(3 * way + lobes[0]) + 0.13 * Math.sin(5 * way + lobes[1]));
      const x = Math.sin(way) * r, z = Math.cos(way) * r;
      const thick = 0.5 + 0.3 * waves.reduce((sum, w) => sum + Math.cos(w.x * x + w.z * z + w.phase), 0);
      if (chance() > Math.max(0.04, thick)) continue;
      const cx = square(x), cz = square(z);
      let clear = true;
      for (let u = cx - 2; clear && u <= cx + 2; u++) for (let v = cz - 2; clear && v <= cz + 2; v++) {
        const j = taken[u * across + v];
        if (j >= 0 && Math.hypot(h.ox[j] - x, h.oz[j] - z) < gap) clear = false;
      }
      if (!clear) continue;
      taken[cx * across + cz] = i;
      h.ox[i] = x;
      h.oz[i] = z;
      i++;
    }
    // Otherwise they did not fit, so give them more ground and start again.
    if (i === count) break;
  }
  for (let i = 0; i < count; i++) h.radius = Math.max(h.radius, Math.hypot(h.ox[i], h.oz[i]));
}

// A new herd of `count`, numbered from `first`.
export function gather(at: Point, heading: number, first: number, count: number, size: number): Herd {
  const h = empty(count, at.x, at.z, heading, size);
  scatter(h, count);
  for (let i = 0; i < count; i++) {
    h.pace[i] = 1.2 * (0.65 + chance() * 1.55);
    h.beat[i] = chance() * 6;
    h.sway[i] = (chance() - 0.5) * 0.6;
    h.ids[i] = first + i;
    h.out[i] = 0;
  }
  h.left = count;
  return h;
}

// Where a member is.
export function place(h: Herd, i: number, to: Point = { x: 0, z: 0 }) {
  const c = Math.cos(h.turn), s = Math.sin(h.turn);
  to.x = h.x + h.ox[i] * c + h.oz[i] * s;
  to.z = h.z - h.ox[i] * s + h.oz[i] * c;
  return to;
}

// From the nearest edge of it. Zero for anything in among them.
export const edge = (h: Herd, p: Point) => Math.max(0, Math.hypot(p.x - h.x, p.z - h.z) - h.radius);

// One of them is its own from now on, or dead.
export function leave(h: Herd, i: number) {
  if (h.out[i]) return;
  h.out[i] = 1;
  h.left--;
  h.changes++;
}

const full = Math.PI * 2;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

function grow(h: Herd) {
  const places = h.out.length, more = Math.max(16, places * 2);
  for (const key of ["ox", "oz", "beat", "sway", "pace"] as const) {
    const longer = new Float32Array(more);
    longer.set(h[key]);
    h[key] = longer;
  }
  const ids = new Int32Array(more), out = new Uint8Array(more).fill(1);
  ids.set(h.ids);
  out.set(h.out);
  Object.assign(h, { ids, out });
  return places;
}

// Take in a zombie where it stands, as it walks.
export function join(h: Herd, a: { id: number; x: number; z: number; yaw: number; phase: number; speed: number }) {
  let i = h.out.indexOf(1);
  if (i < 0) i = grow(h);
  const c = Math.cos(h.turn), s = Math.sin(h.turn), dx = a.x - h.x, dz = a.z - h.z;
  h.ox[i] = dx * c - dz * s;
  h.oz[i] = dx * s + dz * c;
  h.beat[i] = ((a.phase - h.phase) % full + full) % full;
  h.sway[i] = Math.max(-0.3, Math.min(0.3, wrap(a.yaw - h.heading)));
  h.pace[i] = a.speed;
  h.ids[i] = a.id;
  h.out[i] = 0;
  h.left++;
  h.radius = Math.max(h.radius, Math.hypot(h.ox[i], h.oz[i]));
  h.changes++;
  h.shaped++;
}

// The herd for a straggler to fall in with, or a new one around it if there is room for another.
export function home(herds: Herd[], a: Point & { heading: number }, size: number) {
  let best: Herd | undefined, near = reach;
  for (const h of herds) {
    const d = edge(h, a);
    if (d >= near) continue;
    near = d;
    best = h;
  }
  // Stragglers found no more than half the herds, to leave room for those that come.
  if (best || herds.length >= mostHerds / 2) return best;
  const h = empty(16, a.x, a.z, a.heading, size);
  herds.push(h);
  return h;
}

// Go along with the ground as it passes under the vehicle. See `moveGround`.
export function carry(h: Herd, scroll: number, motion?: { elements: ArrayLike<number> }) {
  if (!motion) {
    h.z += scroll;
    return;
  }
  const m = motion.elements, { x, z } = h, yaw = Math.atan2(m[8], m[0]);
  h.x = m[0] * x + m[8] * z + m[12];
  h.z = m[2] * x + m[10] * z + m[14];
  h.turn += yaw;
  h.heading += yaw;
}

// Walk on: toward what it has noticed, or wherever it was wandering.
export function walk(h: Herd, dt: number) {
  const { target, held } = h;
  if (target) h.heading += wrap(Math.atan2(target.x - h.x, target.z - h.z) - h.heading) * (1 - Math.exp(-2 * dt));
  else if ((h.turnIn -= dt) <= 0) {
    h.heading += (chance() - 0.5) * 1.6;
    h.turnIn = 6 + chance() * 12;
  }
  let vx = Math.sin(h.heading), vz = Math.cos(h.heading);
  if (held) {
    // Stand, or slide past, sooner than press in on whoever that is.
    const dx = held.x - h.x, dz = held.z - h.z, d = Math.hypot(dx, dz) || 1, toward = (vx * dx + vz * dz) / d;
    if (toward > 0) {
      vx -= toward * dx / d;
      vz -= toward * dz / d;
    }
  }
  const going = Math.hypot(vx, vz);
  h.moving += (going - h.moving) * (1 - Math.exp(-4 * dt));
  h.x += vx * pace * dt;
  h.z += vz * pace * dt;
  // Shuffle on the spot, or stride as a zombie walking by itself does.
  h.phase = (h.phase + dt * Math.max(1, h.moving * 4 * pace / h.size)) % full;
}

// Lay it on the ground it has reached, easing so that a kerb does not jolt all of them.
export function level(h: Herd, rise: (x: number, z: number) => number, k = 1) {
  const c = Math.cos(h.turn), s = Math.sin(h.turn), d = Math.max(2, h.radius * 0.7);
  const at = (x: number, z: number) => rise(h.x + x * c + z * s, h.z - x * s + z * c);
  const east = at(d, 0), west = at(-d, 0), north = at(0, d), south = at(0, -d);
  h.rise += ((at(0, 0) + east + west + north + south) / 5 - h.rise) * k;
  h.slopeX += ((east - west) / (2 * d) - h.slopeX) * k;
  h.slopeZ += ((north - south) / (2 * d) - h.slopeZ) * k;
}
// How high the ground is taken to be under a member.
export const ground = (h: Herd, i: number) => h.rise + h.slopeX * h.ox[i] + h.slopeZ * h.oz[i];

// What a server says of a herd, besides where it has walked to: how it lies, the
// places in it and which of those are empty. Places are told a few dozen to a line,
// so that one zombie falling in costs a line and not the whole herd.
// `lie` is how far round its places are on the map, how the ground slopes along its
// axes, how far out it reaches, how tall they are and how many places there are.
export type HerdNews = { lie: number[]; places: string[]; out: number[] };
const line = 64;
const digits = (n: number, unit: number) => (Math.round(n * unit) || "").toString(36);
const told = new WeakMap<Herd, { changes: number; shaped: number; places: string[]; out: number[] }>();
export function tell(h: Herd, lies = 0): HerdNews {
  const slots = h.out.length;
  let was = told.get(h);
  if (!was || was.shaped !== h.shaped || was.places.length !== Math.ceil(slots / line)) {
    const places: string[] = [];
    for (let from = 0; from < slots; from += line) {
      const members: string[] = [];
      // Numbers mostly run on from one to the next.
      for (let i = from; i < Math.min(slots, from + line); i++)
        members.push([digits(h.ox[i], 100), digits(h.oz[i], 100), digits(h.beat[i], 20), digits(h.sway[i], 50), digits(h.ids[i] - (i > from ? h.ids[i - 1] : 0), 1)].join());
      places.push(members.join(";"));
    }
    was = { changes: -1, shaped: h.shaped, places, out: [] };
    told.set(h, was);
  }
  if (was.changes !== h.changes) {
    was.out = Array.from({ length: Math.ceil(slots / 32) }, () => 0);
    for (let i = 0; i < slots; i++) if (h.out[i]) was.out[i >> 5] = (was.out[i >> 5] | 1 << (i & 31)) >>> 0;
    was.changes = h.changes;
  }
  const round = (n: number, unit: number) => Math.round(n * unit) / unit;
  return { lie: [round(wrap(h.turn + lies), 1000), round(h.slopeX, 100), round(h.slopeZ, 100), round(h.radius, 100), h.size, slots], places: was.places, out: was.out };
}
// The same herd on a copy of that world: `old`, brought up to date, or a new one.
const heard = new WeakMap<Herd, string[]>();
export function heed(news: HerdNews, id: number, old?: Herd): Herd {
  const [, slopeX, slopeZ, radius, size, slots] = news.lie;
  // Out of sight until it is told where it is.
  let h = old;
  if (!h || h.out.length !== slots) h = Object.assign(empty(slots, 1e6, 0, 0, size, id, 0), old && { x: old.x, z: old.z, turn: old.turn, heading: old.heading, phase: old.phase, rise: old.rise });
  const lines = heard.get(h) ?? [];
  heard.set(h, lines);
  let changed = false;
  news.places.forEach((text, n) => {
    if (lines[n] === text) return;
    lines[n] = text;
    changed = true;
    let id = 0;
    text.split(";").forEach((member, j) => {
      const i = n * line + j, [ox, oz, beat, sway, next] = member.split(",").map((part) => part ? parseInt(part, 36) : 0);
      h.ox[i] = ox / 100;
      h.oz[i] = oz / 100;
      h.beat[i] = beat / 20;
      h.sway[i] = sway / 50;
      h.ids[i] = id += next;
    });
  });
  let left = 0;
  for (let i = 0; i < slots; i++) {
    const gone = news.out[i >> 5] >>> (i & 31) & 1;
    if (h.out[i] !== gone) changed = true;
    h.out[i] = gone;
    left += 1 - gone;
  }
  Object.assign(h, { left, radius, slopeX, slopeZ });
  if (changed) h.changes++;
  return h;
}
