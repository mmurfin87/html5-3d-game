import { stairCells, type Furniture, type Piece } from "./floorPlan.ts";
import type { Point } from "./outline.ts";
import { doorReach } from "./doors.ts";
import { nearest, sides, Site, thickness, type Flight } from "./site.ts";
import type { PowerPlan, Supply } from "./supply.ts";
import { cells, mapMetres, trial } from "./worldScale.ts";

// A building drawn by hand rather than worked out from its footprint. It comes with
// the map, already in whole cells: `scripts/blueprint.mjs` makes one from a drawing.
// Each storey has its own shape, so one can reach out over open ground or stop short
// of the one below, and any number of stairs join them.
export type Blueprint = {
  label: string;
  at: [number, number]; // Longitude and latitude of the north-west corner of the grid.
  columns: number;
  rows: number;
  pitch: number; // Metres from one storey to the next.
  levels: {
    cells: number[]; // What each cell is, row by row from the north-west, as kind then how many.
    edges: number[]; // Runs along the low side of cells: i, j, length, then twice the kind, plus one along the top.
    furniture: number[]; // i, j, which piece, quarter turns.
  }[];
  stairs: number[][]; // i, j, di, dj, length, width, lowest storey, highest.
  // Mounted guns, each on one side of a cell: i, j, one if that is the top side, storey,
  // and one or minus one for firing toward higher or lower i or j.
  guns?: number[][];
  // Electricity of its own: see `supply.ts`.
  power?: {
    capacity: number;
    standby: number;
    hours: number;
    breakers: [string, number][]; // The name of each and its load.
    feeds: number[][]; // What each feeds: breaker, storey, then the cells from i0, j0 up to i1, j1.
    controls: number[][]; // The generator's switch and the breaker panel, placed as guns are, then 0 or 1.
  };
};
// What a cell is. A well is indoors with no floor, open to the storey below. Nobody
// can stand in a well or in anything solid: a lift shaft, a column, plant on a roof.
export const air = 0, floor = 1, deck = 2, well = 3, solid = 4;
// What runs along the side of a cell. Only a door lets anyone through, and a lock is a
// door with leaves that slide, worked by the breaker that feeds it. A port is a
// wall with an opening for a gun, from sill to head.
export const wall = 1, glass = 2, door = 3, rail = 4, port = 5, lock = 6;
export const pieces: Piece[] = ["bed", "wardrobe", "sofa", "table", "counter", "stove", "fridge", "tub", "sink", "shelf", "crate", "bench", "desk", "cabinet", "pew", "altar", "plant",
  "cot", "gurney", "wheelchair", "drip", "cart", "monitor", "chair", "screen", "locker", "hamper", "tank", "scanner", "couch", "lamp", "machine", "vending",
  "gurneyDown", "chairDown", "cartDown", "wheelchairDown", "dripDown",
  "terminal", "labBench", "bin", "cotLeft", "cotDown", "screenDown", "shelfDown", "cabinetDown", "tableDown", "benchDown", "lockerOpen", "plantDown", "binDown", "heap", "body", "pile", "engine"];
const margin = 3; // Cells outside the walls where a pursuer finds its way around.
const far = 65535; // Steps to somewhere that cannot be reached.
// Heights as a share of a storey: a window's sill and head, a door's head, a railing's top.
// A storey here is several times the height of the people in it, so sills and railings
// are set by them and not by the storey: a railing comes two thirds of the way up someone.
// In the trial storeys are 3 m, and these are 1.05, 2.25, 2.1 and 1.1 m.
export const sill = trial ? .35 : .15, head = trial ? .75 : .62, lintel = trial ? .7 : .52, railing = trial ? .37 : .17;

type Landing = { storey: number; cells: [number, number][]; arrives: number; to: [number, number][]; length: number; steps?: Uint16Array };
// How far from a door in Auto something coming up to it opens it, and how far off it
// may stand and keep it open. A cell here is half a metre. In a doorway is as close as
// a leaf would come to touching them, and no further, or one of the dead who leans on
// a door that is closing would open it again.
const ahead = 2.5, beside = .8, amid = .3;

export type Run = { i: number; j: number; length: number; top: boolean; kind: number };
export function runs(edges: readonly number[]) {
  const found: Run[] = [];
  for (let n = 0; n < edges.length; n += 4) found.push({ i: edges[n], j: edges[n + 1], length: edges[n + 2], top: !!(edges[n + 3] & 1), kind: edges[n + 3] >> 1 });
  return found;
}

export class Drawn extends Site {
  readonly blueprint: Blueprint;
  readonly furniture: Map<number, Furniture>[];
  #cells: Uint8Array[];
  #edges: Uint8Array[];
  #treads: Set<number>[]; // The cells of the stairs on each storey.
  #doors?: { sill: Point; out: Point }[];
  // The doors that slide, the storey each is on and the breaker that feeds it, and
  // which of them runs along the side of each cell.
  #locks: (Run & { storey: number; breaker?: number })[];
  override get locks() { return this.#locks; }
  #lockAt: Map<number, number>[];
  // `origin` is where the north-west corner of the grid is on the map.
  constructor(id: string, blueprint: Blueprint, origin: Point, cell: number, tall: number) {
    const { columns, rows, levels } = blueprint, ground = unpack(levels[0].cells, columns * rows);
    const flights = blueprint.stairs.map(([i, j, di, dj, length, width, low, high]): Flight => ({ i, j, di, dj, length, width, low, high }));
    super(id, {
      origin, u: { x: 1, z: 0 }, cell, columns, rows, area: columns * rows,
      edges: [[0, 0, 1, 0, columns], [columns, 0, 0, 1, rows], [columns, rows, -1, 0, columns], [0, rows, 0, -1, rows]]
        .map(([i, j, di, dj, length]) => ({ i, j, di, dj, length, ni: dj, nj: -di })),
      has: (i, j) => i >= 0 && j >= 0 && i < columns && j < rows && ground[j * columns + i] === floor,
    }, { style: "office", label: blueprint.label, storeys: levels.length, pitch: blueprint.pitch / mapMetres, openings: [] }, tall, [], flights);
    this.blueprint = blueprint;
    this.#cells = levels.map((l, n) => n ? unpack(l.cells, columns * rows) : ground);
    this.#edges = levels.map(l => {
      const edges = new Uint8Array(2 * (columns + 1) * (rows + 1));
      for (const { i, j, length, top, kind } of runs(l.edges))
        for (let n = 0; n < length; n++) edges[2 * this.key(top ? i + n : i, top ? j : j + n) + Number(top)] = kind;
      return edges;
    });
    this.furniture = levels.map(l => {
      const found = new Map<number, Furniture>();
      for (let n = 0; n < l.furniture.length; n += 4) {
        const [i, j, piece, turn] = l.furniture.slice(n, n + 4);
        found.set(this.key(i, j), { piece: pieces[piece], i, j, turn });
      }
      return found;
    });
    this.#treads = levels.map((_, storey) => new Set(flights.filter(f => storey >= f.low && storey <= f.high)
      .flatMap(f => stairCells(f).map(([i, j]) => this.key(i, j)))));
    this.#locks = levels.flatMap((l, storey) => runs(l.edges).filter(r => r.kind === lock).map(r =>
      ({ ...r, storey, breaker: this.feed(r.i, r.j, storey) ?? (r.top ? this.feed(r.i, r.j - 1, storey) : this.feed(r.i - 1, r.j, storey)) })));
    this.#lockAt = levels.map(() => new Map());
    this.locks.forEach(({ i, j, length, top, storey }, door) => {
      for (let n = 0; n < length; n++) this.#lockAt[storey].set(2 * this.key(top ? i + n : i, top ? j : j + n) + Number(top), door);
    });
  }
  key(i: number, j: number) { return j * (this.blueprint.columns + 1) + i; }
  // A drawn building has no rooms to work out.
  override plan(): never { throw Error("This building was drawn by hand"); }
  kind(i: number, j: number, storey: number) {
    const { columns, rows } = this.blueprint;
    return i >= 0 && j >= 0 && i < columns && j < rows ? this.#cells[storey]?.[j * columns + i] ?? air : air;
  }
  override has(i: number, j: number, storey: number) {
    const kind = this.kind(i, j, storey);
    return kind === floor || kind === deck;
  }
  // What runs along the low side of a cell: its left, or its top.
  edge(i: number, j: number, top: boolean, storey: number) {
    const { columns, rows } = this.blueprint;
    return i >= 0 && j >= 0 && i <= columns && j <= rows ? this.#edges[storey]?.[2 * this.key(i, j) + Number(top)] ?? 0 : 0;
  }
  // What is between a cell and its neighbor above, right, below or left.
  between(i: number, j: number, side: number, storey: number) {
    return side === 0 ? this.edge(i, j, true, storey) : side === 1 ? this.edge(i + 1, j, false, storey) : side === 2 ? this.edge(i, j + 1, true, storey) : this.edge(i, j, false, storey);
  }
  // Whether stairs come up through a cell or go on up from it.
  stepped(i: number, j: number, storey: number) { return !!this.#treads[storey]?.has(this.key(i, j)); }
  override barred(i: number, j: number, radius: number, storey: number) {
    const r = radius + thickness, ci = Math.floor(i), cj = Math.floor(j), furniture = this.furniture[storey];
    const touches = (a: number, b: number, di: number, dj: number) => {
      const t = Math.max(0, Math.min(1, (i - a) * di + (j - b) * dj));
      return Math.hypot(i - a - di * t, j - b - dj * t) < r;
    };
    const within = (a: number, b: number, half: number) => Math.abs(i - a - .5) < half + radius && Math.abs(j - b - .5) < half + radius;
    for (let b = cj - 1; b <= cj + 1; b++) for (let a = ci - 1; a <= ci + 1; a++) {
      const left = this.edge(a, b, false, storey), top = this.edge(a, b, true, storey);
      if (left && left !== door && (left === lock ? this.#shuts(a, b, false, storey, i, j, r) : touches(a, b, 0, 1))) return true;
      if (top && top !== door && (top === lock ? this.#shuts(a, b, true, storey, i, j, r) : touches(a, b, 1, 0))) return true;
      if (this.kind(a, b, storey) === solid && within(a, b, .5)) return true;
      if (furniture?.has(this.key(a, b)) && within(a, b, .42)) return true;
    }
    return false;
  }
  override get climbed() { return true; }
  override beside(x: number, z: number) {
    const { i, j } = this.local(x, z), { columns, rows } = this.blueprint;
    return i >= -margin && j >= -margin && i < columns + margin && j < rows + margin;
  }
  // Finding the way on foot. Each storey is a grid with a margin all round it, where
  // on the ground a pursuer finds its way around the outside.
  get #width() { return this.blueprint.columns + 2 * margin; }
  #at(i: number, j: number) { return (j + margin) * this.#width + i + margin; }
  #ways: Uint8Array[] = [];
  // Which of its four neighbors each cell of a storey leads to, a bit for each side.
  #open(storey: number) {
    if (this.#ways[storey]) return this.#ways[storey];
    const { columns, rows } = this.blueprint, ways = new Uint8Array(this.#width * (rows + 2 * margin)), furniture = this.furniture[storey];
    // Outside is open ground, but only on the ground.
    const stands = (i: number, j: number) => (storey ? this.has(i, j, storey) : this.kind(i, j, 0) === floor || this.kind(i, j, 0) === air) &&
      !this.stepped(i, j, storey) && !furniture.has(this.key(i, j));
    for (let j = -margin; j < rows + margin; j++) for (let i = -margin; i < columns + margin; i++) {
      if (!stands(i, j)) continue;
      sides.forEach(([x, z], side) => {
        const a = i + x, b = j + z, between = this.between(i, j, side, storey);
        if (a >= -margin && b >= -margin && a < columns + margin && b < rows + margin && (!between || between === door || between === lock && this.#opensSide(i, j, side, storey)) && stands(a, b)) ways[this.#at(i, j)] |= 1 << side;
      });
    }
    return this.#ways[storey] = ways;
  }
  // Steps on foot from every cell of a storey to the nearest of some cells.
  #steps(storey: number, goals: readonly (readonly [number, number])[]) {
    const ways = this.#open(storey), width = this.#width, steps = new Uint16Array(ways.length).fill(far), queue = new Int32Array(ways.length);
    let count = 0;
    for (const [i, j] of goals) {
      steps[queue[count++] = this.#at(i, j)] = 0;
    }
    const move = [-width, 1, width, -1];
    for (let n = 0; n < count; n++) {
      const here = queue[n];
      // Walls are the same from both sides, so the way back is the way there.
      for (let side = 0; side < 4; side++) {
        const next = here + move[side];
        if (!(ways[next] & 1 << (side ^ 2)) || steps[next] !== far) continue;
        steps[next] = steps[here] + 1;
        queue[count++] = next;
      }
    }
    return steps;
  }
  // Where someone stands to start up or down each flight, and where that takes them.
  #landings?: Landing[];
  get #ends() {
    return this.#landings ??= this.flights.flatMap((f): Landing[] => {
      const end = (n: number) => stairCells({ ...f, i: f.i + f.di * n, j: f.j + f.dj * n, length: 1 }), foot = end(-1), top = end(f.length);
      return Array.from({ length: f.high - f.low }, (_, n) => f.low + n).flatMap(storey => [
        { storey, cells: foot, arrives: storey + 1, to: top, length: f.length + 1 },
        { storey: storey + 1, cells: top, arrives: storey, to: foot, length: f.length + 1 },
      ]);
    });
  }
  // The way to whoever was last asked for, kept while they stay near where they were.
  #chases: { storey: number; i: number; j: number; steps: Uint16Array; costs: number[] }[] = [];
  #chase(storey: number, i: number, j: number) {
    const found = this.#chases.find(c => c.storey === storey && c.steps[this.#at(i, j)] <= 2);
    if (found) return found;
    const steps = this.#steps(storey, [[i, j]]), ends = this.#ends, costs = ends.map(() => Infinity);
    for (const end of ends) end.steps ??= this.#steps(end.storey, end.cells);
    // How far it is from each landing by way of its flight, however many more follow.
    const from = (storey: number, cell: number, costs: readonly number[]) => ends.reduce((best, end, n) =>
      end.storey === storey && end.steps![cell] !== far ? Math.min(best, end.steps![cell] + costs[n]) : best, Infinity);
    for (let changed = true; changed;) {
      changed = false;
      ends.forEach((end, n) => {
        const cell = this.#at(...end.to[0]);
        const cost = end.length + Math.min(end.arrives === storey && steps[cell] !== far ? steps[cell] : Infinity, from(end.arrives, cell, costs));
        if (cost < costs[n]) {
          costs[n] = cost;
          changed = true;
        }
      });
    }
    const chase = { storey, i, j, steps, costs };
    this.#chases.unshift(chase);
    this.#chases.length = Math.min(this.#chases.length, 4);
    return chase;
  }
  override toward(from: Point, to: Point) { return this.route(from, 0, to, 0); }
  // Which way to go from one storey to reach someone on another, or the same: across
  // the floor, or to whichever stairs lead there soonest. On the stairs, `storey` is
  // the one they climb from. Returns `to` itself once there is nothing in between.
  override route(from: Point, storey: number, to: Point, goal: number): Point {
    this.#heed();
    const { columns, rows } = this.blueprint, a = this.local(from.x, from.z), b = this.local(to.x, to.z);
    const i = Math.floor(a.i), j = Math.floor(a.j), clamp = (v: number, most: number) => Math.max(-margin, Math.min(most + margin - 1, v));
    // Come up to the building first, if they are in it.
    if (clamp(i, columns) !== i || clamp(j, rows) !== j)
      return this.contains(to.x, to.z, goal) ? this.place(clamp(i, columns) + .5, clamp(j, rows) + .5) : to;
    // Someone on the stairs is reached from the foot of them.
    let [gi, gj] = [clamp(Math.floor(b.i), columns), clamp(Math.floor(b.j), rows)];
    const climbing = this.flights.find(f => goal >= f.low && goal < f.high && stairCells(f).some(([x, z]) => x === gi && z === gj));
    if (climbing) {
      const lane = (gj - climbing.j) * climbing.di - (gi - climbing.i) * climbing.dj;
      [gi, gj] = [climbing.i - climbing.di - climbing.dj * lane, climbing.j - climbing.dj + climbing.di * lane];
    }
    const chase = this.#chase(goal, gi, gj), ends = this.#ends, width = this.#width;
    // How far it is from a cell of a storey, straight there or by any stairs, and the landing to make for.
    const reckon = (storey: number, cell: number) => {
      let best = storey === goal && chase.steps[cell] !== far ? chase.steps[cell] : Infinity, by: Uint16Array | undefined = best < Infinity ? chase.steps : undefined;
      ends.forEach((end, n) => {
        if (end.storey !== storey || end.steps![cell] === far || end.steps![cell] + chase.costs[n] >= best) return;
        best = end.steps![cell] + chase.costs[n];
        by = end.steps;
      });
      return { best, by };
    };
    // On a flight, go to whichever end is nearer to them.
    const flight = this.flights.find(f => storey >= f.low && storey < f.high && stairCells(f).some(([x, z]) => x === i && z === j));
    if (flight && flight === climbing && storey === goal) return to;
    if (flight) {
      const along = (i - flight.i) * flight.di + (j - flight.j) * flight.dj, lane = (j - flight.j) * flight.di - (i - flight.i) * flight.dj;
      const end = (n: number): [number, number] => [flight.i + flight.di * n - flight.dj * lane, flight.j + flight.dj * n + flight.di * lane];
      const up = reckon(storey + 1, this.#at(...end(flight.length))).best + flight.length - along, down = reckon(storey, this.#at(...end(-1))).best + along + 1;
      const [x, z] = end(up <= down ? flight.length : -1);
      return this.place(x + .5, z + .5);
    }
    const here = this.#at(i, j), { best, by } = reckon(storey, here);
    if (!by) return to;
    // Step onto the stairs after someone from the foot of them, and nowhere else.
    if (by === chase.steps && climbing) {
      if (!best) return this.place(gi + climbing.di + .5, gj + climbing.dj + .5);
    } else if (by === chase.steps && best <= 1) return to;
    if (!by[here]) {
      // At the stairs. Step onto the flight, keeping to this side of it.
      const end = ends.find(e => e.steps === by)!, [[x, z]] = end.to, [ci, cj] = end.cells.reduce((p, q) => Math.hypot(q[0] - i, q[1] - j) < Math.hypot(p[0] - i, p[1] - j) ? q : p);
      const length = Math.hypot(x - end.cells[0][0], z - end.cells[0][1]);
      return this.place(ci + (x - end.cells[0][0]) / length + .5, cj + (z - end.cells[0][1]) / length + .5);
    }
    const ways = this.#open(storey), move = [-width, 1, width, -1];
    let next = here;
    for (let side = 0; side < 4; side++) if (ways[here] & 1 << side && by[here + move[side]] < by[next]) next = here + move[side];
    return this.place(next % width - margin + .5, Math.floor(next / width) - margin + .5);
  }
  // Every door on the ground floor that leads outside.
  get doors() {
    return this.#doors ??= runs(this.blueprint.levels[0].edges).flatMap(({ i, j, length, top, kind }) => {
      if (kind !== door) return [];
      // The cell on the low side of the run, and the one on the high side.
      const mid = length / 2, [a, b] = top ? [i + mid, j] : [i, j + mid], [x, z] = top ? [0, 1] : [1, 0];
      const low = this.has(Math.floor(a - x * .5), Math.floor(b - z * .5), 0), high = this.has(Math.floor(a + x * .5), Math.floor(b + z * .5), 0);
      if (low === high) return [];
      const at = (depth: number) => this.place(a + x * depth * (high ? -1 : 1), b + z * depth * (high ? -1 : 1));
      return [{ sill: at(-.5), out: at(1) }];
    });
  }
  override door(from: Point) { return nearest(this.doors, from); }
  // Whether an upper floor stands over a point on the map.
  over(x: number, z: number) {
    const { i, j } = this.local(x, z);
    return this.#cells.some((_, storey) => storey > 0 && [floor, well, solid].includes(this.kind(Math.floor(i), Math.floor(j), storey)));
  }
  // Where each mounted gun stands on the map, how far up the building, and which way
  // it faces as a step on the map. Whoever fires it stands behind it on that storey.
  // What its generator can carry and what each breaker takes, if it has any.
  #power?: PowerPlan;
  override get power(): PowerPlan | undefined {
    const { power } = this.blueprint;
    return this.#power ??= power && { capacity: power.capacity, standby: power.standby, hours: power.hours, breakers: power.breakers.map(([name, load]) => ({ name, load })) };
  }
  // Which breaker feeds each cell of a storey, and 255 where only the emergency lights reach.
  #fed: Uint8Array[] = [];
  #feeds(storey: number) {
    let fed = this.#fed[storey];
    if (fed) return fed;
    const { columns, rows } = this.outline;
    fed = this.#fed[storey] = new Uint8Array(this.#width * (rows + 2 * margin)).fill(255);
    for (const [n, s, i0, j0, i1, j1] of this.blueprint.power?.feeds ?? []) if (s === storey)
      for (let j = Math.max(0, j0); j < Math.min(rows, j1); j++) for (let i = Math.max(0, i0); i < Math.min(columns, i1); i++) if (fed[this.#at(i, j)] === 255) fed[this.#at(i, j)] = n;
    return fed;
  }
  feed(i: number, j: number, storey: number): number | undefined {
    const { columns, rows } = this.outline;
    if (i < 0 || j < 0 || i >= columns || j >= rows || storey < 0 || storey >= this.blueprint.levels.length) return;
    const n = this.#feeds(storey)[this.#at(i, j)];
    return n === 255 ? undefined : n;
  }
  // The supply that works the doors, once someone has come to its controls.
  #supply?: Supply;
  override energise(supply: Supply) {
    this.#supply = supply;
    supply.fit(this.locks.length);
  }
  // How far open a door is, from 0 to 1.
  ajar(door: number) { return this.#supply?.doors[door]?.open ?? 0; }
  powered(door: number) { return !!this.#supply?.lit(this.locks[door].breaker ?? -1); }
  // Whether a door opens by itself for whatever comes up to it.
  opens(door: number) { return this.powered(door) && this.#supply!.auto; }
  unlocked(i: number, j: number, top: boolean, storey: number) {
    const door = this.#lockAt[storey]?.get(2 * this.key(i, j) + Number(top));
    return door !== undefined && this.opens(door);
  }
  #opensSide(i: number, j: number, side: number, storey: number) {
    return side === 0 ? this.unlocked(i, j, true, storey) : side === 1 ? this.unlocked(i + 1, j, false, storey) : side === 2 ? this.unlocked(i, j + 1, true, storey) : this.unlocked(i, j, false, storey);
  }
  // The dead go by way of doors that open for them and no others, even one that someone
  // has just pressed. Forget the ways worked out before that last changed.
  #heeded = "";
  #heed() {
    const now = this.locks.map((_, door) => Number(this.opens(door))).join("");
    if (now === this.#heeded) return;
    this.#heeded = now;
    this.#ways = [];
    this.#chases = [];
    this.#landings = undefined;
  }
  // Where a point is from the middle of a door: how far in front of it or behind, and how far along it.
  #off({ i, j, length, top }: Run, at: { i: number; j: number }) {
    return top ? { gap: at.j - j, along: at.i - i - length / 2 } : { gap: at.i - i, along: at.j - j - length / 2 };
  }
  // The two leaves of a door part in the middle and slide into the wall at either end.
  // Whether what is left of them comes within `reach` of a point.
  #shuts(a: number, b: number, top: boolean, storey: number, i: number, j: number, reach: number) {
    const door = this.#lockAt[storey].get(2 * this.key(a, b) + Number(top))!, half = this.locks[door].length / 2, open = this.ajar(door) * half;
    const { gap, along } = this.#off(this.locks[door], { i, j }), across = Math.abs(along);
    return open < half && Math.hypot(gap, Math.max(0, open - across, across - half)) < reach;
  }
  // Whether a line that crosses a door at this point along it goes between the leaves.
  #parted(a: number, b: number, top: boolean, storey: number, at: number) {
    const door = this.#lockAt[storey].get(2 * this.key(a, b) + Number(top))!, { i, j, length } = this.locks[door];
    return Math.abs(at - (top ? i : j) - length / 2) < this.ajar(door) * length / 2;
  }
  override sense(from: Point, to: Point, storey: number) {
    if (!this.#supply || !this.near(to.x, to.z, 0)) return;
    const a = this.local(from.x, from.z), b = this.local(to.x, to.z);
    this.locks.forEach((lock, door) => {
      if (lock.storey !== storey) return;
      const { gap, along } = this.#off(lock, b), near = Math.abs(gap);
      if (near > ahead || Math.abs(along) > lock.length / 2 + .25) return;
      const coming = near < Math.abs(this.#off(lock, a).gap);
      if (this.opens(door) ? coming || near < beside : near < amid && this.ajar(door) > 0) this.#supply!.doors[door].wanted = true;
    });
  }
  override slide(dt: number) {
    this.#supply?.doors.forEach((leaf, door) => {
      if (!this.powered(door)) {
        // Nothing drives it. It falls shut, but rests against anyone in the way.
        leaf.hold = 0;
        if (leaf.wanted) return void (leaf.wanted = false);
      }
      leaf.advance(dt);
    });
  }
  override doorway(at: Point, storey: number) {
    const p = this.local(at.x, at.z);
    let best = doorReach, found: number | undefined;
    this.locks.forEach((lock, door) => {
      if (lock.storey !== storey || !this.powered(door)) return;
      const { gap, along } = this.#off(lock, p), far = Math.hypot(gap, Math.max(0, Math.abs(along) - lock.length / 2));
      if (far < best) [best, found] = [far, door];
    });
    return found === undefined ? undefined : { door: found, waits: !this.opens(found) && this.ajar(found) < 1 };
  }
  override press(door: number) { if (this.powered(door)) this.#supply!.doors[door].press(); }
  #controls?: Site["controls"];
  override get controls() {
    return this.#controls ??= (this.blueprint.power?.controls ?? []).map(([i, j, top, storey, side, kind]) => ({
      ...this.place(top ? i + .5 : i, top ? j : j + .5), storey, facing: top ? { x: 0, z: side } : { x: side, z: 0 }, panel: !!kind,
    }));
  }
  // Set down in a drawn building, a gun goes to the first railing, window, doorway or
  // port within two metres of the way its bearer faces, squarely. With none, it stands
  // on the floor a cell ahead of them.
  override mount(at: Point, storey: number, facing: Point) {
    const { i, j } = this.local(at.x, at.z), top = Math.abs(facing.z) > Math.abs(facing.x), side = Math.sign(top ? facing.z : facing.x) || 1;
    const stands = (a: number, b: number) => [floor, deck].includes(this.kind(a, b, storey)) && !this.stepped(a, b, storey);
    const edgeOf = (a: number, b: number): [number, number] => top ? [a, side > 0 ? b + 1 : b] : [side > 0 ? a + 1 : a, b];
    const at0 = (a: number, b: number) => {
      const [ei, ej] = edgeOf(a, b);
      return { ...this.place(top ? a + .5 : ei, top ? ej : b + .5), facing: top ? { x: 0, z: side } : { x: side, z: 0 } };
    };
    const i0 = Math.floor(i), j0 = Math.floor(j), [di, dj] = top ? [0, side] : [side, 0];
    for (let a = i0, b = j0, n = 0; n < cells(2) && stands(a, b); n++, a += di, b += dj) {
      const kind = this.edge(...edgeOf(a, b), top, storey);
      if ([rail, glass, door, port].includes(kind)) return at0(a, b);
      if (kind) break;
    }
    // Clear of their feet if there is room.
    return !this.edge(...edgeOf(i0, j0), top, storey) && stands(i0 + di, j0 + dj) ? at0(i0 + di, j0 + dj) : at0(i0, j0);
  }
  #posts?: Site["posts"];
  override get posts() {
    return this.#posts ??= (this.blueprint.guns ?? []).map(([i, j, top, storey, side]) => ({
      ...this.place(top ? i + .5 : i, top ? j : j + .5), storey, height: storey * this.rise, facing: top ? { x: 0, z: side } : { x: side, z: 0 },
    }));
  }
  // A point in cells, on the map.
  place(i: number, j: number): Point {
    const { origin, cell } = this.outline;
    return { x: origin.x + i * cell, z: origin.z + j * cell };
  }
  // The floor of a storey, or the roof over the one below, is in the way here.
  #slab(i: number, j: number, storey: number) {
    if (storey <= 0) return false;
    const kind = this.kind(i, j, storey), below = this.kind(i, j, storey - 1);
    if (kind === well) return false;
    if (kind === air) return below !== air && below !== deck;
    return kind === solid || !(this.stepped(i, j, storey) && this.stepped(i, j, storey - 1));
  }
  override sight(from: Point & { y: number }, to: Point & { y: number }) {
    const a = this.local(from.x, from.z), b = this.local(to.x, to.z), { rise } = this;
    const di = b.i - a.i, dj = b.j - a.j, dy = to.y - from.y, [si, sj, sy] = [di, dj, dy].map(Math.sign);
    let i = Math.floor(a.i), j = Math.floor(a.j), storey = Math.floor(from.y / rise);
    // How far along the line the next crossing is, each way.
    let ti = di ? ((si > 0 ? i + 1 : i) - a.i) / di : Infinity, tj = dj ? ((sj > 0 ? j + 1 : j) - a.j) / dj : Infinity;
    const blocks = (kind: number, t: number) => {
      const h = (from.y + dy * t) / rise - storey;
      return kind === wall || (kind === glass || kind === port) && (h < sill || h > head) || kind === door && h > lintel || kind === rail && h < railing;
    };
    if (this.kind(i, j, storey) === solid) return 0;
    for (;;) {
      const ty = dy ? ((sy > 0 ? storey + 1 : storey) * rise - from.y) / dy : Infinity, t = Math.min(ti, tj, ty);
      if (t >= 1) return 1;
      if (t === ty) {
        if (this.#slab(i, j, sy > 0 ? storey + 1 : storey)) return t;
        storey += sy;
        continue;
      }
      const along = ti <= tj;
      const [ei, ej] = along ? [Math.max(i, i + si), j] : [i, Math.max(j, j + sj)], kind = this.edge(ei, ej, !along, storey);
      // Between the leaves of a door that slides there is only a doorway.
      const clear = kind === lock && this.#parted(ei, ej, !along, storey, along ? a.j + dj * t : a.i + di * t);
      if (blocks(kind === lock ? clear ? door : wall : kind, t)) return t;
      if (along) {
        i += si;
        ti += 1 / Math.abs(di);
      } else {
        j += sj;
        tj += 1 / Math.abs(dj);
      }
      if (this.kind(i, j, storey) === solid) return t;
    }
  }
}

function unpack(packed: readonly number[], size: number) {
  const cells = new Uint8Array(size);
  for (let n = 0, at = 0; n < packed.length; at += packed[n + 1], n += 2) cells.fill(packed[n], at, at + packed[n + 1]);
  return cells;
}
