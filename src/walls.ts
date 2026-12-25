import type { Layout, Position } from "./ship.ts";

export const fittings = { solid: 0, window: 0, desk: 0.29, shelf: 0.2, bookcase: 0.26 };
export type Fitting = keyof typeof fittings;
export type Face = { deck: number; x: number; z: number; axis: "x" | "z" };
export const turretEntries: Face[] = [-4, 4].map(x => ({ deck: 1, x, z: -7, axis: "x" }));
export function turretEntry(d: number, x: number, z: number) {
  return d === 1 && turretEntries.some(f => f.x === x && f.z === z);
}
export const faces: Face[] = [];
for (const x of [-2, 2])
  for (const z of [-9, -8]) faces.push({ deck: -1, x, z, axis: "x" });
for (const deck of [0, 1, 2]) {
  for (const side of [-1, 1]) {
    for (let z = -7; z <= 7; z++) {
      if (turretEntry(deck, side * 4, z)) continue;
      if (deck === 0 && (z === 0 || z === 5 || (side < 0 && z === -5))) continue;
      faces.push({ deck, x: side * 4, z, axis: "x" });
    }
    for (let x = -4; x <= 4; x++) {
      // Keep the cab bulkhead, port walkway, patio and rear gangway clear.
      if (deck === 0 && side < 0 && x <= 0) continue;
      if (deck === 0 && side < 0 && x === 3) continue;
      if (deck === 2 && side > 0 && x === 0) continue;
      faces.push({ deck, x, z: side * 7, axis: "z" });
    }
  }
}
export function crossesWall(p: Position, x: number, z: number) {
  if (Math.abs(x) <= 4 && Math.abs(z) <= 7) return false;
  return faces.some(f => f.deck === p.deck && f.x === p.x && f.z === p.z &&
    (f.axis === "x" ? Math.abs(x) > Math.abs(p.x) : Math.abs(z) > Math.abs(p.z)));
}
export function wallKey(f: Face) {
  return ["wall", f.deck, f.x, f.z, f.axis].join();
}
export function slots(f: Face, plan: Layout): Fitting[] {
  const standard = plan.levels !== undefined && f.deck >= 0 ? "solid,solid,solid"
    : f.deck === 2 ? "window,window,window"
    : f.deck === 0 ? "solid,solid,solid"
    : f.axis === "x" && f.z === (f.deck === 1 && f.x === 4 ? -6 : -4) ? "desk,window,shelf"
    : f.axis === "x" && f.z === 4 ? "bookcase,window,window"
    : "solid,solid,solid";
  return (plan[wallKey(f)] ?? standard).split(",") as Fitting[];
}

// Local coordinates run along the wall and inward from the outer floor edge.
// Offset corner fixtures away from the perpendicular wall.
export function mount(f: Face) {
  const side = Math.sign(f[f.axis]);
  const along = f.axis === "x" ? f.z : f.x;
  const corner = Math.abs(f.x) === 4 && Math.abs(f.z) === 7;
  return { side, along: along - (corner ? Math.sign(along) * 0.2 : 0),
    width: corner ? 0.56 : 0.92 };
}

const deepest = Math.max(...Object.values(fittings));
// The faces within two cells of each cell, which are all that anyone narrow can touch.
// A crowd aboard asks this many thousands of times a tick.
const widest = 0.8, close = new Map<number, Face[]>();
function facesNear({ deck, x, z }: Position) {
  x = Math.round(x);
  z = Math.round(z);
  if (Math.abs(x) > 15 || Math.abs(z) > 31) return faces;
  const key = ((deck + 2) * 32 + x + 16) * 64 + z + 32;
  let near = close.get(key);
  if (!near) close.set(key, near = faces.filter(f => f.deck === deck && Math.abs(f.x - x) <= 2 && Math.abs(f.z - z) <= 2));
  return near;
}
export function wallBlocked(p: Position, radius: number, plan: Layout) {
  if (p.deck < -1 || p.deck > 2) return false;
  if (Math.min(4.5 - Math.abs(p.x), 7.5 - Math.abs(p.z)) >= radius + deepest) return false;
  return (radius <= widest && Number.isInteger(p.deck) ? facesNear(p) : faces).some(f => {
    if (f.deck !== p.deck) return false;
    const inward = 0.5 - Math.sign(f[f.axis]) * (p[f.axis] - f[f.axis]);
    if (inward < -radius || inward >= radius + deepest) return false;
    const tangent = f.axis === "x" ? "z" : "x";
    if (inward < radius && Math.abs(p[tangent] - f[tangent]) < 0.5 + radius) return true;
    const { along, width } = mount(f);
    if (Math.abs(p[tangent] - along) >= radius + width / 2) return false;
    const [low, middle] = slots(f, plan);
    const depth = Math.max(fittings[low], fittings[middle]);
    return depth > 0 && inward < radius + depth;
  });
}
