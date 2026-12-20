import {
  decks,
  open,
  original,
  passage,
  type Layout,
  type Position,
} from "./ship.ts";
import { blocked } from "./furniture.ts";

export const tools = {
  floor: "Clear",
  wall: "Partition",
  bed: "Bed",
  table: "Table",
  locker: "Locker",
  counter: "Counter",
  plant: "Plant",
  crop: "Crop",
  engine: "Machine",
};
export function editable(d: number, x: number, z: number) {
  return (
    Number.isInteger(d) &&
    d >= 0 &&
    d <= 2 &&
    Number.isInteger(x) &&
    Math.abs(x) <= 3 &&
    Number.isInteger(z) &&
    Math.abs(z) <= 7 &&
    !(d === 0 && z === -7) &&
    !(d === 2 && z === 7) &&
    !(d === 1 && x === 0 && z === 0) &&
    Object.hasOwn(tools, original(d, x, z))
  );
}
export function validPosition(p: Position, plan: Layout) {
  return (
    !blocked(p, 0.2) &&
    [-0.2, 0.2].every((a) =>
      [-0.2, 0.2].every((b) =>
        open(p.deck, Math.round(p.x + a), Math.round(p.z + b), plan),
      ),
    )
  );
}

// Check the three interior decks together. Engineering also connects through
// the side walkways, and stairs may be the only route between two rooms.
export function validateLayout(plan: Layout, p?: Position) {
  if (!plan || typeof plan !== "object" || Array.isArray(plan))
    throw Error("Invalid layout.");
  for (const [key, value] of Object.entries(plan)) {
    const [d, x, z] = key.split(",").map(Number);
    if (
      key !== [d, x, z].join() ||
      !editable(d, x, z) ||
      typeof value !== "string" ||
      !Object.hasOwn(tools, value)
    )
      throw Error("Invalid tile or protected cell at " + key);
  }
  if (p && !validPosition(p, plan)) throw Error("Leave room for the player.");
  const seen = new Set<string>();
  const todo: Position[] = [{ deck: 1, x: 0, z: 0 }];
  while (todo.length) {
    const point = todo.pop()!;
    const { deck: d, x, z } = point;
    const key = [d, x, z].join();
    if (
      d < 0 ||
      d > 2 ||
      Math.abs(x) > 5 ||
      Math.abs(z) > 7 ||
      seen.has(key) ||
      !open(d, x, z, plan)
    )
      continue;
    seen.add(key);
    for (const offset of [-1, 1])
      todo.push({ deck: d, x: x + offset, z }, { deck: d, x, z: z + offset });
    const link = passage(point);
    if (link) todo.push(link.end);
  }
  for (let d = 0; d <= 2; d++)
    for (let z = -7; z <= 7; z++)
      for (let x = -5; x <= 5; x++) {
        if (open(d, x, z, plan) && !seen.has([d, x, z].join()))
          throw Error(
            decks[d] +
              " has an unreachable area near column " +
              (x + 6) +
              ", row " +
              (z + 8) +
              ".",
          );
      }
}
