import type { Seat } from "./seats.ts";
import { tile, type Layout, type Position } from "./ship.ts";

// Which way from its middle a bed has its pillow: toward the bow, or against the aft wall.
export const headOf = ({ z }: { z: number }) => z === 7 ? 1 : -1;
// Beds a player can sleep in.
export function bedSeat({ deck, x, z }: Position): Seat { return `bed:${deck},${x},${z}`; }
export const isBed = (seat: unknown): seat is Seat => typeof seat === "string" && /^bed:[0-2],(0|-?[1-4]),(0|-?[1-7])$/.test(seat);

// The bed beside someone standing here, the nearest if there are two.
export function nearbyBed(p: Position, plan: Layout): Position | undefined {
  if (!Number.isInteger(p.deck) || p.deck < 0 || p.deck > 2) return;
  const x = Math.round(p.x), z = Math.round(p.z), { deck } = p;
  const [bed] = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dz]) => ({ deck, x: x + dx, z: z + dz }))
    .filter((b) => tile(deck, b.x, b.z, plan) === "bed")
    .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  return bed;
}
// The bed this seat is, if it is one, and which way someone propped up in it looks.
export function bedOf(seat?: Seat) {
  if (!isBed(seat)) return;
  const [deck, x, z] = seat.slice(4).split(",").map(Number);
  return { deck, x, z, yaw: headOf({ z }) < 0 ? Math.PI : 0, pitch: 0.06 };
}
