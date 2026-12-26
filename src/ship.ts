import { Matrix4, Vector3 } from "three";
import {semiRoadFits,cargoHeight} from "./trailer.ts";
import { vanDoorway, vanLocal, vanRoad, vanRoadFits } from "./vanSpace.ts";
import {rearStairs,switchback,roadDeck,roofDeck,frontStairs,ladderFoot,ladderTop,wheelStops} from "./exterior.ts";
import { footing, snowPace, snowLimit, type Deposit } from "./snow.ts";
import { exposed, windStep, type Wind } from "./exposure.ts";
import { type Heading, type Staircase, straight, connections, turns, occupies, type Landing } from "./staircase.ts";
import { wallBlocked } from "./walls.ts";
import type { CabDoors } from "./doors.ts";
import { definitionOf, type Definition } from "./definitions.ts";
import type { Vehicle } from "./vehicle.ts";
import type { Ground } from "./ground.ts";
import { Footing } from "./site.ts";
import { blocked, consoleEdge } from "./furniture.ts";
export const decks = ["Cockpit", "Habitat", "Greenhouse", "Roof gangway"];
export * from "./exterior.ts";
export const links: StairLink[] = [
  { x: 4, z: -5, from: 0, to: 1, heading: "S" },
  { x: 4, z: -3, from: 1, to: 2, heading: "S" },
  { x: -4, z: 4, from: 0, to: 1 },
  { x: -4, z: 2, from: 1, to: 2 },
  { x: -1, z: -7, from: 0, to: 2, heading: "W" },
];
export type Position = Landing;

export function upperZ(l: StairLink) {
  return straight(l).flights[0].end.z;
}
export function destinations({ x, z, deck }: Position, list: StairLink[]) {
  const result: number[] = [];
  for (const l of list) {
    const { start, end } = straight(l).flights[0];
    for (const p of [start, end])
      if (p.deck === deck && p.x === Math.round(x) && p.z === Math.round(z))
        result.push(p === start ? l.to : l.from);
  }
  return result;
}
export function destination(p: Position, list: StairLink[]) {
  return destinations(p, list)[0];
}
export type Layout = Record<string, string>;
// Stairs derived from an installed layout. Editor drafts change in place, so
// they are never kept here and always work from their current contents.
const installed = new WeakMap<Layout, { links: StairLink[]; turns: ReturnType<typeof turns>; interior: Staircase[]; tiles: string[] }>();
// One vehicle's layout. Everything aboard asks its own vehicle for the plan.
export class Structure {
  #plan!: Layout;
  #definition!: Definition;
  constructor(plan: Layout) { this.install(plan); }
  get plan() { return this.#plan; }
  get definition() { return this.#definition; }
  install(next: Layout) {
    const plan = Object.freeze({ ...next });
    const links = stairsFor(plan), switchbacks = turns(plan);
    installed.set(plan, { links, turns: switchbacks, interior: [...links.map(straight), ...switchbacks], tiles: [] });
    this.#plan = plan;
    this.#definition = definitionOf(plan);
  }
}
export function interiorStairs(plan: Layout) {
  return installed.get(plan)?.interior ?? [...stairsFor(plan).map(straight), ...turns(plan)];
}
export function turnsFor(plan: Layout) {
  return installed.get(plan)?.turns ?? turns(plan);
}
export function customPassages(p: Position, plan: Layout) {
  const routes = interiorStairs(plan).flatMap((s) => connections(s, p));
  // At a shared landing both exits need the same directional controls.
  return routes.some(r => r.direction.z !== r.sign || !Number.isInteger(r.end.deck) ||
    !Number.isInteger(r.start.deck)) ? routes : [];
}
// Compact straight-link format retained for editor cycling and version 1 saves.
export type StairLink = { from: number; to: number; x: number; z: number; heading?: Heading };
export function stairKey(l: StairLink) {
  return ["stair", l.from, l.to, l.x, l.z].join(",") + (l.heading && l.heading !== "N" ? "," + l.heading : "");
}
export function stairsFor(plan: Layout) {
  const known = installed.get(plan);
  if (known) return known.links;
  const list = links.filter((l) => plan[stairKey(l)] !== "remove");
  for (const [key, value] of Object.entries(plan)) {
    if (!key.startsWith("stair,") || value !== "add") continue;
    const [, from, to, x, z] = key.split(",").map(Number);
    const heading = key.split(",")[5] as Heading;
    list.push({ from, to, x, z, ...(heading && { heading }) });
  }
  return list;
}
export function flightAt(d: number, x: number, z: number, list: StairLink[]) {
  return list.find(l => occupies(straight(l), d, x, z));
}
// A crowd aboard asks this many thousands of times a tick, so an installed layout
// remembers its answers.
export function tile(d: number, x: number, z: number, plan: Layout, paths?: Staircase[]): string {
  const known = installed.get(plan);
  if (!known || (paths && paths !== known.interior) || !Number.isInteger(d) || !Number.isInteger(x) || !Number.isInteger(z) ||
    d < -2 || d > 3 || Math.abs(x) > 15 || Math.abs(z) > 31) return findTile(d, x, z, plan, paths ?? interiorStairs(plan));
  return known.tiles[((d + 2) * 32 + x + 16) * 64 + z + 32] ??= findTile(d, x, z, plan, known.interior);
}
function findTile(d: number, x: number, z: number, plan: Layout, paths: Staircase[]) {
  if (!Number.isInteger(d) && d < 2)
    return customPassages({ deck: d, x, z }, plan).length ? "landing" : "void";
  const stairs = paths.find((s) => occupies(s, d, x, z));
  if (stairs) return connections(stairs, { deck: d, x, z }).length ? "landing" : "stairs";
  return baseTile(d, x, z, plan);
}
export function bareChassis(): Layout {
  const plan: Layout = { levels: "0" };
  for (const link of links) plan[stairKey(link)] = "remove";
  return plan;
}
// The factory plan. Layouts record only the changes from it.
export function homeship(): Layout {
  return {};
}
export function camperVan(): Layout {
  return {...bareChassis(), levels:"1", vehicle:"van",
    "0,-3,-7":"locker", "0,-3,-6":"counter", "0,-3,-5":"counter",
    "0,-3,-3":"bedS", "0,-3,-4":"foot", "0,-3,-2":"bedW", "0,-2,-2":"foot", "0,0,-4":"table",
    "0,0,-3":"sofa", "0,0,-2":"plant"};
}
export function semiLayout():Layout {
  return {...camperVan(),vehicle:"semi"};
}
export function isSemi(plan: Layout){
  return plan.vehicle==="semi";
}
// Both vehicles use the same one-level cab and boarding controls.
export function isVan(plan: Layout) {
  return plan.vehicle === "van" || isSemi(plan);
}
export function vanCell(d:number,x:number,z:number) {
  return d === 0 && x >= -3 && x <= 0 && z >= -7 && z <= -2;
}
export function factoryBody(plan: Layout) {
  return plan.levels === undefined;
}
export function levelCount(plan: Layout) {
  return Number(plan.levels ?? 3);
}
export function buildCell(d: number, x: number, z: number) {
  return [0,1,2].includes(d) && Number.isInteger(x) && Number.isInteger(z) &&
    Math.abs(x) <= 4 && Math.abs(z) <= 7 && !(d === 0 && z === -7 && x === 0);
}
export function baseTile(d: number, x: number, z: number, plan: Layout) {
  if (isVan(plan)) {
    if (d === roadDeck) return Math.abs(x) <= 7 && Math.abs(z) <= 9 && vanRoadFits({deck:d,x,z}) ? "road" : "void";
    if (d === 0 && x >= -3 && x <= 0 && (z === -8 || z === -9)) return "cab";
    if (!vanCell(d,x,z)) return "void";
    if (x === 0 && z === -7) return "door";
    return plan[[d,x,z].join()] ?? "floor";
  }
  if (!factoryBody(plan) && d === -1 && Math.abs(x) === 7) return "void";
  if (!factoryBody(plan) && d >= 0) {
    if (buildCell(d,x,z)) return plan[[d,x,z].join()] ?? "void";
    if (d > 2 || (d === 2 && z === 8) || (Math.abs(x) === 5 && Math.abs(z) <= 7)) return "void";
  }
  return plan[d + "," + x + "," + z] ?? original(d, x, z);
}
export const pillows: Position[] = [
  { deck: 0, x: -2, z: 6 },
  { deck: 1, x: 2, z: -6 },
  { deck: 2, x: -1, z: 6 },
];
export function original(d: number, x: number, z: number) {
  if (d === roadDeck)
    return (z === ladderFoot.z && x === ladderFoot.x) ||
      (z < ladderFoot.z && z >= -18 && Math.abs(x) <= 7)
      ? "road"
      : "void";
  if (
    d === 0 &&
    x >= 1 &&
    x <= 4 &&
    (z === -8 ||
      z === -9 ||
      (z === -10 && x >= 2) ||
      (z === ladderTop.z && (x === ladderTop.x || x === 3)))
  )
    return "patio";
  if (d === -1 && Math.abs(x) < 7) {
    if (x === 0 && z === -11) return "landing";
    if (x === 0 && z >= -10 && z <= 7) return "floor";
    if (Math.abs(x) <= 2 && (z === -9 || z === -8)) return "floor";
    if (Math.abs(x) <= 2 && z >= 3 && z <= 7)
      return z >= 4 && z <= 6 ? "engine" : "floor";
    return "void";
  }
  if (d === -1) return Math.abs(x) === 7 && Math.abs(z) <= 7 ? "walk" : "void";
  const a = Math.abs(x),
    b = Math.abs(z);
  if (d === 0 && z === -9 && x >= -3 && x <= 0) return "cab";
  if (d === 0 && z === -8 && x === 5) return "walk";
  if (d === 0 && z === -8 && x >= -5 && x <= 0)
    return x === -5 ? "walk" : x === -4 ? "door" : "cab";
  if (d === 0 && z === -7 && x === 0) return "door";
  if (d === 2 && z === 7 && x === 0) return "door";
  if (d === 2 && z === 8 && a <= 4) return x === -2 ? "landing" : "walk";
  if (d === roofDeck && x === 0 && b <= 7) return "walk";
  if (d > 2)
    return switchback.some(p => p.deck === d && p.x === x && p.z === z)
      ? "landing" : "void";
  if (a > 5 || b > 7) return "void";
  if (a === 5) return d === 0 ? "walk" : "void";
  // Five beds along the stern with an aisle between each two, and one crosswise on each side.
  if (d === 1 && z >= 6 && a % 2 === 0) return z === 7 ? "bedS" : "foot";
  if (d === 1 && z === 4 && (a === 2 || a === 3)) return a === 2 ? "foot" : x < 0 ? "bedW" : "bedE";
  if (a === 4) return d === 0 && (z === 0 || z === 5 || (x < 0 && z === -5)) ? "door" : "floor";
  // Removing a factory stair leaves bare floor, including its shaft.
  if(flightAt(d,x,z,links))return "floor";
  // Move the cab-wall fixtures and leave both shared platforms an inboard exit.
  if (d === 0 && x === -3 && z === -4) return "locker";
  if (d === 0 && (x === 1 || x === 2) && z === -6) return "engine";
  if (d === 1 && x === 3 && z === -7) return "counter";
  if (d === 1 && x === 3 && z === -3) return "floor";
  if (d === 1 && x === 3 && z === -5) return "locker";
  if (d === 1 && z === 2 && x <= -2) return "floor";
  if (d === 2 && x === -1 && z === -7) return "floor"; // Former express landing.
  if (d === 2 && x === -1 && z >= -5 && z <= -3) return "crop";
  // Preserve the open floor under the old central flights.
  if (d < 2 && x === -2 && z === 2) return "floor";
  if (d >= 1 && x === 2 && z === -2) return "floor";
  const pad = pillows[d];
  if (pad && pad.x === x && pad.z === z) return "pillow";
  if ((d===1 && z===-7 && (x===1 || x===2)) ||
      ((d===0 || d===2) && z===7 && (x===-2 || x===-1))) return "sofa";
  if ((d === 2 && x === 3 && z === 1) || ((d === 0 || d === 1) && x === -3 && z === 1)) return "tree";
  if (d === 2 && x === -2 && z === 6) return "floor"; // Greenhouse sofa approach.
  if (d === 2 && x >= 2 && x <= 3 && z >= 2 && z <= 4) return "pen";
  // Bow planting aisle.
  if (d === 2 && x === 2 && z === -6) return "floor";
  if (
    d === 2 &&
    ((a === 2 && b >= 2 && b !== 5) ||
      (a === 3 && b !== 0 && b !== 5) ||
      b === 7)
  )
    return "crop";
  if (d === 0 && z === 2 && x === -1) return "floor";
  if (d !== 2 && b === 2 && a !== 0) return "wall";
  if (b === 7 && a <= 2 && (d === 0 || z < 0)) return d === 0 ? "engine" : "counter";
  if (a === 3 && b === 3) return "locker";
  if (a === 2 && b === 4) return d === 0 ? "engine" : "table";
  if (a === 3 && b === 1) return "plant";
  return "floor";
}
const walkable = new Set(["walk", "door", "landing", "platform", "floor", "pillow", "room", "cab", "patio", "road"]);
export function open(d: number, x: number, z: number, plan: Layout, paths?: Staircase[]) {
  return walkable.has(tile(d, x, z, plan, paths));
}
// A one-cell walkway leaves this much travel on each side of the player.
const radius = 0.2;
const clearance = 0.5 - radius - 1e-6;
const lip = consoleEdge(radius);
// A partition follows adjacent panels. At a bend both runs meet in the cell.
export function partition(d: number, x: number, z: number, plan: Layout) {
  const across = tile(d, x - 1, z, plan) === "wall" || tile(d, x + 1, z, plan) === "wall";
  const lengthwise = tile(d, x, z - 1, plan) === "wall" || tile(d, x, z + 1, plan) === "wall";
  return { across: across || !lengthwise, lengthwise };
}

// Around the parked homeship, whose steps come down in front of the bow.
function truckRoadFits({ x, z }: { x: number; z: number }) {
  if (Math.abs(x) < 6 && z > -10.4 && z < 8.2) return false;
  // Only the foot of the steps is clear beside them.
  return !(z > ladderFoot.z - .5 + radius - 1e-6 && z <= -10.4 && x > ladderFoot.x + .5 - radius && x < ladderTop.x + 1);
}
export function fitsFloor(p: Position, plan: Layout, bend = 0) {
  if (isVan(plan)) {
    if (p.deck === roadDeck) return isSemi(plan) ? semiRoadFits(p,bend) : vanRoadFits(p);
    if (p.deck === 0 && p.x >= -3.5 && p.x <= .5 && vanDoorway(p.x,p.z)) return true;
  }
  if (p.deck === roadDeck) return truckRoadFits(p);
  if (wallBlocked(p, radius, plan) || blocked(p, radius)) return false;
  for (const i of [-radius, radius]) for (const j of [-radius, radius]) {
    const x = Math.round(p.x + i), z = Math.round(p.z + j);
    if (open(p.deck, x, z, plan)) continue;
    if (tile(p.deck, x, z, plan) !== "wall") return false;
    const panel = partition(p.deck, x, z, plan);
    if (panel.across && Math.abs(p.z - z) < radius + 0.05) return false;
    if (panel.lengthwise && Math.abs(p.x - x) < radius + 0.05) return false;
  }
  return true;
}

export function move(p: Position, dx: number, dz: number, plan: Layout, doors?: CabDoors) {
  // Test the four corners separately on each axis so the player slides along walls.
  function fits(x: number, z: number) {
    if (doors?.blocks(x, z, radius, p.deck)) return false;
    return fitsFloor({ x, z, deck: p.deck }, plan);
  }
  if (fits(p.x + dx, p.z)) p.x += dx;
  else if (dx && !dz && p.deck === 0 && p.z < lip.near && p.z >= lip.far - 1e-8) {
    // Follow the shallow lip between neighboring instrument panels.
    const z = Math.min(lip.near, p.z + Math.abs(dx));
    if (fits(p.x, z)) p.z = z;
  }
  if (fits(p.x, p.z + dz)) p.z += dz;
}

export type Passage = {
  start: Position;
  end: Position;
  sign: number;
  progress: number;
  direction?: { x: number; z: number };
};
export function rearPassages(p: Position) {
  return connections(rearStairs, p);
}
export function frontPassages(p: Position) {
  return connections(frontStairs, p);
}
export function passage(
  p: Position,
  plan: Layout,
  vertical?: number,
): Passage | undefined {
  if (isVan(plan)) return;
  if (p.deck >= 2 && p.z >= 7.5) return rearPassages(p)[0];
  const x = Math.round(p.x),
    z = Math.round(p.z),
    deck = p.deck;
  if (z === ladderTop.z) return frontPassages(p)[0];
  const matches = (r: Passage) => vertical === undefined || r.sign === vertical;
  for (const stairs of interiorStairs(plan)) {
    const route = connections(stairs,p).find(matches);
    if (!route) continue;
    if (customPassages(p, plan).length) return route;
    // Straight interiors keep the original centered entry and camera controls.
    return { start: route.start, end: route.end, sign: route.sign, progress: 0 };
  }
  if (
    factoryBody(plan) && wheelStops.includes(z) &&
    ((deck === 0 && Math.abs(x) === 5) || (deck === -1 && Math.abs(x) === 7))
  ) {
    const end = deck === 0 ? -1 : 0;
    return {
      start: { x, z, deck },
      end: { x: Math.sign(x) * (end === 0 ? 5 : 7), z, deck: end },
      sign: deck === 0 ? 1 : -1,
      progress: 0,
    };
  }
}
export class Walker {
  trailerAngle=0;
  // The land around the vehicle. Without it, the road is flat and empty.
  ground?: Ground;
  footing = new Footing();
  // How far their feet are above the parked vehicle's own patch of road.
  lift = 0;
  readonly vehicle: Vehicle;
  p: Position;
  route?: Passage;
  // Fraction of full walking speed, from how far a thumbstick is pushed.
  effort = 1;
  // The player's view has turned since they chose this direction. They keep
  // going the same way, but must choose again before starting down a flight.
  held = false;
  constructor(p: Position, vehicle: Vehicle) {
    this.p = p;
    this.vehicle = vehicle;
  }
  get structure() { return this.vehicle.structure; }
  get doors() { return this.vehicle.doors; }
  get onLadder() {
    return (
      this.route?.start.deck === roadDeck || this.route?.end.deck === roadDeck
    );
  }
  get doorPosition() {
    return isVan(this.structure.plan) ? vanLocal(this.p) : this.p;
  }
  get offboard() {
    return this.p.deck === roadDeck || this.onLadder;
  }
  get side() {
    if (this.offboard) return 0;
    return Math.abs(this.p.x) >= 4.5 ? Math.sign(this.p.x) : 0;
  }
  get afoot() { return this.p.deck === roadDeck && !this.route; }
  // The building they are in.
  get site() { return this.afoot ? this.footing.site : undefined; }
  // Nothing on the ground can reach them.
  get upstairs() { return !!this.site && this.footing.height - this.ground!.floor(this.site) > .6; }
  // How far they are from the nearest side of the vehicle, on foot.
  get strayed() {
    return this.afoot ? Math.hypot(Math.max(0, Math.abs(this.p.x) - 6), Math.max(0, -11 - this.p.z, this.p.z - (isSemi(this.structure.plan) ? 40 : 8))) : 0;
  }
  // Work out what is underfoot after being put somewhere, such as by a save.
  arrive(storey = 0, raised?: number) {
    this.footing = this.afoot && this.ground ? this.ground.arrive(this.p, storey, raised) : new Footing();
    this.lift = this.#height;
  }
  // The vehicle stands level, so ease onto sloping ground beside it.
  get #height() {
    const t = Math.min(1, this.strayed / 3);
    return this.site ? this.footing.height : this.footing.height * t * t * (3 - 2 * t);
  }
  // Snow where they stand. Buildings keep it out, and beyond the detailed
  // drifts around the vehicle, there is always a way through.
  depth(snow: Deposit[] | undefined, p: Position) {
    if (p.deck !== roadDeck) return footing(snow, p);
    if (this.site && this.ground?.site(p)) return 0;
    const depth = footing(snow, p);
    return Math.abs(p.x) > 68 || Math.abs(p.z) > 100 ? Math.min(depth, .8) : depth;
  }
  // Up on the back of a semi.
  get onTrailer() {
    return this.afoot && isSemi(this.structure.plan) && cargoHeight(this.p, this.trailerAngle) > 0;
  }
  // The vehicle moved, so the ground they stand on slid through its frame. Stay
  // on the same spot, unless the vehicle is in the way and pushes them along.
  slide(motion: Matrix4) {
    if (!this.afoot || this.onTrailer) return;
    const { p, footing: { storey, raised } } = this, { x, z } = new Vector3(p.x, 0, p.z).applyMatrix4(motion);
    if (fitsFloor({ deck: roadDeck, x, z }, this.structure.plan, this.trailerAngle)) Object.assign(p, { x, z });
    if (this.ground) this.footing = this.ground.arrive(p, storey, raised);
  }
  // Pushed by a blow, stopping at whatever is solid.
  shove(dx: number, dz: number) {
    const { p } = this;
    if (p.deck !== roadDeck) return move(p, dx, dz, this.structure.plan, this.doors);
    if (this.tread(p.x + dx, p.z)) p.x += dx;
    if (this.tread(p.x, p.z + dz)) p.z += dz;
  }
  // Try to step to a place on the road deck.
  private tread(x: number, z: number) {
    const { p, ground } = this;
    const fits = (x: number, z: number) => fitsFloor({ deck: roadDeck, x, z }, this.structure.plan, this.trailerAngle);
    if (!fits(x, z) && fits(p.x, p.z)) return false;
    if (!ground) return true;
    const next = ground.tread(p, { x, z }, this.footing);
    if (next) this.footing = next;
    return !!next;
  }
  get exposed() {
    if (this.site) return false;
    return this.route ? exposed(this.route.start) && exposed(this.route.end) : exposed(this.p);
  }
  // The collision deck stays at the origin until the route releases.
  // Sample the far half of a flight on its destination deck instead.
  get snowPosition() {
    return this.route && this.route.progress>.5 ? {...this.p,deck:this.route.end.deck} : this.p;
  }
  get height() {
    const r = this.route;
    if (!r) return this.p.deck;

    // Each endpoint contributes half a cell of flat travel.
    const span = Math.hypot(r.end.x-r.start.x, r.end.z-r.start.z);
    const t = Math.max(0, Math.min(1, (span*r.progress-0.5)/(span-1)));
    return r.start.deck + (r.end.deck-r.start.deck)*t;
  }
  snowBlocked = false;
  // The buried cell the player last tried to enter. It outlives the key press
  // until they walk off, so one hand can release the movement and shovel.
  snowTarget?: Position;
  private snowFrom?: Position;
  stamina = 1;
  running = false;
  exhausted = false;
  recoveryDelay = 0;
  resetInput(){
    this.snowBlocked=false;
    this.snowTarget=undefined;
    this.held=false;
    this.running=false;
  }

  // Let the doors know where this player is headed. Each tick, everyone aboard
  // approaches, then the doors advance once, then everyone steps. Directions are
  // in the vehicle's frame: +x is starboard and +z is aft.
  approach(x: number, z: number) {
    this.doors.approach(this.doorPosition, x, z);
  }

  step(x: number, z: number, dt: number, parked = true, run = false, wind?: Wind, snow?: Deposit[]) {
    this.snowBlocked = false;
    const canRun = run && !this.exhausted && !!(x || z);
    const result = this.travel(x, z, dt, parked, canRun, this.exposed ? wind : undefined, snow);
    if (!this.afoot) this.footing = new Footing();
    this.lift += (this.#height - this.lift) * (1 - Math.exp(-14 * dt));
    const from = this.snowFrom;
    if (!this.snowBlocked && (x || z) && (result.x || result.z || result.climbing) ||
        from && (from.deck !== this.p.deck || Math.hypot(this.p.x-from.x,this.p.z-from.z) > .6))
      this.snowTarget = this.snowFrom = undefined;
    // Only actual strides on flat ground cost stamina.
    this.running = canRun && result.stride;
    if (this.running) {
      this.stamina = Math.max(0, this.stamina - dt / 4);
      this.recoveryDelay = 0.65;
      if (this.stamina < 1e-9) {
        this.stamina = 0;
        this.exhausted = true;
      }
    } else if (this.recoveryDelay > 0) {
      this.recoveryDelay = Math.max(0, this.recoveryDelay - dt);
    } else {
      this.stamina = Math.min(1, this.stamina + dt / 6);
      if (this.stamina >= 0.3) this.exhausted = false;
    }
    return result;
  }

  private travel(x: number, z: number, dt: number, parked: boolean, run: boolean, wind?: Wind, snow?: Deposit[]) {
    const { plan } = this.structure;
    const stop = (at: Position) => {
      this.snowBlocked = true;
      // Wind alone can press the player against a bank without them asking.
      if (x || z) {
        this.snowTarget = {deck:at.deck,x:at.x,z:at.z};
        this.snowFrom = {...this.p};
      }
      return {x:0,z:0,climbing:false,stride:false};
    };
    const p = this.p;
    // Straight flights run fore and aft inside, and outboard from the walkways.
    const { side } = this, onward = side ? x * side : z;
    const pace = snowPace(this.depth(snow,p));
    if (!this.route && !pace) return stop(p);
    // On flights, apply the destination pace after resolving wind so
    // reversing toward a clear landing remains possible during snowfall.
    const elapsed = this.route ? dt : dt*pace;
    const scale = (elapsed * 2.9 * this.effort) / Math.max(1, Math.hypot(x, z));
    const distance = run ? scale * 1.7 : scale;
    if (!isVan(plan) && !this.route && !this.held) {
      const options = Math.round(p.z) === ladderTop.z ? frontPassages(p)
        : p.deck >= 2 && p.z >= 7.5 ? rearPassages(p) : customPassages(p, plan);
      const candidate = options.length
        ? options.find(({ direction: dir }) =>
            dir.x * x + dir.z * z > 0.5)
        : passage(p, plan, Math.sign(onward));
      if (candidate && (candidate.direction || onward * candidate.sign > 0.5)) {
        const { start, end } = candidate;
        const road = start.deck === roadDeck || end.deck === roadDeck;
        if (!parked && road) return { x: 0, z: 0, climbing: false, stride: false };
        if (footing(snow,end)>=snowLimit) return stop(end);

        // Walk freely on the platform until the leading edge meets the flight.
        const alongX = start.x !== end.x;
        const across = alongX ? p.z - start.z : p.x - start.x;
        const forward = alongX
          ? (p.x - start.x) * Math.sign(end.x - start.x)
          : (p.z - start.z) * Math.sign(end.z - start.z);
        const threshold = candidate.direction ? clearance : 0;
        if (Math.abs(across) > 0.5 - radius) {
          // Ease past a rail post only as far as needed to fit the opening.
          const shift = -Math.sign(across) * Math.min(scale, Math.abs(across) - clearance);
          if (alongX) p.z += shift;
          else p.x += shift;
          return { x: alongX ? 0 : shift, z: alongX ? shift : 0, climbing: false, stride: false };
        }
        if (forward + distance >= threshold || (alongX && !candidate.direction))
          this.route = candidate;
      }
    }
    if (this.route) {
      const r = this.route;
      const { start, end, direction } = r;
      const alongX = start.x !== end.x;
      const axis = alongX ? "x" : "z";
      const cross = alongX ? "z" : "x";
      const span = end[axis] - start[axis];
      const length = Math.abs(span);
      const before = { ...p };
      const inputAlong = direction
        ? x * direction.x + z * direction.z
        : onward * r.sign;
      const inputAcross = alongX ? z : x;
      const run = length - 1;
      // Keep a firm grip on stair rails. Wind changes the climb speed
      // along the flight, but cannot initiate a climb or knock us sideways.
      let advance = inputAlong * scale * length / (2 * run);
      if (wind && advance) {
        const delta = advance*Math.sign(span);
        const step = windStep(alongX ? delta : 0, alongX ? 0 : delta, dt, wind);
        advance = (alongX ? step.dx : step.dz)*Math.sign(span);
      }
      if (advance) {
        const landing = advance>0 ? end : start;
        if (footing(snow,landing)>=snowLimit) return stop(landing);
        // Sample ahead on the actual flight so a clear landing cannot
        // bypass a buried tread. Backing away samples the opposite side.
        const ahead={...this.snowPosition};
        ahead[axis]+=advance*Math.sign(span);
        const treadPace=snowPace(footing(snow,ahead));
        if(!treadPace) return stop(ahead);
        advance *= treadPace;
      }
      const distance = (p[axis] - start[axis]) * Math.sign(span) + advance;
      const crossPace=snowPace(footing(snow,this.snowPosition));
      const offset = p[cross] - start[cross] + inputAcross * scale * crossPace;
      p[cross] = start[cross] + Math.max(-clearance, Math.min(clearance, offset));
      r.progress = Math.min(1, Math.max(0, distance / length));
      p[axis] = start[axis] + Math.sign(span) * Math.min(length, distance);
      // Release the flight as soon as the whole footprint fits on a bend.
      const turning = Math.abs(inputAcross) > 0.5 && !alongX;
      const backingOut = inputAlong < 0 && this.onLadder;
      const edge = direction || turning || backingOut ? clearance : 0;
      if (distance >= length - edge || (distance <= edge && inputAlong <= 0)) {
        const landing = distance >= length - edge ? end : start;
        if (footing(snow,landing)>=snowLimit) {
          Object.assign(p,before);
          r.progress = Math.max(0,(before[axis]-start[axis])/span);
          return stop(landing);
        }
        p.deck = landing.deck;
        if (!edge || distance < 0) p[axis] = landing[axis];
        this.route = undefined;
      }
      return { x: p.x - before.x, z: p.z - before.z, climbing: advance !== 0, stride: false };
    }
    const before = { ...p };
    const motion = wind ? windStep(x*distance,z*distance,elapsed,wind) : {dx:x*distance,dz:z*distance};
    if (isVan(plan) && (p.deck === roadDeck || p.z < -7)) {
      const start = vanLocal(before);
      const local = {...start};
      let buried: Position | undefined;
      const attempt = (nx:number,nz:number) => {
        const crossing = vanDoorway(nx,nz);
        const outside = crossing ? nx < -3.5 || nx > .5 : p.deck === roadDeck;
        if (outside !== (p.deck === roadDeck) && !parked) return false;
        if ((!outside || crossing) && this.doors.blocks(nx,nz,radius)) return false;
        const next = outside ? vanRoad(nx,nz) : {deck:0,x:nx,z:nz};
        if (!fitsFloor(next,plan,this.trailerAngle)) return false;
        if(isSemi(plan) && outside && p.deck===roadDeck &&
          Math.abs(cargoHeight(p,this.trailerAngle)-cargoHeight(next,this.trailerAngle))>.35) return false;
        if (this.depth(snow,next)>=snowLimit) {
          buried = next;
          return false;
        }
        if (outside && !this.tread(next.x,next.z)) return false;
        Object.assign(p,next);
        local.x=nx;
        local.z=nz;
        return true;
      };
      if (!attempt(local.x+motion.dx,local.z) && x && !z && Math.abs(local.z+8)<.75) {
        // A straight approach passes the seat through the front aisle, then
        // aligns with the opening. The leaf must still clear the player's width.
        const atDoor = Math.abs(Math.abs(local.x+1.5)-2)<.65;
        const target = atDoor ? -8 : -8.53;
        const delta = target-local.z;
        attempt(local.x,local.z+Math.sign(delta)*Math.min(scale,Math.abs(delta)));
      }
      attempt(local.x,local.z+motion.dz);
      const dx=local.x-start.x, dz=local.z-start.z;
      if (buried && !dx && !dz) return stop(buried);
      return {x:dx,z:dz,climbing:false,stride:dx*x+dz*z>0};
    }
    // If the player turns along the gangway while still straddling the
    // jamb, finish clearing it at walking speed instead of snapping outward.
    if (p.deck===0 && this.side && !motion.dx && motion.dz && Math.abs(p.x)<4.71) {
      const outward=Math.min(Math.abs(motion.dz),4.71-Math.abs(p.x));
      motion.dx=this.side*outward;
      motion.dz=Math.sign(motion.dz)*(Math.abs(motion.dz)-outward);
    }
    if (p.deck === roadDeck) {
      // Slide along whatever is in the way.
      if (this.tread(p.x + motion.dx, p.z)) p.x += motion.dx;
      if (this.tread(p.x, p.z + motion.dz)) p.z += motion.dz;
    } else move(p, motion.dx, motion.dz, plan, this.doors);
    // Center a doorway crossing on the narrow gangway.
    if (p.deck === -1 && this.side) p.x = Math.sign(p.x) * 7;
    if (p.deck >= 0) {
      if (this.held && this.side && Math.abs(p.x) > 5) p.x = 5 * this.side;
    }
    if (this.depth(snow,p)>=snowLimit) {
      const buried = {...p};
      Object.assign(p,before);
      return stop(buried);
    }
    const dx = p.x - before.x, dz = p.z - before.z;
    return { x: dx, z: dz, climbing: false, stride: dx * x + dz * z > 0 };
  }
}
