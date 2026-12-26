import type { Outline } from "./outline.ts";
import { cells, horizontalScale } from "./worldScale.ts";

// What a building is for decides how its rooms are divided and furnished.
export type Style = "house" | "shop" | "diner" | "motel" | "office" | "workshop" | "church";
export type Piece = "bed" | "wardrobe" | "sofa" | "table" | "counter" | "stove" | "fridge" | "tub" | "sink" | "shelf" | "crate" | "bench" | "desk" | "cabinet" | "pew" | "altar" | "plant"
  // What a hospital has, and some of it knocked over.
  | "cot" | "gurney" | "wheelchair" | "drip" | "cart" | "monitor" | "chair" | "screen" | "locker" | "hamper" | "tank" | "scanner" | "couch" | "lamp" | "machine" | "vending"
  | "gurneyDown" | "chairDown" | "cartDown" | "wheelchairDown" | "dripDown"
  | "terminal" | "labBench" | "bin" | "cotLeft" | "cotDown" | "screenDown" | "shelfDown" | "cabinetDown" | "tableDown" | "benchDown" | "lockerOpen" | "plantDown" | "binDown" | "heap" | "body" | "pile" | "engine" | "toilet"
  // The other half of whatever is two cells long, in the cell in front of it.
  | "foot";
// What someone lies on or under is two metres long. Its head is in one cell and its foot in the next.
export const long: ReadonlySet<string> = new Set<Piece>(["bed", "cot", "cotLeft", "cotDown", "gurney", "gurneyDown", "couch", "body"]);
export type Furniture = { piece: Piece; i: number; j: number; turn: number }; // Quarter turns. Turned 0, its back is toward -j.
export type Opening = {
  edge: number; at: number; width: number; // In cells along that wall.
  y: number; height: number; // In the exterior model's units.
  storey: number;
  door?: boolean;
  strip?: boolean; // A band of glass between floors. Rooms may divide it.
};
// Stairs climb from their near end, at i,j, toward di,dj. Every storey has them in the same place.
export type Stairwell = { i: number; j: number; di: number; dj: number; length: number; width: number };
type Room = { left: number; top: number; right: number; bottom: number };
type Kit = { wall: Piece[]; rows?: Piece };

const kits = {
  living: { wall: ["sofa", "shelf", "plant", "table", "cabinet"] },
  bedroom: { wall: ["bed", "wardrobe", "bed", "cabinet"] },
  kitchen: { wall: ["counter", "stove", "sink", "fridge", "counter", "table"] },
  bathroom: { wall: ["tub", "sink", "cabinet"] },
  store: { wall: ["counter", "shelf", "fridge", "shelf"], rows: "shelf" },
  stock: { wall: ["crate", "shelf", "crate"], rows: "crate" },
  dining: { wall: ["bench", "bench", "counter", "plant"], rows: "table" },
  desks: { wall: ["cabinet", "shelf", "plant"], rows: "desk" },
  shed: { wall: ["bench", "crate", "shelf", "cabinet"], rows: "crate" },
  nave: { wall: ["altar", "plant"], rows: "pew" },
} satisfies Record<string, Kit>;
type RoomKind = keyof typeof kits;
// The longest side a room may have in half metres, the room by the front door, then the others in turn.
const styles: Record<Style, { size: number; entry: RoomKind; rooms: RoomKind[] }> = {
  house: { size: 9, entry: "living", rooms: ["kitchen", "bedroom", "bathroom", "bedroom"] },
  shop: { size: 26, entry: "store", rooms: ["stock", "desks", "bathroom"] },
  diner: { size: 18, entry: "dining", rooms: ["kitchen", "stock", "bathroom"] },
  motel: { size: 10, entry: "living", rooms: ["bedroom", "bedroom", "bathroom"] },
  office: { size: 18, entry: "desks", rooms: ["desks", "desks", "stock", "bathroom"] },
  workshop: { size: 34, entry: "shed", rooms: ["stock", "desks"] },
  church: { size: 80, entry: "nave", rooms: ["nave"] },
};

// The same seed always gives the same building.
export function random(seed: string) {
  let n = 2166136261;
  for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return () => {
    n = Math.imul(n ^ n >>> 15, n | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}
const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const around = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]] as const;

// The cells just inside an opening.
export function inside(outline: Outline, o: Opening, depth = 1) {
  const e = outline.edges[o.edge], cells: [number, number][] = [];
  for (let k = 0; k < o.width; k++) for (let d = 0; d < depth; d++) {
    const along = o.at + k + .5;
    cells.push([Math.floor(e.i + e.di * along - e.ni * (d + .5)), Math.floor(e.j + e.dj * along - e.nj * (d + .5))]);
  }
  return cells;
}
// Every cell of a stairwell, and of the landings at both ends of it.
export function stairCells({ i, j, di, dj, length, width }: Stairwell, landing = 0) {
  const cells: [number, number][] = [];
  for (let n = -landing; n < length + landing; n++) for (let w = 0; w < width; w++)
    cells.push([i + di * n - dj * w, j + dj * n + di * w]);
  return cells;
}

// Find somewhere for the stairs that leaves a way past them on every floor.
export function placeStairs(outline: Outline, door: Opening, rise: number, fine: boolean): Stairwell | undefined {
  const width = fine ? 2 : 1, length = Math.max(4, Math.ceil(rise)), landing = width;
  const { columns } = outline, [[ei, ej]] = inside(outline, door);
  // Only cells of the building count, so each has a number of its own.
  const entry = new Set(inside(outline, door, 2 * width).filter(([a, b]) => outline.has(a, b)).map(([a, b]) => b * columns + a));
  // Whether the stairs and both landings are indoors and clear of the door. This is
  // tried for every cell of every building with an upper floor, so it makes no lists.
  const fits = (i: number, j: number, di: number, dj: number) => {
    for (let n = -landing; n < length + landing; n++) for (let w = 0; w < width; w++) {
      const a = i + di * n - dj * w, b = j + dj * n + di * w;
      if (!outline.has(a, b) || entry.has(b * columns + a)) return false;
    }
    return true;
  };
  // The best few places found, best first, and the first found ahead among equals.
  const most = 24, found: { well: Stairwell; rank: number }[] = [];
  // Large buildings do not need every position tried.
  const stride = Math.max(1, Math.floor(Math.sqrt(outline.area / 900)));
  for (let j = 0; j < outline.rows; j += stride) for (let i = 0; i < outline.columns; i += stride) for (const [di, dj] of sides) {
    if (!outline.has(i, j) || !fits(i, j, di, dj)) continue;
    // How many of its cells are against an outside wall.
    let walls = 0;
    for (let n = 0; n < length; n++) for (let w = 0; w < width; w++) {
      const a = i + di * n - dj * w, b = j + dj * n + di * w;
      if (!outline.has(a, b - 1) || !outline.has(a + 1, b) || !outline.has(a, b + 1) || !outline.has(a - 1, b)) walls++;
    }
    const rank = Math.min(walls, length) - .15 * Math.min(12, Math.hypot(i - ei, j - ej));
    if (found.length === most && rank <= found[most - 1].rank) continue;
    let k = found.length;
    while (k > 0 && found[k - 1].rank < rank) k--;
    found.splice(k, 0, { well: { i, j, di, dj, length, width }, rank });
    if (found.length > most) found.pop();
  }
  return found.find(({ well }) => {
    const solid = new Set(stairCells(well).map(([a, b]) => b * columns + a));
    const reached = flood(outline, [ei, ej], (i, j) => !solid.has(j * columns + i));
    return reached.size === outline.area - solid.size;
  })?.well;
}
function flood(outline: Outline, from: [number, number], free: (i: number, j: number) => boolean, wall?: (i: number, j: number, side: number) => boolean) {
  const key = (i: number, j: number) => j * outline.columns + i;
  const steps = new Map([[key(...from), 0]]), queue = [from];
  for (let n = 0; n < queue.length; n++) {
    const [i, j] = queue[n];
    sides.forEach(([x, z], side) => {
      const a = i + x, b = j + z;
      if (!outline.has(a, b) || steps.has(key(a, b)) || !free(a, b) || wall?.(i, j, side)) return;
      steps.set(key(a, b), steps.get(key(i, j))! + 1);
      queue.push([a, b]);
    });
  }
  return steps;
}

// The rooms on one storey. Partitions run along cell edges and always meet the
// outside walls between openings, never across one.
export class FloorPlan {
  readonly outline: Outline;
  readonly furniture = new Map<number, Furniture>();
  readonly stairs?: Stairwell;
  readonly start: [number, number]; // Where people arrive on this storey.
  #walls = new Set<number>();
  #stairs = new Set<number>();
  #well = new Set<number>(); // The stairs and their landings.
  #clear = new Set<number>(); // Nothing may stand here.
  #gap: number;
  constructor(outline: Outline, style: Style, seed: string, storey: number, openings: readonly Opening[], stairs: Stairwell | undefined, fine: boolean) {
    this.outline = outline;
    this.stairs = stairs;
    this.#gap = fine ? 2 : 1;
    const rand = random(seed + "/" + storey), { size, entry, rooms } = styles[style];
    const door = openings.find(o => o.door);
    // Arriving from below, people step off at the far end.
    this.start = storey && stairs ? [stairs.i + stairs.di * stairs.length, stairs.j + stairs.dj * stairs.length] : inside(outline, door!)[0];
    if (stairs) {
      for (const [i, j] of stairCells(stairs)) this.#stairs.add(this.key(i, j));
      for (const [i, j] of stairCells(stairs, this.#gap)) {
        this.#well.add(this.key(i, j));
        this.#clear.add(this.key(i, j));
      }
    }
    if (door && !storey) for (const [i, j] of inside(outline, door, 2)) this.#clear.add(this.key(i, j));
    // Corners of the grid that an opening spans, where no partition may end.
    const glazed = new Set<number>();
    for (const o of openings) if (o.storey === storey && !o.strip) {
      const e = outline.edges[o.edge];
      for (let k = 1; k < o.width; k++) glazed.add(this.key(e.i + e.di * (o.at + k), e.j + e.dj * (o.at + k)));
    }
    // Rooms on the map keep their size in metres whatever a cell is.
    const mapped = outline.cell === 1 / horizontalScale;
    const limit = mapped ? cells(size / 2) : fine ? size : Math.ceil(size * .62), least = mapped ? cells(2.5) : fine ? 5 : 3;
    const found = this.#divide({ left: 0, top: 0, right: outline.columns, bottom: outline.rows }, limit, least, glazed, rand);
    this.#connect();
    const first = found.find(r => this.start[0] >= r.left && this.start[0] < r.right && this.start[1] >= r.top && this.start[1] < r.bottom);
    let next = Math.floor(rand() * rooms.length);
    for (const room of found) this.#furnish(room, kits[room === first && !storey ? entry : rooms[next++ % rooms.length]], rand, mapped);
  }
  key(i: number, j: number) { return j * (this.outline.columns + 1) + i; }
  // Whether a partition runs along the low side of a cell: its left, or its top.
  wall(i: number, j: number, top: boolean) { return this.#walls.has(2 * this.key(i, j) + Number(top)); }
  isStairs(i: number, j: number) { return this.#stairs.has(this.key(i, j)); }
  // Whether a partition divides a cell from its neighbor above, right, below or left.
  divided(i: number, j: number, side: number) {
    return side === 0 ? this.wall(i, j, true) : side === 1 ? this.wall(i + 1, j, false) : side === 2 ? this.wall(i, j + 1, true) : this.wall(i, j, false);
  }
  free(i: number, j: number) { return this.outline.has(i, j) && !this.#stairs.has(this.key(i, j)) && !this.furniture.has(this.key(i, j)); }
  // Steps on foot from one cell to every other that can be reached.
  steps(from: [number, number]) {
    const steps = flood(this.outline, from, (i, j) => this.free(i, j), (i, j, side) => this.divided(i, j, side));
    return (i: number, j: number) => this.outline.has(i, j) ? steps.get(j * this.outline.columns + i) ?? Infinity : Infinity;
  }
  // Each straight partition, as cell corners.
  partitions() {
    const runs: { i: number; j: number; length: number; top: boolean }[] = [];
    const { columns, rows } = this.outline;
    for (const top of [false, true]) for (let a = 0; a <= (top ? rows : columns); a++) {
      let length = 0;
      for (let b = 0; b <= (top ? columns : rows); b++) {
        if (b < (top ? columns : rows) && (top ? this.wall(b, a, true) : this.wall(a, b, false))) length++;
        else if (length) {
          runs.push(top ? { i: b - length, j: a, length, top } : { i: a, j: b - length, length, top });
          length = 0;
        }
      }
    }
    return runs;
  }
  #divide(room: Room, limit: number, least: number, glazed: Set<number>, rand: () => number): Room[] {
    const w = room.right - room.left, h = room.bottom - room.top;
    for (const across of w >= h ? [true, false] : [false, true]) {
      const span = across ? w : h;
      if (span <= limit || span < 2 * least) continue;
      const low = across ? room.left : room.top;
      const cuts = Array.from({ length: span - 2 * least + 1 }, (_, k) => low + least + k)
        .map(at => ({ at, rank: Math.abs(at - low - span / 2) + rand() * span * .3 })).sort((a, b) => a.rank - b.rank);
      for (const { at } of cuts) {
        const runs = this.#runs(room, at, across, glazed);
        if (!runs) continue;
        for (const run of runs) {
          const opening = run.from + Math.floor(rand() * (run.to - run.from - this.#gap + 1));
          for (let b = run.from; b < run.to; b++) {
            const [i, j] = across ? [at, b] : [b, at];
            if (b >= opening && b < opening + this.#gap) {
              this.#clear.add(this.key(i, j));
              this.#clear.add(across ? this.key(i - 1, j) : this.key(i, j - 1));
            } else this.#walls.add(2 * this.key(i, j) + Number(!across));
          }
        }
        const [a, b] = across ? [{ ...room, right: at }, { ...room, left: at }] : [{ ...room, bottom: at }, { ...room, top: at }];
        return [...this.#divide(a, limit, least, glazed, rand), ...this.#divide(b, limit, least, glazed, rand)];
      }
    }
    return [room];
  }
  // The stretches of one cut that are indoors, or nothing if it would cross a window or the stairs.
  #runs(room: Room, at: number, across: boolean, glazed: Set<number>) {
    const runs: { from: number; to: number }[] = [], { outline } = this;
    const [low, high] = across ? [room.top, room.bottom] : [room.left, room.right];
    const pair = (b: number) => across ? [[at - 1, b], [at, b]] : [[b, at - 1], [b, at]];
    let from = -1;
    for (let b = low; b <= high; b++) {
      const cells = pair(b), indoors = b < high && cells.every(([i, j]) => outline.has(i, j));
      if (indoors) {
        if (cells.every(([i, j]) => this.#well.has(this.key(i, j)))) return;
        if (from < 0) from = b;
      } else if (from >= 0) {
        if (b - from < this.#gap + 1) return;
        for (const end of [from, b]) if (glazed.has(across ? this.key(at, end) : this.key(end, at))) return;
        runs.push({ from, to: b });
        from = -1;
      }
    }
    return runs.length ? runs : undefined;
  }
  // Knock through wherever an awkward outline has cut part of a floor off.
  #connect() {
    const { outline } = this, seen = new Set<number>(), queue: [number, number][] = [this.start];
    const visit = (i: number, j: number) => {
      const k = this.key(i, j);
      if (seen.has(k) || !outline.has(i, j) || this.#stairs.has(k)) return;
      seen.add(k);
      queue.push([i, j]);
    };
    seen.add(this.key(...this.start));
    const blocked: [number, number, number][] = [];
    while (queue.length || blocked.length) {
      if (queue.length) {
        const [i, j] = queue.pop()!;
        sides.forEach(([x, z], side) => {
          if (this.divided(i, j, side)) blocked.push([i, j, side]);
          else visit(i + x, j + z);
        });
        continue;
      }
      const [i, j, side] = blocked.pop()!, [x, z] = sides[side], a = i + x, b = j + z;
      if (seen.has(this.key(a, b)) || !outline.has(a, b)) continue;
      const [ci, cj] = side === 1 || side === 2 ? [a, b] : [i, j];
      this.#walls.delete(2 * this.key(ci, cj) + Number(side === 0 || side === 2));
      this.#clear.add(this.key(i, j));
      this.#clear.add(this.key(a, b));
      visit(a, b);
    }
  }
  // Whether everyone could still get around with something standing here.
  #spare(i: number, j: number) {
    if (!this.free(i, j) || this.#clear.has(this.key(i, j))) return false;
    const open = around.map(([x, z]) => this.free(i + x, j + z));
    const link = around.map(([x, z], k) => {
      const [nx, nz] = around[(k + 1) % 8], dx = nx - x, dz = nz - z;
      const side = dz < 0 ? 0 : dx > 0 ? 1 : dz > 0 ? 2 : 3;
      return open[k] && open[(k + 1) % 8] && !this.divided(i + x, j + z, side);
    });
    // Only neighbors that share a side with this cell, not just a corner, lead through it.
    const doors = sides.map((_, side) => 2 * side + 1).filter(k => open[k] && !this.divided(i, j, (k - 1) / 2));
    if (!doors.length) return false;
    const reached = new Set([doors[0]]);
    for (const by of [1, 7]) for (let k = doors[0], n = 0; n < 8; n++) {
      if (!link[by === 1 ? k : (k + 7) % 8]) break;
      k = (k + by) % 8;
      reached.add(k);
    }
    return doors.every(k => reached.has(k));
  }
  #furnish(room: Room, kit: Kit, rand: () => number, mapped: boolean) {
    const spots: [number, number][] = [];
    for (let j = room.top; j < room.bottom; j++) for (let i = room.left; i < room.right; i++) if (this.free(i, j)) spots.push([i, j]);
    for (let k = spots.length; k > 1;) {
      const n = Math.floor(rand() * k--);
      [spots[k], spots[n]] = [spots[n], spots[k]];
    }
    const stand = (i: number, j: number, piece: Piece, turn: number) => {
      if (!this.#spare(i, j)) return false;
      this.furniture.set(this.key(i, j), { piece, i, j, turn });
      return true;
    };
    const put = (i: number, j: number, piece: Piece, turn: number) => {
      if (!long.has(piece)) return stand(i, j, piece, turn);
      // Both halves or neither, and on the same side of any partition.
      const [x, z] = sides[(turn + 2) % 4], a = i + x, b = j + z;
      if (this.divided(i, j, (turn + 2) % 4)) return false;
      if (stand(i, j, piece, turn)) {
        if (stand(a, b, "foot", turn)) return true;
        this.furniture.delete(this.key(i, j));
      }
      // In a corner, the way may only be spared if the far half goes first.
      if (!stand(a, b, "foot", turn)) return false;
      if (stand(i, j, piece, turn)) return true;
      this.furniture.delete(this.key(a, b));
      return false;
    };
    // Backs go against walls. Leave plenty of floor.
    let left = Math.min(40, Math.ceil(spots.length / (mapped ? 5 : 9))), next = 0;
    const behind = ([i, j]: [number, number]) => sides.findIndex(([x, z], n) => !this.outline.has(i + x, j + z) || this.divided(i, j, n));
    const edge = spots.map((at) => ({ at, side: behind(at) })).filter(({ side }) => side >= 0);
    // What fits nowhere is passed over for the next.
    for (let missed = 0; left && missed < kit.wall.length; next++) {
      const piece = kit.wall[next % kit.wall.length];
      // Something long may lie along the wall where it cannot stand out from it.
      const ways = long.has(piece) ? [0, 1, 3] : [0];
      if (ways.some((way) => edge.some(({ at: [i, j], side }) => put(i, j, piece, (side + way) % 4)))) {
        missed = 0;
        left--;
      } else missed++;
    }
    if (!kit.rows || room.right - room.left < 6 || room.bottom - room.top < 6) return;
    const along = room.right - room.left >= room.bottom - room.top;
    for (const [i, j] of spots.sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
      const [a, b] = along ? [i - room.left, j - room.top] : [j - room.top, i - room.left];
      if (b % 3 !== 2 || a < 2 || a % 7 > 4 || (along ? room.right - i : room.bottom - j) <= 2 || (along ? room.bottom - j : room.right - i) <= 1) continue;
      put(i, j, kit.rows, along ? 0 : 3);
    }
  }
}
