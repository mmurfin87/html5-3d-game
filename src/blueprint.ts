import { stairCells, type Furniture, type Piece } from "./floorPlan.ts";
import type { Point } from "./outline.ts";
import { nearest, sides, Site, thickness, type Flight } from "./site.ts";
import { mapMetres } from "./worldScale.ts";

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
};
// What a cell is. A well is indoors with no floor, open to the storey below. Nobody
// can stand in a well or in anything solid: a lift shaft, a column, plant on a roof.
export const air = 0, floor = 1, deck = 2, well = 3, solid = 4;
// What runs along the side of a cell. Only a door lets anyone through.
export const wall = 1, glass = 2, door = 3, rail = 4;
export const pieces: Piece[] = ["bed", "wardrobe", "sofa", "table", "counter", "stove", "fridge", "tub", "sink", "shelf", "crate", "bench", "desk", "cabinet", "pew", "altar", "plant"];
// Heights as a share of a storey: a window's sill and head, a door's head, a railing's top.
export const sill = .23, head = .62, lintel = .52, railing = .24;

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
  #steps: Set<number>[]; // The cells of the stairs on each storey.
  #doors?: { sill: Point; out: Point }[];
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
    this.#steps = levels.map((_, storey) => new Set(flights.filter(f => storey >= f.low && storey <= f.high)
      .flatMap(f => stairCells(f).map(([i, j]) => this.key(i, j)))));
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
  stepped(i: number, j: number, storey: number) { return !!this.#steps[storey]?.has(this.key(i, j)); }
  override barred(i: number, j: number, radius: number, storey: number) {
    const r = radius + thickness, ci = Math.floor(i), cj = Math.floor(j), furniture = this.furniture[storey];
    const touches = (a: number, b: number, di: number, dj: number) => {
      const t = Math.max(0, Math.min(1, (i - a) * di + (j - b) * dj));
      return Math.hypot(i - a - di * t, j - b - dj * t) < r;
    };
    const within = (a: number, b: number, half: number) => Math.abs(i - a - .5) < half + radius && Math.abs(j - b - .5) < half + radius;
    for (let b = cj - 1; b <= cj + 1; b++) for (let a = ci - 1; a <= ci + 1; a++) {
      const left = this.edge(a, b, false, storey), top = this.edge(a, b, true, storey);
      if (left && left !== door && touches(a, b, 0, 1)) return true;
      if (top && top !== door && touches(a, b, 1, 0)) return true;
      if (this.kind(a, b, storey) === solid && within(a, b, .5)) return true;
      if (furniture?.has(this.key(a, b)) && within(a, b, .42)) return true;
    }
    return false;
  }
  override way(i: number, j: number, side: number) {
    const between = this.between(i, j, side, 0), a = i + sides[side][0], b = j + sides[side][1];
    if (between && between !== door) return false;
    return this.kind(a, b, 0) !== solid && !this.stepped(a, b, 0) && !this.furniture[0].has(this.key(a, b));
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
      return kind === wall || kind === glass && (h < sill || h > head) || kind === door && h > lintel || kind === rail && h < railing;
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
      if (blocks(along ? this.edge(Math.max(i, i + si), j, false, storey) : this.edge(i, Math.max(j, j + sj), true, storey), t)) return t;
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
