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
  // How its members go round what is in their way. See `survey`.
  frame?: Frame;
  flow?: Point; // The way it goes on the map, coming round slowly when it turns.
  course?: number; // The same as an angle on the map, in steps, which the lanes are drawn for.
  lanes?: Lanes;
  balked?: number; // Seconds until it may turn from a wall again.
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
  h.balked = Math.max(0, (h.balked ?? 0) - dt);
  // Having turned from a wall, it keeps on along it for a while. See `balk`.
  if (balk(h)) h.turnIn = 5 + chance() * 8;
  else if (target) {
    if (!h.balked) h.heading += wrap(Math.atan2(target.x - h.x, target.z - h.z) - h.heading) * (1 - Math.exp(-2 * dt));
  } else if ((h.turnIn -= dt) <= 0) {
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

// Buildings and scenery. A herd's places are fixed in it, and would carry its members
// through walls. So a herd keeps a picture of what is solid around it, and each
// member stands where its place is pressed to by that picture, with no memory of its
// own. The same herd and the same map give the same answer anywhere, which is what
// lets a server and its browsers agree with hardly a word about it.
//
// The picture is of lanes. Looking the way the herd goes, each solid thing has one
// line through it where the herd parts: whoever is left of that goes round it on
// the left, all the way, and the rest on the right. On each line across the herd it
// blocks a stretch from side to side, and members are pressed sideways out of the
// blocked stretches into what is free between them. Ahead of it the stretch narrows
// to nothing, like the bow of a ship, so that they part before they meet it, and
// behind it likewise.
//
// A herd cannot part round what is much longer than it is wide. It turns to walk
// along that instead, and any of its members who do meet it are put out of it at the
// nearest place, whichever way the herd is going. See `balk` and `shove`.

type Part = { x: number; z: number; toX: number; toZ: number; radius: number };
// A post, or a wall from one end to the other. A building is several, taken as one.
export type Solid = readonly Part[];
// The ground as a herd needs it: where a place beside the vehicle is on the map, in
// the units zombies walk in, and what is solid near a place on the map.
export type Footing = { onMap(p: Point): Point; solids(onMap: Point, reach: number): Solid[] };
// The middle of the herd on the map, and which way its own two axes lie there.
type Frame = { x: number; z: number; ax: number; az: number; bx: number; bz: number };
// Something too long to part round: the buildings in it, each all the way round,
// and whatever else, with a circle that holds all of it.
type Long = { x: number; z: number; reach: number; rings: Solid[]; loose: Part[] };
type Lanes = {
  solids: Solid[]; // Those that touch are already one. See `gathered`.
  // Which of them the herd parts round, and which are too long for that.
  small: Solid[]; long: Long[];
  // Where on the map they were looked for, and for a herd of what size.
  cell: string; radius: number;
  // The lines across, drawn when someone first needs to know where a member stands.
  drawn?: Drawn;
};
type Drawn = {
  // What these were drawn for: the way of the herd, and how far along that it was.
  course: number; fx: number; fz: number; step: number;
  from: number; // How far along the first line is.
  // For each line across, the blocked stretches from one side to the other, in
  // order: where each begins, where it ends, and where in it they part.
  lines: Float32Array[];
};
// Half a body, kept clear of every wall. A way through narrower than `aisle` is none.
const body = 0.35, aisle = 0.3;
// How far apart the lines across are, how far past the herd's edge they go, and how
// far the herd walks before they are drawn again.
const pitch = 0.5, beyond = 10, tread = 4;
// How far ahead of something they begin to part at most, and how far past it they
// have closed up again.
const bow = 12, stern = 8, spare = Math.ceil(bow / pitch);
// How fast the lanes come round when the herd turns, in radians a second, and how
// many courses there are to a radian.
const veer = 0.6, courses = 50;
// How often the herd looks about, in map units.
const plot = 6;
const clear = new Float32Array(0);

// How far a point is from the middle line of a part.
const off = (x: number, z: number, p: Part) => {
  const dx = p.toX - p.x, dz = p.toZ - p.z, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - p.x - t * dx, z - p.z - t * dz);
};
const side = (p: Part, x: number, z: number) => (p.toX - p.x) * (z - p.z) - (p.toZ - p.z) * (x - p.x);
// How much room there is between two parts.
const between = (a: Part, b: Part) =>
  side(a, b.x, b.z) * side(a, b.toX, b.toZ) < 0 && side(b, a.x, a.z) * side(b, a.toX, a.toZ) < 0 ? 0
    : Math.min(off(b.x, b.z, a), off(b.toX, b.toZ, a), off(a.x, a.z, b), off(a.toX, a.toZ, b)) - a.radius - b.radius;
// Solids with no way between them, as one: each as the solids it is made of.
function gathered(solids: Solid[]): Solid[][] {
  const rounds = solids.map((parts) => {
    const x = parts.reduce((sum, p) => sum + p.x + p.toX, 0) / parts.length / 2, z = parts.reduce((sum, p) => sum + p.z + p.toZ, 0) / parts.length / 2;
    return { x, z, reach: Math.max(...parts.map((p) => Math.max(Math.hypot(p.x - x, p.z - z), Math.hypot(p.toX - x, p.toZ - z)) + p.radius)) };
  });
  const group = solids.map((_, i) => i), top = (i: number): number => group[i] === i ? i : group[i] = top(group[i]);
  for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
    const a = rounds[i], b = rounds[j], narrow = 2 * body + aisle;
    if (top(i) === top(j) || Math.hypot(a.x - b.x, a.z - b.z) > a.reach + b.reach + narrow) continue;
    if (solids[i].some((p) => solids[j].some((q) => between(p, q) < narrow))) group[top(i)] = top(j);
  }
  const out = new Map<number, Solid[]>();
  solids.forEach((parts, i) => out.set(top(i), [...out.get(top(i)) ?? [], parts]));
  return [...out.values()];
}
// How long something is, the longest way across it.
function length(parts: Solid) {
  let most = 0;
  for (let turn = 0; turn < 8; turn++) {
    const c = Math.cos(turn * Math.PI / 8), s = Math.sin(turn * Math.PI / 8);
    let min = Infinity, max = -Infinity;
    for (const p of parts) for (const at of [p.x * c + p.z * s, p.toX * c + p.toZ * s]) {
      min = Math.min(min, at - p.radius);
      max = Math.max(max, at + p.radius);
    }
    most = Math.max(most, max - min);
  }
  return most;
}
// Whether these go all the way round something, each from where the last ended.
const closed = (parts: Solid) => parts.length > 2 && parts.every((p, k) => {
  const next = parts[(k + 1) % parts.length];
  return Math.hypot(p.toX - next.x, p.toZ - next.z) < 1e-6;
});
function long(pieces: Solid[]): Long {
  const ends = pieces.flat(), x = ends.reduce((sum, p) => sum + p.x + p.toX, 0) / ends.length / 2, z = ends.reduce((sum, p) => sum + p.z + p.toZ, 0) / ends.length / 2;
  return { x, z, reach: Math.max(...ends.map((p) => Math.max(Math.hypot(p.x - x, p.z - z), Math.hypot(p.toX - x, p.toZ - z)) + p.radius)),
    rings: pieces.filter(closed).sort((a, b) => order(a[0], b[0])), loose: joined(pieces.filter((piece) => !closed(piece)).flat().sort(order)) };
}
// Lengths of wall laid end to end in one line, as one length. Left as they are,
// whoever is put out of the end of one is put into the next.
function joined(parts: Part[]): Part[] {
  const out: Part[] = [];
  for (const p of parts) {
    const dx = p.toX - p.x, dz = p.toZ - p.z, long = Math.hypot(dx, dz);
    const on = long ? out.find((q) => {
      if (q.radius !== p.radius || q.toX === q.x && q.toZ === q.z) return false;
      const qx = q.toX - q.x, qz = q.toZ - q.z, far = Math.hypot(qx, qz), across = (x: number, z: number) => Math.abs((x - q.x) * qz - (z - q.z) * qx) / far;
      if (across(p.x, p.z) > 1e-6 || across(p.toX, p.toZ) > 1e-6) return false;
      // How far along it each end is, and whether they meet.
      const a = ((p.x - q.x) * qx + (p.z - q.z) * qz) / far, b = ((p.toX - q.x) * qx + (p.toZ - q.z) * qz) / far;
      if (Math.min(a, b) > far + 1e-6 || Math.max(a, b) < -1e-6) return false;
      const from = Math.min(0, a, b), to = Math.max(far, a, b), ux = qx / far, uz = qz / far, { x, z } = q;
      Object.assign(q, { x: x + ux * from, z: z + uz * from, toX: x + ux * to, toZ: z + uz * to });
      return true;
    }) : undefined;
    if (!on) out.push({ ...p });
  }
  // Two that each met a third may now meet each other.
  return out.length < parts.length ? joined(out) : out;
}
// Always in the same order, wherever they were found in.
const order = (a: Part, b: Part) => a.x - b.x || a.z - b.z || a.toX - b.toX || a.toZ - b.toZ;
// Out of whatever is too long to part round, to the nearest place outside it. This
// goes by where someone is and nothing else, so nobody is moved by the herd turning.
function shove(p: Point, all: Long[]) {
  // Out of one thing may be into the next, so it takes the shortest way out of
  // whatever it is in, a few times over.
  for (let again = 0; again < 20; again++) {
    let least = Infinity, toX = 0, toZ = 0;
    const out = (ex: number, ez: number, k: number) => {
      const x = ex + (p.x - ex) * k, z = ez + (p.z - ez) * k, far = Math.hypot(x - p.x, z - p.z);
      if (far < least) [least, toX, toZ] = [far, x, z];
    };
    for (const l of all) {
      // Nearly everyone is nowhere near it, and this is asked for each of them every tick.
      const far = l.reach + body, lx = p.x - l.x, lz = p.z - l.z;
      if (lx * lx + lz * lz > (far + 1e-6) ** 2 || Math.hypot(lx, lz) > far) continue;
      for (const ring of l.rings) {
        let best = Infinity, ex = 0, ez = 0, thick = 0, within = false;
        for (const q of ring) {
          const dx = q.toX - q.x, dz = q.toZ - q.z, t = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.z - q.z) * dz) / (dx * dx + dz * dz || 1)));
          const d = Math.hypot(p.x - q.x - t * dx, p.z - q.z - t * dz);
          if (d < best) [best, ex, ez, thick] = [d, q.x + t * dx, q.z + t * dz, q.radius];
          if (q.z > p.z !== q.toZ > p.z && p.x < q.x + (p.z - q.z) / dz * dx) within = !within;
        }
        // From indoors, out through the nearest wall. From in the wall, back out of it.
        if (best && (within || best < thick + body - 1e-9)) out(ex, ez, (thick + body) / best * (within ? -1 : 1));
      }
      for (const q of l.loose) {
        const d = off(p.x, p.z, q);
        if (!d || d >= q.radius + body - 1e-9) continue;
        const dx = q.toX - q.x, dz = q.toZ - q.z, t = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.z - q.z) * dz) / (dx * dx + dz * dz || 1)));
        out(q.x + t * dx, q.z + t * dz, (q.radius + body) / d);
      }
    }
    if (least === Infinity) return;
    p.x = toX;
    p.z = toZ;
  }
}
// What each solid blocks on each line, and how far it reaches from side to side in all.
type Shape = { lo: Float32Array; hi: Float32Array; min: number; max: number };
function draw(h: Herd, solids: Solid[], step: number): Drawn {
  const course = h.course!, fx = Math.sin(course), fz = Math.cos(course), span = h.radius + beyond + tread / 2;
  const from = Math.floor((step * tread - span) / pitch) * pitch, count = Math.ceil(2 * span / pitch) + 2;
  // Some lines more at either end, for what lies just past them and reaches in.
  const all = count + 2 * spare, first = from - spare * pitch;
  let shapes: Shape[] = [];
  for (const solid of solids) {
    const lo = new Float32Array(all).fill(Infinity), hi = new Float32Array(all).fill(-Infinity);
    let min = Infinity, max = -Infinity, met = false;
    for (const q of solid) {
      // Each part along and across the way of the herd, with room for a body.
      const r = q.radius + body, s = q.x * fx + q.z * fz, l = q.x * fz - q.z * fx, toS = q.toX * fx + q.toZ * fz, toL = q.toX * fz - q.toZ * fx;
      min = Math.min(min, l - r, toL - r);
      max = Math.max(max, l + r, toL + r);
      const ds = toS - s, dl = toL - l, long = Math.hypot(ds, dl);
      const a = Math.max(0, Math.ceil((Math.min(s, toS) - r - first) / pitch)), b = Math.min(all - 1, Math.floor((Math.max(s, toS) + r - first) / pitch));
      for (let n = a; n <= b; n++) {
        const on = first + n * pitch;
        // Its round ends.
        for (let end = 0; end < 2; end++) {
          const away = Math.abs(on - (end ? toS : s));
          if (away >= r) continue;
          const half = Math.sqrt(r * r - away * away), el = end ? toL : l;
          lo[n] = Math.min(lo[n], el - half);
          hi[n] = Math.max(hi[n], el + half);
          met = true;
        }
        if (!long) continue;
        // And the wall between them: as far along the line as is both beside the
        // wall's length and within its thickness.
        const by = on - s;
        let begin = -Infinity, end = Infinity;
        if (dl) {
          const one = l - by * ds / dl, other = l + (long * long - by * ds) / dl;
          begin = Math.min(one, other);
          end = Math.max(one, other);
        } else if (by * ds < 0 || by * ds > long * long) continue;
        if (ds) {
          const one = l + (by * dl - r * long) / ds, other = l + (by * dl + r * long) / ds;
          begin = Math.max(begin, Math.min(one, other));
          end = Math.min(end, Math.max(one, other));
        } else if (Math.abs(by * dl) > r * long) continue;
        if (begin < end) {
          lo[n] = Math.min(lo[n], begin);
          hi[n] = Math.max(hi[n], end);
          met = true;
        }
      }
    }
    if (met) shapes.push({ lo, hi, min, max });
  }
  type Stretch = { from: number; to: number; parts: number; of: number };
  let rows: Stretch[][] = [];
  // Two that would press the same members opposite ways, so that there is no way
  // between them, are one after all. Then it is all worked out again.
  for (;;) {
    rows = Array.from({ length: count }, () => []);
    shapes.forEach(({ lo, hi, min, max }, of) => {
      // Where they part, and how fast they must step aside to be round it in time.
      const parts = (min + max) / 2, half = (max - min) / 2, fore = Math.max(2 / 3, half / bow) * pitch, aft = Math.max(1, half / stern) * pitch;
      const left = lo.map((v) => Math.min(parts, v)), right = hi.map((v) => Math.max(parts, v));
      for (let n = all - 2; n >= 0; n--) {
        left[n] = Math.min(left[n], left[n + 1] + fore);
        right[n] = Math.max(right[n], right[n + 1] - fore);
      }
      for (let n = 1; n < all; n++) {
        left[n] = Math.min(left[n], left[n - 1] + aft);
        right[n] = Math.max(right[n], right[n - 1] - aft);
      }
      for (let n = 0; n < count; n++) if (right[n + spare] - left[n + spare] > 1e-3) rows[n].push({ from: left[n + spare], to: right[n + spare], parts, of });
    });
    const group = shapes.map((_, i) => i), top = (i: number): number => group[i] === i ? i : group[i] = top(group[i]);
    let joined = false;
    for (const row of rows) {
      row.sort((a, b) => a.parts - b.parts);
      for (let k = 1; k < row.length; k++) if (row[k - 1].to > row[k].from - aisle && top(row[k - 1].of) !== top(row[k].of)) {
        group[top(row[k - 1].of)] = top(row[k].of);
        joined = true;
      }
    }
    if (!joined) break;
    const merged = new Map<number, Shape>();
    shapes.forEach((shape, i) => {
      const into = merged.get(top(i));
      if (!into) return void merged.set(top(i), shape);
      into.min = Math.min(into.min, shape.min);
      into.max = Math.max(into.max, shape.max);
      for (let n = 0; n < all; n++) {
        into.lo[n] = Math.min(into.lo[n], shape.lo[n]);
        into.hi[n] = Math.max(into.hi[n], shape.hi[n]);
      }
    });
    shapes = [...merged.values()];
  }
  return { course, fx, fz, step, from, lines: rows.map((row) => row.length ? Float32Array.from(row.flatMap((r) => [r.from, r.to, r.parts])) : clear) };
}
// The lines for the herd as it now stands and goes, or nothing if nothing is near it.
function lines(h: Herd) {
  const lanes = h.lanes, at = h.frame;
  if (!lanes?.small.length || !at) return;
  const course = h.course!, step = Math.round((at.x * Math.sin(course) + at.z * Math.cos(course)) / tread);
  // Drawn again when the herd has turned, or has walked on.
  if (lanes.drawn?.course !== course || lanes.drawn.step !== step) lanes.drawn = draw(h, lanes.small, step);
  return lanes.drawn;
}
// Where someone at `l` on a line stands, once pressed out of what is blocked. Whoever
// is between where two blocked stretches part shares the way between them. Past the
// last one they make room over three times as far as it reaches from its parting.
function pressed(line: Float32Array, l: number) {
  const n = line.length;
  if (!n) return l;
  let parts = line[2];
  if (l <= parts) {
    const out = parts - l;
    return out >= 3 * (parts - line[0]) ? l : line[0] - 2 * out / 3;
  }
  for (let j = 3; j < n; j += 3) {
    const next = line[j + 2];
    if (l <= next) return line[j - 2] + (l - parts) / (next - parts) * (line[j] - line[j - 2]);
    parts = next;
  }
  const out = l - parts;
  return out >= 3 * (line[n - 2] - parts) ? l : line[n - 2] + 2 * out / 3;
}
// How far a place in the herd is pressed from where it would be, in the herd's own frame.
const aside = { x: 0, z: 0 }, spot = { x: 0, z: 0 };
function press(h: Herd, lanes: Drawn | undefined, long: Long[], ox: number, oz: number) {
  const at = h.frame!, x = at.x + ox * at.ax + oz * at.bx, z = at.z + ox * at.az + oz * at.bz;
  spot.x = x;
  spot.z = z;
  aside.x = aside.z = 0;
  if (lanes) {
    const row = (x * lanes.fx + z * lanes.fz - lanes.from) / pitch, n = Math.floor(row);
    const one = lanes.lines[n], next = lanes.lines[n + 1];
    if (one && next && (one !== clear || next !== clear)) {
      const l = x * lanes.fz - z * lanes.fx, a = pressed(one, l), b = pressed(next, l), k = row - n;
      // Where the two lines disagree by much, it goes with the nearer.
      const by = (Math.abs(a - b) > 1.5 ? k < 0.5 ? a : b : a + (b - a) * k) - l;
      // Sideways on the map is (fz, -fx).
      spot.x += by * lanes.fz;
      spot.z -= by * lanes.fx;
    }
  }
  if (long.length) shove(spot, long);
  const dx = spot.x - x, dz = spot.z - z;
  if (!dx && !dz) return aside;
  // Told in the herd's frame.
  aside.x = dx * at.ax + dz * at.az;
  aside.z = dx * at.bx + dz * at.bz;
  return aside;
}
// A herd parts round what is narrower than itself. Coming to something too long for
// that, which lies across its way, it turns to walk along it: toward the end that is the shorter way round to
// what it is after, or else the way it was already going. True when it has turned.
function balk(h: Herd) {
  const lanes = h.lanes, at = h.frame;
  if (!lanes || !at || h.balked) return false;
  const rel = h.heading - h.turn, tx = Math.sin(rel) * at.ax + Math.cos(rel) * at.bx, tz = Math.sin(rel) * at.az + Math.cos(rel) * at.bz;
  for (const solid of lanes.solids) {
    let min = Infinity, max = -Infinity;
    for (const p of solid) {
      const l = p.x * tz - p.z * tx, toL = p.toX * tz - p.toZ * tx;
      min = Math.min(min, l - p.radius, toL - p.radius);
      max = Math.max(max, l + p.radius, toL + p.radius);
    }
    if (max - min <= 2 * h.radius + 8 + 2 * body) continue;
    // Straight ahead of its middle, and of either shoulder.
    for (const shoulder of [0, -0.85, 0.85]) {
      const ox = at.x + shoulder * h.radius * tz, oz = at.z - shoulder * h.radius * tx, far = (shoulder ? 0.53 : 1) * h.radius + 3;
      for (let d = 0; d <= far; d++) {
        const x = ox + tx * d, z = oz + tz * d, met = solid.find((p) => off(x, z, p) < p.radius + body);
        if (!met) continue;
        // Along the wall it met, or round the post.
        let ux = met.toX - met.x, uz = met.toZ - met.z;
        if (!ux && !uz) [ux, uz] = [met.z - z || tz, x - met.x || -tx];
        const long = Math.hypot(ux, uz);
        ux /= long;
        uz /= long;
        let way = ux * tx + uz * tz < 0 ? -1 : 1;
        if (h.target) {
          // Where what it is after is on the map, and how far each end of this is.
          const c = Math.cos(h.turn), s = Math.sin(h.turn), dx = h.target.x - h.x, dz = h.target.z - h.z, px = dx * c - dz * s, pz = dx * s + dz * c;
          const goalX = at.x + px * at.ax + pz * at.bx, goalZ = at.z + px * at.az + pz * at.bz;
          let low = Infinity, high = -Infinity;
          for (const p of solid) for (const along of [(p.x - at.x) * ux + (p.z - at.z) * uz, (p.toX - at.x) * ux + (p.toZ - at.z) * uz]) {
            low = Math.min(low, along - h.radius);
            high = Math.max(high, along + h.radius);
          }
          const round = (end: number) => Math.abs(end) + Math.hypot(goalX - at.x - ux * end, goalZ - at.z - uz * end);
          way = round(low) < round(high) ? -1 : 1;
        }
        // And a little away from it.
        const nx = at.x - met.x - ((at.x - met.x) * ux + (at.z - met.z) * uz) * ux, nz = at.z - met.z - ((at.x - met.x) * ux + (at.z - met.z) * uz) * uz, away = Math.hypot(nx, nz);
        const dx = way * ux + (away > 0.5 ? 0.12 * nx / away : 0), dz = way * uz + (away > 0.5 ? 0.12 * nz / away : 0);
        h.heading = h.turn + Math.atan2(dx * at.ax + dz * at.az, dx * at.bx + dz * at.bz);
        h.balked = 1.5;
        return true;
      }
    }
  }
  return false;
}

// Look around, now and then, and keep the lanes true to the way the herd goes.
// Everything here goes by where the herd is on the map and by its course, and not by
// the clock, so that a server and its browsers come to the same lanes. A copy of a
// herd is `told` its course by the server, and keeps to that.
export function survey(h: Herd, ground: Footing, dt: number, told?: number) {
  const c = Math.cos(h.turn), s = Math.sin(h.turn);
  const o = ground.onMap(h), a = ground.onMap({ x: h.x + c, z: h.z - s }), b = ground.onMap({ x: h.x + s, z: h.z + c });
  const at = h.frame = { x: o.x, z: o.z, ax: a.x - o.x, az: a.z - o.z, bx: b.x - o.x, bz: b.z - o.z };
  const rel = h.heading - h.turn, tx = Math.sin(rel) * at.ax + Math.cos(rel) * at.bx, tz = Math.sin(rel) * at.az + Math.cos(rel) * at.bz;
  // With nothing to go round, there is nothing to turn gently.
  if (told !== undefined) h.flow = { x: Math.sin(told), z: Math.cos(told) };
  else if (!h.flow || !h.lanes?.solids.length) h.flow = { x: tx, z: tz };
  else {
    const turned = Math.atan2(h.flow.x * tz - h.flow.z * tx, h.flow.x * tx + h.flow.z * tz), by = Math.max(-veer * dt, Math.min(veer * dt, turned));
    const { x, z } = h.flow, cos = Math.cos(by), sin = Math.sin(by);
    h.flow.x = x * cos - z * sin;
    h.flow.z = x * sin + z * cos;
  }
  h.course = Math.round(Math.atan2(h.flow.x, h.flow.z) * courses) / courses;
  const cell = Math.round(at.x / plot) + "," + Math.round(at.z / plot);
  if (h.lanes?.cell === cell && h.lanes.radius === h.radius) return;
  const found = gathered(ground.solids({ x: Math.round(at.x / plot) * plot, z: Math.round(at.z / plot) * plot }, h.radius + beyond + tread + bow + plot));
  const wide = 2 * h.radius + 8, small = found.filter((pieces) => length(pieces.flat()) <= wide);
  h.lanes = { solids: found.map((pieces) => pieces.flat()), small: small.map((pieces) => pieces.flat()), long: found.filter((pieces) => !small.includes(pieces)).map(long).sort((a, b) => a.x - b.x || a.z - b.z), cell, radius: h.radius };
}
// How far past its own edge a member of this herd may stand.
export const strayed = (h: Herd) => h.lanes?.solids.length ? h.radius + 12 : 0;
// Where a member stands: its place, or wherever that is pressed to.
export function where(h: Herd, i: number, to: Point = { x: 0, z: 0 }) {
  if (!h.lanes?.solids.length || !h.frame) return place(h, i, to);
  const by = press(h, lines(h), h.lanes.long, h.ox[i], h.oz[i]), ox = h.ox[i] + by.x, oz = h.oz[i] + by.z, c = Math.cos(h.turn), s = Math.sin(h.turn);
  to.x = h.x + ox * c + oz * s;
  to.z = h.z - ox * s + oz * c;
  return to;
}
// The same for all of them at once, in the herd's own frame, for whoever draws it:
// `into` takes each member's two numbers at every `stride`.
export function stand(h: Herd, into: Float32Array, stride: number) {
  const near = h.lanes?.solids.length && h.frame ? h.lanes : undefined, lanes = near && lines(h);
  for (let i = 0, n = 0; i < h.out.length; i++, n += stride) {
    const by = near && !h.out[i] ? press(h, lanes, near.long, h.ox[i], h.oz[i]) : undefined;
    into[n] = h.ox[i] + (by?.x ?? 0);
    into[n + 1] = h.oz[i] + (by?.z ?? 0);
  }
}

// What a server says of a herd, besides where it has walked to: how it lies, the
// places in it and which of those are empty. Places are told a few dozen to a line,
// so that one zombie falling in costs a line and not the whole herd.
// `lie` is how far round its places are on the map, how the ground slopes along its
// axes, how far out it reaches, how tall they are, how many places there are, and
// the course its lanes are drawn for, which an older server leaves out.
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
  return { lie: [round(wrap(h.turn + lies), 1000), round(h.slopeX, 100), round(h.slopeZ, 100), round(h.radius, 100), h.size, slots, h.course ?? 0], places: was.places, out: was.out };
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
