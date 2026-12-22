import { type Position, tile } from "./ship.ts";
import { type floor, flat } from "./dogRoutes.ts";

export const refugeSeconds = 12;
type MapData = ReturnType<typeof floor>;
export type Refuge = {
  entry: Position;
  furniture: Position;
  kind: "tree" | "table";
};
export function refuges(map: MapData) {
  const out = new Map<Position, Refuge>();
  for (const entry of map.nodes) {
    const { deck, x, z } = entry;
    if (
      ![0, 1, 2].includes(deck) ||
      !["floor", "room"].includes(tile(deck, x, z, map.plan))
    )
      continue;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const furniture = { deck, x: x + dx, z: z + dz };
      const kind = tile(deck, furniture.x, furniture.z, map.plan);
      if (kind === "tree" || kind === "table") {
        out.set(entry, { entry, furniture, kind });
        break;
      }
    }
  }
  return out;
}

// Pursuit stays in the room. Never send the cat through a closed door,
// along a stair flight, or back through the dog.
export function trail(
  map: MapData,
  start: Position,
  blocked?: Position,
  limit = 9,
) {
  const paths = new Map<Position, Position[]>([[start, []]]);
  for (const [p, path] of paths) {
    if (path.length >= limit) continue;
    for (const { to, door } of map.edges.get(p)!) {
      if (
        paths.has(to) ||
        to === blocked ||
        to.deck !== start.deck ||
        door ||
        flat(p, to) > 1.01
      )
        continue;
      paths.set(to, [...path, to]);
    }
  }
  return paths;
}

export function escapeRoute(
  map: MapData,
  sites: Map<Position, Refuge>,
  from: Position,
  dog: Position,
) {
  const routes = trail(map, from, dog);
  let best: { path: Position[]; site: Refuge; cost: number } | undefined;
  for (const [entry, site] of sites) {
    const path = routes.get(entry);
    if (!path || path.some((p) => flat(p, dog) < 0.9)) continue;
    const cost = path.length - 0.32 * Math.min(5, flat(entry, dog));
    if (!best || cost < best.cost) best = { path, site, cost };
  }
  return best;
}
