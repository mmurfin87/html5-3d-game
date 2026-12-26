import type { Seat } from "./seats.ts";
import { tile, type Layout, type Position } from "./ship.ts";
import { directions, type Heading } from "./staircase.ts";

// A bed covers two cells. The one under the pillow holds a kind that says which way the
// pillow lies from the foot, and draws the whole bed. The other is only a "foot". A bed
// goes by the cell under its pillow.
export const bedCells = 2;
const headings: Record<string, Heading> = { bedN: "N", bedE: "E", bedS: "S", bedW: "W" };
export type Bed = Position & { heading: Heading };
export const bedKind = (heading: Heading) => "bed" + heading;
export const bedKinds = [...Object.keys(headings), "foot"];
export const isBedKind = (kind: string) => bedKinds.includes(kind);
export function headingOf(kind: string): Heading | undefined {
  return Object.hasOwn(headings, kind) ? headings[kind] : undefined;
}
// A point on a bed, this many cells toward the pillow from the middle of that cell.
export function alongBed({ x, z, heading }: Omit<Bed, "deck">, cells: number) {
  const dir = directions[heading];
  return { x: x + dir.x * cells, z: z + dir.z * cells };
}
export function footOf(bed: Bed): Position { return { deck: bed.deck, ...alongBed(bed, -1) }; }
// The bed with either end in this cell.
export function bedAt({ deck, x, z }: Position, plan: Layout): Bed | undefined {
  const kind = tile(deck, x, z, plan), heading = headingOf(kind);
  if (heading) return { deck, x, z, heading };
  if (kind !== "foot") return;
  for (const [kind, heading] of Object.entries(headings)) {
    const head = { deck, x: x + directions[heading].x, z: z + directions[heading].z };
    if (tile(deck, head.x, head.z, plan) === kind) return { ...head, heading };
  }
}

// Beds a player can sleep in.
export function bedSeat({ deck, x, z }: Position): Seat { return `bed:${deck},${x},${z}`; }
export const isBed = (seat: unknown): seat is Seat => typeof seat === "string" && /^bed:[0-2],(0|-?[1-4]),(0|-?[1-7])$/.test(seat);

// The beds beside someone standing here, nearest first.
export function bedsBeside(p: Position, plan: Layout): Bed[] {
  if (!Number.isInteger(p.deck) || p.deck < 0 || p.deck > 2) return [];
  const x = Math.round(p.x), z = Math.round(p.z), { deck } = p, beds: Bed[] = [];
  const cells = Object.values(directions).map((d) => ({ deck, x: x + d.x, z: z + d.z }))
    .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  for (const cell of cells) {
    const bed = bedAt(cell, plan);
    if (bed && !beds.some((b) => b.x === bed.x && b.z === bed.z)) beds.push(bed);
  }
  return beds;
}
export function nearbyBed(p: Position, plan: Layout): Bed | undefined { return bedsBeside(p, plan)[0]; }
// The bed this seat is, if it is one, and which way someone propped up in it looks.
export function bedOf(seat: Seat | undefined, plan: Layout) {
  if (!isBed(seat)) return;
  const [deck, x, z] = seat.slice(4).split(",").map(Number), heading = headingOf(tile(deck, x, z, plan));
  if (!heading) return;
  const dir = directions[heading];
  return { deck, x, z, heading, yaw: Math.atan2(dir.x, dir.z), pitch: 0.06 };
}
