export const decks = ["Engineering", "Habitat", "Command"];
export const links = [
  { x: -2, z: 0, from: 0, to: 1 },
  { x: 2, z: 0, from: 1, to: 2 },
  { x: 0, z: -5, from: 0, to: 2 },
];
export type Position = { x: number; z: number; deck: number };
export function destination({ x, z, deck }: Position) {
  const link = links.find(
    (l) =>
      l.x === Math.round(x) &&
      l.z === Math.round(z) &&
      (l.from === deck || l.to === deck),
  );
  return link && (link.from === deck ? link.to : link.from);
}
export function tile(d: number, x: number, z: number) {
  const a = Math.abs(x),
    b = Math.abs(z);
  if (a > 5 || b > 7) return "void";
  if (a === 5) return "walk";
  if (a === 4) return b === 0 || b === 5 ? "door" : "wall";
  if (links.some((l) => l.x === x && l.z === z))
    return destination({ deck: d, x, z }) === undefined ? "shaft" : "ladder";
  if (b === 2 && a !== 0) return "wall";
  if (b === 7 && a <= 2)
    return d === 0 ? "engine" : d === 2 ? "console" : z < 0 ? "counter" : "bed";
  if (a === 3 && b === 3) return "locker";
  if (a === 2 && b === 4)
    return d === 0 ? "engine" : d === 2 ? "console" : z > 0 ? "bed" : "table";
  if (a === 3 && b === 1) return "plant";
  return "floor";
}
export function open(d: number, x: number, z: number) {
  return ["walk", "door", "ladder", "floor"].includes(tile(d, x, z));
}
export function move(p: Position, dx: number, dz: number) {
  // Test the four corners separately on each axis so the player slides along walls.
  function fits(x: number, z: number) {
    return [-0.2, 0.2].every((i) =>
      [-0.2, 0.2].every((j) =>
        open(p.deck, Math.round(x + i), Math.round(z + j)),
      ),
    );
  }
  if (fits(p.x + dx, p.z)) p.x += dx;
  if (fits(p.x, p.z + dz)) p.z += dz;
}
export function climb(p: Position) {
  const next = destination(p);
  if (next === undefined) return false;
  Object.assign(p, { deck: next, x: Math.round(p.x), z: Math.round(p.z) });
  return true;
}
