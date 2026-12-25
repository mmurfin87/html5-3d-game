import { FloorPlan, type Opening, type Stairwell, type Style } from "./floorPlan.ts";
import { corner, type Outline, type Point } from "./outline.ts";

export type Design = { style: Style; label: string; storeys: number; pitch: number; openings: Opening[]; stairs?: Stairwell };
export type Exterior = { visible: boolean };
// Exteriors on screen, by site, so they can be cut away around the player.
export const exteriors = new Map<string, Exterior>();

const thickness = .07;
const margin = 3; // Cells outside the walls where a pursuer finds their way around.
const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const between = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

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
  #plans: FloorPlan[];
  // `tall` is how many cells high one unit of the exterior model is.
  constructor(id: string, outline: Outline, design: Design, tall: number, plans: FloorPlan[] = []) {
    this.id = id;
    this.outline = outline;
    this.design = design;
    this.rise = design.pitch * tall;
    this.tall = tall;
    this.corners = outline.edges.map(e => corner(outline, e.i, e.j));
    ({ center: this.center, reach: this.reach } = spread(outline));
    this.#plans = plans;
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
  contains(x: number, z: number) {
    const { i, j } = this.local(x, z);
    return this.outline.has(Math.floor(i), Math.floor(j));
  }
  // How far along the stairs a point is, and across them.
  #flight(i: number, j: number) {
    const s = this.design.stairs;
    if (!s) return;
    // The low corner of the first cell, on the near side of the first step.
    const a = i - s.i - .5, b = j - s.j - .5;
    return { along: a * s.di + b * s.dj + .5, across: b * s.di - a * s.dj + .5, length: s.length, width: s.width };
  }
  #onFlight(i: number, j: number) {
    const f = this.#flight(i, j);
    return f && f.along > 0 && f.along < f.length && f.across > 0 && f.across < f.width ? f : undefined;
  }
  onStairs(x: number, z: number) {
    const { i, j } = this.local(x, z);
    return !!this.#onFlight(i, j);
  }
  // Height above the ground floor, in cells. On the stairs, `storey` is the one they climb from.
  height(x: number, z: number, storey: number) {
    const { i, j } = this.local(x, z), f = this.#onFlight(i, j);
    return (storey + (f ? f.along / f.length : 0)) * this.rise;
  }
  // Whether someone standing here would be in a wall, a partition, furniture or the side of the stairs.
  // The radius is in cells.
  stops(x: number, z: number, radius: number, storey = 0) {
    if (!this.near(x, z, (radius + 1) * this.outline.cell)) return false;
    const { i, j } = this.local(x, z);
    return this.#stops(i, j, radius, storey) || !!this.#flight(i, j) && this.#railed(i, j, radius, storey);
  }
  #stops(i: number, j: number, radius: number, storey: number) {
    const { edges } = this.outline, r = radius + thickness;
    const touches = (a: number, b: number, di: number, dj: number, length: number) => {
      const t = between((i - a) * di + (j - b) * dj, 0, length);
      return length > 0 && Math.hypot(i - a - di * t, j - b - dj * t) < r;
    };
    if (edges.some((e, edge) => {
      if (!touches(e.i, e.j, e.di, e.dj, e.length)) return false;
      const door = storey ? undefined : this.design.openings.find(o => o.door && o.edge === edge);
      if (!door) return true;
      const end = door.at + door.width;
      return touches(e.i, e.j, e.di, e.dj, door.at) || touches(e.i + e.di * end, e.j + e.dj * end, e.di, e.dj, e.length - end);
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
    const f = this.#flight(i, j)!;
    if (f.along <= -radius || f.along >= f.length + radius || f.across <= -radius || f.across >= f.width + radius) return false;
    const lane = f.across >= radius && f.across <= f.width - radius;
    if (!lane) return true;
    if (f.along <= f.length / 2) return storey >= this.design.storeys - 1;
    return !storey;
  }
  // Take one step on foot. Returns the storey it ends on, or nothing if something is in the way.
  step(from: Point, to: Point, storey: number, radius: number): number | undefined {
    const a = this.local(from.x, from.z), b = this.local(to.x, to.z);
    const was = this.#onFlight(a.i, a.j), is = this.#onFlight(b.i, b.j);
    if (was) {
      const f = this.#flight(b.i, b.j)!;
      if (f.across < radius || f.across > f.width - radius) return;
      if (is) return storey;
      return storey + Number(f.along >= f.length);
    }
    if (this.stops(to.x, to.z, radius, storey) && !this.stops(from.x, from.z, radius, storey)) return;
    if (!is) return this.contains(to.x, to.z) ? storey : 0;
    if (is.along > is.length / 2) return storey ? storey - 1 : undefined;
    return storey < this.design.storeys - 1 ? storey : undefined;
  }
  // Steps on foot to one cell of the ground floor, from the rest of it and from a
  // margin all around the building. Shared by everyone chasing the same person.
  #trail?: { key: string; steps: Int32Array };
  #steps(goal: Point & { key: string }) {
    if (this.#trail?.key === goal.key) return this.#trail.steps;
    const { outline } = this, plan = this.plan(0), width = outline.columns + 2 * margin, height = outline.rows + 2 * margin;
    const steps = new Int32Array(width * height).fill(-1), queue = [[goal.x, goal.z]];
    const at = (i: number, j: number) => (j + margin) * width + i + margin;
    steps[at(goal.x, goal.z)] = 0;
    for (const [i, j] of queue) sides.forEach(([x, z], side) => {
      const a = i + x, b = j + z;
      if (a < -margin || b < -margin || a >= width - margin || b >= height - margin || steps[at(a, b)] >= 0) return;
      const indoors = outline.has(a, b);
      if (indoors !== outline.has(i, j) ? !this.#entry(i, j, a, b) : indoors && plan.divided(i, j, side)) return;
      if (indoors && !plan.free(a, b)) return;
      steps[at(a, b)] = steps[at(i, j)] + 1;
      queue.push([a, b]);
    });
    this.#trail = { key: goal.key, steps };
    return steps;
  }
  // Whether the door is between two neighboring cells.
  #entry(i: number, j: number, a: number, b: number) {
    const door = this.design.openings.find(o => o.door)!, e = this.outline.edges[door.edge];
    const x = (i + a + 1) / 2 - e.i, z = (j + b + 1) / 2 - e.j, along = x * e.di + z * e.dj;
    return Math.abs(x * e.dj - z * e.di) < .1 && along > door.at && along < door.at + door.width;
  }
  // Which way to go on foot, on the ground floor, to reach someone in here.
  // Returns `to` itself once there is nothing in between.
  toward(from: Point, to: Point): Point {
    const { outline } = this, plan = this.plan(0), a = this.local(from.x, from.z), b = this.local(to.x, to.z);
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
    const indoors = outline.has(i, j);
    sides.forEach(([x, z], side) => {
      const n = at(i + x, j + z);
      if (n >= best || (indoors !== outline.has(i + x, j + z) ? !this.#entry(i, j, i + x, j + z) : indoors && plan.divided(i, j, side))) return;
      best = n;
      next = [i + x, j + z];
    });
    return corner(outline, next[0] + .5, next[1] + .5);
  }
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
