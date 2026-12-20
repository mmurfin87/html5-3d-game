import type { Layout, Position } from "./ship.ts";

export const fittings = { solid: 0, window: 0, desk: 0.29, shelf: 0.2, bookcase: 0.26 };
export type Fitting = keyof typeof fittings;
export type Face = { x: number; z: number; axis: "x" | "z" };
export const turretEntries: Face[] = [-4, 4].map(x => ({ x, z: 0, axis: "x" }));
export function turretEntry(d: number, x: number, z: number) {
  return d === 1 && turretEntries.some(f => f.x === x && f.z === z);
}
export const faces: Face[] = [];
for (const side of [-1, 1]) {
  for (let z = -7; z <= 7; z++) if (!turretEntry(1, side * 4, z)) faces.push({ x: side * 4, z, axis: "x" });
  for (let x = -4; x <= 4; x++) faces.push({ x, z: side * 7, axis: "z" });
}
export function wallKey(f: Face) {
  return ["wall", 1, f.x, f.z, f.axis].join();
}
export function slots(f: Face, plan: Layout): Fitting[] {
  const standard = f.axis === "x" && f.z === -4 ? "desk,window,shelf"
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
export function wallBlocked(p: Position, radius: number, plan: Layout) {
  if (p.deck !== 1) return false;
  if (Math.min(4.5 - Math.abs(p.x), 7.5 - Math.abs(p.z)) >= radius + deepest) return false;
  return faces.some(f => {
    const inward = 0.5 - Math.sign(f[f.axis]) * (p[f.axis] - f[f.axis]);
    if (inward >= radius + deepest) return false;
    const { along, width } = mount(f);
    if (Math.abs(p[f.axis === "x" ? "z" : "x"] - along) >= radius + width / 2) return false;
    const [low, middle] = slots(f, plan);
    const depth = Math.max(fittings[low], fittings[middle]);
    return depth > 0 && inward < radius + depth;
  });
}
