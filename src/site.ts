import { FloorPlan, type Opening, type Stairwell, type Style } from "./floorPlan.ts";
import type { PowerPlan, Supply } from "./supply.ts";
import { corner, type Outline, type Point } from "./outline.ts";

export type Design = { style: Style; label: string; storeys: number; pitch: number; openings: Opening[]; stairs?: Stairwell };
// One set of stairs, and the storeys it joins. There is a flight in the same place
// on each of them but the highest.
export type Flight = Stairwell & { low: number; high: number };
export type Exterior = { visible: boolean };
// Exteriors on screen, by site, so they can be cut away around the player.
export const exteriors = new Map<string, Exterior>();

export const thickness = .07;
const margin = 3; // Cells outside the walls where a pursuer finds their way around.
export const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const between = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

// Of several ways in, the one nearest to someone.
export function nearest<W extends { sill: Point }>(ways: W[], from: Point) {
  return ways.reduce((a, b) => Math.hypot(b.sill.x - from.x, b.sill.z - from.z) < Math.hypot(a.sill.x - from.x, a.sill.z - from.z) ? b : a);
}
// The middle of a footprint, and how far it is from there to the furthest corner.
export function spread(outline: Outline) {
  return { center: corner(outline, outline.columns / 2, outline.rows / 2), reach: Math.hypot(outline.columns, outline.rows) / 2 * outline.cell };
}

// A building that people can walk into, placed on the map. One cell is one unit
// in the frame of whoever is walking.
export class Site {
  readonly id: string;
  readonly outline: Outline; // In map units.
  readonly design: Design;
  readonly rise: number; // From one storey to the next, in cells.
  readonly center: Point;
  readonly reach: number;
  readonly corners: readonly Point[];
  readonly flights: readonly Flight[];
  #plans: FloorPlan[];
  // `tall` is how many cells high one unit of the exterior model is.
  constructor(id: string, outline: Outline, design: Design, tall: number, plans: FloorPlan[] = [],
    flights: readonly Flight[] = design.stairs ? [{ ...design.stairs, low: 0, high: design.storeys - 1 }] : []) {
    this.id = id;
    this.outline = outline;
    this.design = design;
    this.rise = design.pitch * tall;
    this.tall = tall;
    this.corners = outline.edges.map(e => corner(outline, e.i, e.j));
    ({ center: this.center, reach: this.reach } = spread(outline));
    this.#plans = plans;
    this.flights = flights;
  }
  readonly tall: number;
  get fine() { return this.design.openings.some(o => o.door && o.width > 1); }
  get label() { return this.design.label; }
  plan(storey: number) {
    const { openings, style, stairs } = this.design;
    return this.#plans[storey] ??= new FloorPlan(this.outline, style, this.id.split("@")[0], storey, openings, stairs, this.fine);
  }
  // The same building in a repeated stretch of map.
  moved(id: string, move: (p: Point) => Point) {
    const origin = move(corner(this.outline, 0, 0)), to = move(corner(this.outline, 1, 0)), { cell } = this.outline;
    return new Site(id, { ...this.outline, origin, u: { x: (to.x - origin.x) / cell, z: (to.z - origin.z) / cell } }, this.design, this.tall, this.#plans);
  }
  // Map coordinates to cells.
  local(x: number, z: number) {
    const { origin, u, cell } = this.outline, a = x - origin.x, b = z - origin.z;
    return { i: (a * u.x + b * u.z) / cell, j: (b * u.x - a * u.z) / cell };
  }
  near(x: number, z: number, margin: number) { return Math.hypot(x - this.center.x, z - this.center.z) < this.reach + margin; }
  // Whether there is floor to stand on in a cell of one storey.
  has(i: number, j: number, _storey: number) { return this.outline.has(i, j); }
  contains(x: number, z: number, storey = 0) {
    const { i, j } = this.local(x, z);
    return this.has(Math.floor(i), Math.floor(j), storey);
  }
  // How far along one set of stairs a point is, and across them.
  #flight(s: Flight, i: number, j: number) {
    // The low corner of the first cell, on the near side of the first step.
    const a = i - s.i - .5, b = j - s.j - .5;
    return { along: a * s.di + b * s.dj + .5, across: b * s.di - a * s.dj + .5, length: s.length, width: s.width, low: s.low, high: s.high, stairs: s };
  }
  // The stairs that pass through a point on this storey, coming up to it or going on from it.
  #onFlight(i: number, j: number, storey?: number) {
    for (const s of this.flights) {
      if (storey !== undefined && (storey < s.low || storey > s.high)) continue;
      const f = this.#flight(s, i, j);
      if (f.along > 0 && f.along < f.length && f.across > 0 && f.across < f.width) return f;
    }
  }
  onStairs(x: number, z: number) {
    const { i, j } = this.local(x, z);
    return !!this.#onFlight(i, j);
  }
  // Height above the ground floor, in cells. On the stairs, `storey` is the one they climb from.
  height(x: number, z: number, storey: number) {
    const { i, j } = this.local(x, z), f = this.#onFlight(i, j, storey);
    return (storey + (f && storey < f.high ? f.along / f.length : 0)) * this.rise;
  }
  // Whether someone standing here would be in a wall, a partition, furniture or the side of the stairs.
  // The radius is in cells.
  stops(x: number, z: number, radius: number, storey = 0) {
    if (!this.near(x, z, (radius + 1) * this.outline.cell)) return false;
    const { i, j } = this.local(x, z);
    return this.barred(i, j, radius, storey) || this.#railed(i, j, radius, storey);
  }
  // The same for everything but the stairs, in cells.
  barred(i: number, j: number, radius: number, storey: number) {
    const { edges } = this.outline, r = radius + thickness;
    const touches = (a: number, b: number, di: number, dj: number, length: number) => {
      const t = between((i - a) * di + (j - b) * dj, 0, length);
      return length > 0 && Math.hypot(i - a - di * t, j - b - dj * t) < r;
    };
    if (edges.some((e, edge) => {
      if (!touches(e.i, e.j, e.di, e.dj, e.length)) return false;
      // The stretches of wall between the doors.
      const doors = storey ? [] : this.design.openings.filter(o => o.door && o.edge === edge).sort((a, b) => a.at - b.at);
      const ends = [0, ...doors.flatMap(o => [o.at, o.at + o.width]), e.length];
      return ends.some((from, k) => k % 2 === 0 && touches(e.i + e.di * from, e.j + e.dj * from, e.di, e.dj, ends[k + 1] - from));
    })) return true;
    const ci = Math.floor(i), cj = Math.floor(j);
    if (!this.outline.has(ci, cj)) return false;
    const plan = this.plan(storey);
    for (let b = cj - 1; b <= cj + 1; b++) for (let a = ci - 1; a <= ci + 1; a++) {
      if (plan.wall(a, b, false) && touches(a, b, 0, 1, 1)) return true;
      if (plan.wall(a, b, true) && touches(a, b, 1, 0, 1)) return true;
      if (plan.furniture.has(plan.key(a, b)) && Math.abs(i - a - .5) < .42 + radius && Math.abs(j - b - .5) < .42 + radius) return true;
    }
    return false;
  }
  // The sides of the stairs, and any end that does not lead anywhere from this storey.
  #railed(i: number, j: number, radius: number, storey: number) {
    return this.flights.some(s => {
      if (storey < s.low || storey > s.high) return false;
      const f = this.#flight(s, i, j);
      if (f.along <= -radius || f.along >= f.length + radius || f.across <= -radius || f.across >= f.width + radius) return false;
      const lane = f.across >= radius && f.across <= f.width - radius;
      if (!lane) return true;
      return f.along <= f.length / 2 ? storey >= s.high : storey <= s.low;
    });
  }
  // Take one step on foot. Returns the storey it ends on, or nothing if something is in the way.
  step(from: Point, to: Point, storey: number, radius: number): number | undefined {
    const a = this.local(from.x, from.z), b = this.local(to.x, to.z);
    const was = this.#onFlight(a.i, a.j, storey);
    if (was && storey < was.high) {
      const f = this.#flight(was.stairs, b.i, b.j);
      if (f.across < radius || f.across > f.width - radius) return;
      if (f.along > 0 && f.along < f.length) return storey;
      return storey + Number(f.along >= f.length);
    }
    if (this.stops(to.x, to.z, radius, storey) && !this.stops(from.x, from.z, radius, storey)) return;
    const is = this.#onFlight(b.i, b.j, storey);
    // Nobody steps off the edge of an upper floor.
    if (!is) return this.has(Math.floor(b.i), Math.floor(b.j), storey) ? storey : storey ? undefined : 0;
    if (is.along > is.length / 2) return storey > is.low ? storey - 1 : undefined;
    return storey < is.high ? storey : undefined;
  }
  // Steps on foot to one cell of the ground floor, from the rest of it and from a
  // margin all around the building. Shared by everyone chasing the same person.
  #trail?: { key: string; steps: Int32Array };
  #steps(goal: Point & { key: string }) {
    if (this.#trail?.key === goal.key) return this.#trail.steps;
    const { outline } = this, width = outline.columns + 2 * margin, height = outline.rows + 2 * margin;
    const steps = new Int32Array(width * height).fill(-1), queue = [[goal.x, goal.z]];
    const at = (i: number, j: number) => (j + margin) * width + i + margin;
    steps[at(goal.x, goal.z)] = 0;
    for (let n = 0; n < queue.length; n++) {
      const [i, j] = queue[n];
      sides.forEach(([x, z], side) => {
        const a = i + x, b = j + z;
        if (a < -margin || b < -margin || a >= width - margin || b >= height - margin || steps[at(a, b)] >= 0 || !this.way(i, j, side)) return;
        steps[at(a, b)] = steps[at(i, j)] + 1;
        queue.push([a, b]);
      });
    }
    this.#trail = { key: goal.key, steps };
    return steps;
  }
  // Whether someone on the ground floor, or outside, can step from a cell to the one
  // above, right, below or left of it.
  way(i: number, j: number, side: number) {
    const { outline } = this, plan = this.plan(0), a = i + sides[side][0], b = j + sides[side][1], indoors = outline.has(a, b);
    if (indoors !== outline.has(i, j) ? !this.#entry(i, j, a, b) : indoors && plan.divided(i, j, side)) return false;
    return !indoors || plan.free(a, b);
  }
  // Whether a door is between two neighboring cells.
  #entry(i: number, j: number, a: number, b: number) {
    return this.design.openings.some(door => {
      if (!door.door) return false;
      const e = this.outline.edges[door.edge], x = (i + a + 1) / 2 - e.i, z = (j + b + 1) / 2 - e.j, along = x * e.di + z * e.dj;
      return Math.abs(x * e.dj - z * e.di) < .1 && along > door.at && along < door.at + door.width;
    });
  }
  // The way in nearest to someone: a point just inside it, and one a step outside.
  door(from: Point) {
    const { outline } = this, ways = this.design.openings.filter(o => o.door).map(o => {
      const e = outline.edges[o.edge], mid = o.at + o.width / 2;
      const out = (depth: number) => corner(outline, e.i + e.di * mid + e.ni * depth, e.j + e.dj * mid + e.nj * depth);
      return { sill: out(-.5), out: out(1) };
    });
    return nearest(ways, from);
  }
  // Which way to go on foot, on the ground floor, to reach someone in here.
  // Returns `to` itself once there is nothing in between.
  toward(from: Point, to: Point): Point {
    const { outline } = this, a = this.local(from.x, from.z), b = this.local(to.x, to.z);
    const goal = { x: Math.floor(b.i), z: Math.floor(b.j) }, steps = this.#steps({ ...goal, key: goal.x + "," + goal.z });
    const i = Math.floor(a.i), j = Math.floor(a.j), width = outline.columns + 2 * margin;
    const [ci, cj] = [between(i, -margin, outline.columns + margin - 1), between(j, -margin, outline.rows + margin - 1)];
    // Come up to the building first.
    if (ci !== i || cj !== j) return corner(outline, ci + .5, cj + .5);
    const at = (x: number, z: number) => {
      const n = x < -margin || z < -margin || x >= outline.columns + margin || z >= outline.rows + margin ? -1 : steps[(z + margin) * width + x + margin];
      return n < 0 ? Infinity : n;
    };
    let best = at(i, j), next = [i, j];
    if (best <= 1) return to;
    sides.forEach(([x, z], side) => {
      const n = at(i + x, j + z);
      if (n >= best || !this.way(i, j, side)) return;
      best = n;
      next = [i + x, j + z];
    });
    return corner(outline, next[0] + .5, next[1] + .5);
  }
  // The mounted guns that stand here: where on the map, how far above the ground floor,
  // and which way each faces as a step on the map.
  get posts(): readonly (Point & { storey: number; height: number; facing: Point })[] { return []; }
  // Where a gun set down by someone at a point on a storey would stand, and the way it
  // would face, as near as it can to the way they face. Here it is out on the floor, a cell ahead.
  mount(at: Point, _storey: number, facing: Point): Point & { facing: Point } {
    const { cell } = this.outline;
    return { x: at.x + facing.x * cell, z: at.z + facing.z * cell, facing };
  }
  // Electricity of its own, if it has any, and where its controls are on the map: the
  // generator's switch, and the panel of breakers. Each is on a wall, faced from in front.
  get power(): PowerPlan | undefined { return undefined; }
  get controls(): readonly (Point & { storey: number; facing: Point; panel: boolean })[] { return []; }
  // The doors that slide, and which breaker each is on.
  get locks(): readonly { breaker?: number }[] { return []; }
  // Joined to the supply that its doors go by.
  energise(_supply: Supply) {}
  // Something on one storey went from one point on the map to another. Then, once
  // everything has, the doors slide.
  sense(_from: Point, _to: Point, _storey: number) {}
  slide(_dt: number) {}
  // The nearest door with power that someone could press from here, by number, and whether it waits for that.
  doorway(_at: Point, _storey: number): { door: number; waits: boolean } | undefined { return undefined; }
  press(_door: number) {}
  // Whether the dead can follow someone upstairs here.
  get climbed() { return false; }
  // Whether a point is close enough outside for the way around the walls to matter.
  beside(_x: number, _z: number) { return false; }
  // The same from any storey to any other, where they can.
  route(from: Point, _storey: number, to: Point, _goal: number): Point { return this.toward(from, to); }
  // How much of a straight line gets past the walls, from 0 to 1. Heights are in
  // cells above the ground floor. Shots pass through doors and windows.
  sight(from: Point & { y: number }, to: Point & { y: number }) {
    const a = this.local(from.x, from.z), b = this.local(to.x, to.z);
    let free = 1;
    const cross = (i: number, j: number, di: number, dj: number, length: number, hole: (at: number, y: number) => boolean) => {
      // Distance from the wall's line at each end.
      const p = (a.i - i) * dj - (a.j - j) * di, q = (b.i - i) * dj - (b.j - j) * di;
      if (p > 0 === q > 0 || p === q) return;
      const t = p / (p - q), at = (a.i + (b.i - a.i) * t - i) * di + (a.j + (b.j - a.j) * t - j) * dj, y = from.y + (to.y - from.y) * t;
      if (t < free && at >= 0 && at <= length && y > 0 && y < this.rise * this.design.storeys && !hole(at, y)) free = t;
    };
    this.outline.edges.forEach((e, edge) => cross(e.i, e.j, e.di, e.dj, e.length, (at, y) =>
      this.design.openings.some(o => o.edge === edge && at > o.at && at < o.at + o.width && y > o.y * this.tall && y < (o.y + o.height) * this.tall)));
    const storey = Math.floor(from.y / this.rise);
    if (storey < 0 || storey >= this.design.storeys || !(this.contains(from.x, from.z) || this.contains(to.x, to.z))) return free;
    for (const { i, j, length, top } of this.plan(storey).partitions()) cross(i, j, Number(top), Number(!top), length, () => false);
    return free;
  }
}

// Where someone on foot is, beyond their position.
export class Footing {
  site?: Site;
  storey = 0;
  raised?: number; // Height of the pavement above the land, on a bridge or ramp.
  height = 0; // Above the road the vehicle is parked on, in its own units.
}
