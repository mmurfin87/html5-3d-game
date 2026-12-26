import { Matrix4, Vector3 } from "three";
import { roadHeight } from "./exterior.ts";
import type { Obstacles } from "./obstacles.ts";
import type { Point } from "./outline.ts";
import type { Journey } from "./power.ts";
import { alignedRoad, pavementLift, pavementsAt, roadFrame } from "./route.ts";
import { Footing, type Site } from "./site.ts";
import { horizontalScale, verticalScale } from "./worldScale.ts";

const radius = .2;
const step = .3; // Map units. Higher edges have to be walked around.

// The world as it lies around one vehicle. Everything here takes and returns
// positions in the vehicle's frame.
// Where a player has stood a gun: on the map, how far above the road's own height, and the way it faces.
export type Moved = { x: number; z: number; lift: number; facing: Point };
export class Ground {
  readonly obstacles: Obstacles;
  #journey: Journey;
  #mapped: boolean;
  #land?: (x: number, z: number) => number;
  #scale: number;
  #tall: number;
  // The journey as it was when the frames below were worked out.
  #pose: unknown[] = [];
  #spot = new Vector3();
  #out = new Matrix4();
  #in = new Matrix4();
  #level = 0;
  constructor(journey: Journey, mapped: boolean, obstacles: Obstacles, land?: (x: number, z: number) => number) {
    this.obstacles = obstacles;
    this.#journey = journey;
    this.#mapped = mapped;
    this.#land = land;
    this.#scale = mapped ? horizontalScale : 1;
    this.#tall = mapped ? verticalScale : 1;
  }
  #settle() {
    // Every zombie asks where it is on the map several times a tick, so this is kept cheap.
    const j = this.#journey, was = this.#pose;
    if (was[0] === j.distance && was[1] === j.lateral && was[2] === j.longitudinal && was[3] === j.yaw && was[4] === j.reversed
      && was[5] === j.street && was[6] === j.airportRoad && was[7] === j.turnStart && was[8] === j.spurOrigin) return;
    this.#pose = [j.distance, j.lateral, j.longitudinal, j.yaw, j.reversed, j.street, j.airportRoad, j.turnStart, j.spurOrigin];
    this.#in.copy(roadFrame(j, this.#mapped).view);
    if (!this.#mapped) this.#in.multiply(new Matrix4().makeTranslation(0, 0, j.distance));
    this.#out.copy(this.#in).invert();
    this.#level = this.#lift;
    if (this.#land) {
      const at = this.map({ x: 0, z: 0 });
      this.#level += this.#land(at.x, at.z);
    }
  }
  get #lift() { return this.#mapped ? pavementLift(alignedRoad(this.#journey), this.#journey.distance - this.#journey.spurOrigin) : 0; }
  // One step of the walking grid, in map units.
  get unit() { return 1 / this.#scale; }
  map({ x, z }: Point): Point {
    this.#settle();
    const p = this.#spot.set(x / this.#scale, 0, z / this.#scale).applyMatrix4(this.#out);
    return { x: p.x, z: p.z };
  }
  // Where this is on the map, in the units of whoever walks there, and what is solid
  // within `reach` of it, on the map likewise. See `herd.ts`.
  onMap(p: Point): Point {
    const { x, z } = this.map(p);
    return { x: x * this.#scale, z: z * this.#scale };
  }
  solids(onMap: Point, reach: number) {
    const k = this.#scale;
    return this.obstacles.solids(onMap.x / k, onMap.z / k, reach / k).map((parts) => parts.map((q) => ({ x: q.x * k, z: q.z * k, toX: q.toX * k, toZ: q.toZ * k, radius: q.radius * k })));
  }
  scene({ x, z }: Point): Point {
    this.#settle();
    const p = new Vector3(x, 0, z).applyMatrix4(this.#in);
    return { x: p.x * this.#scale, z: p.z * this.#scale };
  }
  // How far a building's ground floor is above the road.
  floor(site: Site) {
    this.#settle();
    if (!this.#land) return -this.#lift * this.#tall;
    const { center, corners } = site, land = this.#land, base = land(center.x, center.z);
    // On a slope, keep the floor above the highest corner.
    const rise = Math.min(.8, Math.max(0, ...corners.map(p => land(p.x, p.z) - base)));
    return (base + rise - this.#level) * this.#tall;
  }
  site(p: Point, storey = 0) {
    const { x, z } = this.map(p);
    return this.obstacles.sitesNear(x, z).find(s => s.contains(x, z, storey));
  }
  sites(p: Point) {
    const { x, z } = this.map(p);
    return this.obstacles.sitesNear(x, z);
  }
  // Take a step. Returns nothing if something is in the way.
  tread(from: Point, to: Point, at: Footing): Footing | undefined {
    const a = this.map(from), b = this.map(to), raised = at.raised ?? this.#lift;
    if (this.obstacles.fixtures(b.x, b.z, radius / this.#scale, raised) && !this.obstacles.fixtures(a.x, a.z, radius / this.#scale, raised)) return;
    const next = new Footing();
    if (raised < step) for (const site of this.obstacles.sitesNear(b.x, b.z)) {
      const storey = site.step(a, b, at.site === site ? at.storey : 0, radius);
      if (storey === undefined) return;
      if (!site.contains(b.x, b.z, storey)) continue;
      next.site = site;
      next.storey = storey;
      next.raised = 0;
      next.height = this.floor(site) + site.height(b.x, b.z, storey);
    }
    if (next.site) return next;
    // Follow the highest pavement within a step. A drop has a railing.
    const surfaces = [0, ...this.#mapped ? pavementsAt(b.x, b.z) : []].filter(h => h <= raised + step);
    next.raised = Math.max(...surfaces);
    if (next.raised < raised - 2 * step) return;
    next.height = this.#land || next.raised || this.#level ? ((this.#land?.(b.x, b.z) ?? 0) + next.raised - this.#level) * this.#tall : 0;
    return next;
  }
  // Take stock after arriving some other way, such as from a save.
  arrive(p: Point, storey = 0, raised?: number) {
    // An upper floor may reach out over open ground.
    const at = new Footing(), site = this.site(p, storey) ?? this.site(p), { x, z } = this.map(p);
    if (!site) return this.tread(p, p, Object.assign(at, { raised })) ?? at;
    at.site = site;
    at.storey = Math.max(0, Math.min(site.design.storeys - 1, storey));
    if (!site.contains(x, z, at.storey)) at.storey = 0;
    at.raised = 0;
    at.height = this.floor(site) + site.height(x, z, at.storey);
    return at;
  }
  // Whether scenery or a building is in the way of an enemy on the ground.
  stops(x: number, z: number, radius: number) {
    const p = this.map({ x, z });
    return this.obstacles.stops(p.x, p.z, radius / this.#scale, this.#lift);
  }
  walled(x: number, z: number, radius: number) {
    const p = this.map({ x, z });
    return this.obstacles.sitesNear(p.x, p.z).some(s => s.stops(p.x, p.z, radius));
  }
  // One step by something on the ground that is after someone. Returns the storey it
  // ends on, or nothing if a wall is in the way. Only some buildings let it upstairs.
  pace(from: Point, to: Point, radius: number, storey = 0): number | undefined {
    const a = this.map(from), b = this.map(to);
    let next = 0;
    for (const site of this.obstacles.sitesNear(b.x, b.z)) {
      if (!site.climbed) {
        if (site.stops(b.x, b.z, radius) && !site.stops(a.x, a.z, radius)) return;
        continue;
      }
      const found = site.step(a, b, site.contains(a.x, a.z, storey) ? storey : 0, radius);
      if (found === undefined) return;
      if (site.contains(b.x, b.z, found)) next = found;
    }
    return next;
  }
  // Where to head next to get at someone, in or out of a building by its door.
  // Nothing if there is a clear way there already. `storey` is the one the pursuer
  // is on, and `goal` the one of whoever it is after.
  toward(from: Point, to: Point, storey = 0, goal = 0): Point | undefined {
    const a = this.map(from), b = this.map(to);
    const site = this.site(to, goal) ?? this.site(from, storey) ?? this.obstacles.sitesNear(a.x, a.z).find(s => s.beside(a.x, a.z));
    if (!site) return;
    if (site.climbed || site.contains(b.x, b.z, goal)) {
      const next = site.route(a, storey, b, goal);
      return next === b ? undefined : this.scene(next);
    }
    const { sill, out } = site.door(a), next = site.route(a, storey, sill, 0);
    return this.scene(!storey && Math.hypot(a.x - sill.x, a.z - sill.z) < .8 * site.outline.cell ? out : next);
  }
  // How far the ground is above the road, easing out from the level patch around the vehicle.
  rise(x: number, z: number, storey = 0) {
    const p = this.map({ x, z }), site = this.obstacles.sitesNear(p.x, p.z).find(s => s.contains(p.x, p.z, storey));
    // Upstairs, or part of the way there.
    if (site?.climbed && (storey || site.onStairs(p.x, p.z))) return this.floor(site) + site.height(p.x, p.z, storey);
    const t = Math.min(1, Math.hypot(Math.max(0, Math.abs(x) - 6), Math.max(0, Math.abs(z) - 11)) / 3);
    if (!t || !this.#land && !this.#lift) return 0;
    const raised = Math.max(0, ...pavementsAt(p.x, p.z).filter(h => h <= this.#lift + step));
    return (site ? this.floor(site) : ((this.#land?.(p.x, p.z) ?? 0) + raised - this.#level) * this.#tall) * t * t * (3 - 2 * t);
  }
  // The controls of a building's electricity that someone on foot is standing at:
  // in front of them, within a step, on their storey.
  control(p: Point, storey: number) {
    const at = this.map(p);
    for (const site of this.obstacles.sitesNear(at.x, at.z)) for (const c of site.controls) {
      const dx = (at.x - c.x) / site.outline.cell, dz = (at.z - c.z) / site.outline.cell;
      if (c.storey === storey && Math.hypot(dx, dz) < 1.6 && dx * c.facing.x + dz * c.facing.z < 0) return { site, panel: c.panel };
    }
  }
  // The door of a building that someone on foot is standing at, if it has power.
  doorway(p: Point, storey: number) {
    const at = this.map(p);
    for (const site of this.obstacles.sitesNear(at.x, at.z)) {
      const found = site.doorway(at, storey);
      if (found) return { site, ...found };
    }
  }
  // The buildings on this map that have mounted guns and how many each has, in an
  // order that every copy of the world agrees on. A gun's number counts through them.
  posts: readonly { site: string; guns: number }[] = [];
  // Where one of those guns is now, as the vehicle sees it: the foot of its mount and
  // the way it faces. Nothing while its building is too far off to have been loaded.
  post(n: number) {
    for (const { site: id, guns } of this.posts) {
      if (n >= guns) {
        n -= guns;
        continue;
      }
      const site = this.obstacles.site(id), post = site?.posts[n];
      if (!site || !post) return;
      const at = this.scene(post), ahead = this.scene({ x: post.x + post.facing.x, z: post.z + post.facing.z });
      return { deck: -2, x: at.x, y: roadHeight + this.floor(site) + post.height, z: at.z, yaw: Math.atan2(at.x - ahead.x, at.z - ahead.z) };
    }
  }
  // A gun that someone has stood somewhere, as the vehicle sees it now.
  stand({ x, z, lift, facing }: Moved) {
    const at = this.scene({ x, z }), ahead = this.scene({ x: x + facing.x, z: z + facing.z });
    return { deck: -2, x: at.x, y: roadHeight + lift, z: at.z, yaw: Math.atan2(at.x - ahead.x, at.z - ahead.z) };
  }
  // Where a gun would go if someone on foot set it down, turned to `yaw`. In a building
  // that is up to the building. In the open it stands just ahead of them.
  emplace(p: Point, storey: number, lift: number, yaw: number): Moved {
    const at = this.map(p), ahead = this.map({ x: p.x - Math.sin(yaw), z: p.z - Math.cos(yaw) });
    const gap = Math.hypot(ahead.x - at.x, ahead.z - at.z), facing = { x: (ahead.x - at.x) / gap, z: (ahead.z - at.z) / gap };
    const site = this.obstacles.sitesNear(at.x, at.z).find(s => s.contains(at.x, at.z, storey));
    return { ...site ? site.mount(at, storey, facing) : { ...this.map({ x: p.x - .9 * Math.sin(yaw), z: p.z - .9 * Math.cos(yaw) }), facing }, lift };
  }
  // The length of a shot before it meets a wall.
  sight(from: Point & { y: number }, to: Point & { y: number }) {
    const length = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), found = new Set<Site>();
    for (let n = 0, count = Math.ceil(length / 8); n <= count; n++) {
      const t = count ? n / count : 0;
      for (const site of this.sites({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t })) found.add(site);
    }
    let free = 1;
    for (const site of found) {
      const y = roadHeight + this.floor(site);
      free = Math.min(free, site.sight({ ...this.map(from), y: from.y - y }, { ...this.map(to), y: to.y - y }));
    }
    return length * free;
  }
}
