import {pillowAt} from "./lounge.ts";
import {
  fitsFloor, isVan,
  frontStairs,
  rearStairs,
  interiorStairs,
  type Position,
} from "./ship.ts";
import { CabDoors } from "./doors.ts";

// Preserve the original deck-zero location keys in older save slots.
export const key = (p: Position) =>
  (p.deck ? p.deck + ":" : "") + p.x + "," + p.z;
export const flat = (a: Position, b: Position) =>
  Math.hypot(a.x - b.x, a.z - b.z);
export const distance = (a: Position, b: Position) =>
  Math.hypot(a.x - b.x, a.z - b.z, 4 * (a.deck - b.deck));
export function nearest(points: Position[], p: Position) {
  return points.reduce((a, b) => (distance(p, a) <= distance(p, b) ? a : b));
}
type Edge = { to: Position; door?: CabDoors["leaves"][number] };
// The plan is fixed for the life of the graph. A layout change builds another.
export function floor(doors: CabDoors) {
  const { plan } = doors.structure;
  const cells = new Map<string, Position>(),
    edges = new Map<Position, Edge[]>();
  function add(p: Position) {
    const id = key(p);
    if (!cells.has(id)) {
      cells.set(id, p);
      edges.set(p, []);
    }
    return cells.get(id)!;
  }
  function link(a: Position, b: Position) {
    const door =
      a.deck === b.deck
        ? doors.leaves.find((d) => {
            const cross = d.axis === "x" ? "z" : "x";
            return (
              d.deck === a.deck &&
              a[cross] === d[cross] &&
              b[cross] === d[cross] &&
              (a[d.axis] - d[d.axis]) * (b[d.axis] - d[d.axis]) < 0
            );
          })
        : undefined;
    edges.get(a)!.push({ to: b, door });
    edges.get(b)!.push({ to: a, door });
  }
  for (let deck = -1; deck <= 3; deck++)
    for (let z = -11; z <= 10; z++)
      for (let x = -5; x <= 5; x++) {
        const p = { x, z, deck };
        if (!fitsFloor(p, plan)) continue;
        add(p);
        for (const [dx, dz] of [
          [-1, 0],
          [0, -1],
        ]) {
          const n = cells.get(key({ x: x + dx, z: z + dz, deck }));
          if (n && fitsFloor({ x: x + dx / 2, z: z + dz / 2, deck }, plan))
            link(p, n);
        }
      }
  for (const stairs of [...interiorStairs(plan), frontStairs, rearStairs]) {
    for (const { start, end } of stairs.flights) {
      if (start.deck >= -1) link(add(start), add(end));
    }
  }
  // Plan through automatic doors. Crew have hands and keys for the rest. Movement waits for the leaf to slide clear.
  function routes(from: Position, ignoreLocks = false,
    travel?: { speed: number; seconds: Map<Position, number> }, keys = false) {
    travel?.seconds.set(from, 0);
    const hops = new Map([[from, from]]);
    for (const p of hops.keys())
      for (const { to, door } of edges.get(p)!) {
        if (
          hops.has(to) ||
          (!ignoreLocks && door && door.mode !== "Auto" && !door.manualOpen && !keys)
        )
          continue;
        hops.set(to, p === from ? to : hops.get(p)!);
        if (travel) {
          // Movement follows the same edges, including stair flights. The
          // next waypoint can only be picked on a quarter-second update.
          const duration = Math.ceil(flat(p, to) / travel.speed * 4) / 4;
          travel.seconds.set(to, travel.seconds.get(p)! + duration);
        }
      }
    return hops;
  }
  const origin = cells.get(isVan(plan) ? "0,-7" : "-5,-8")!;
  const nodes = [...routes(origin, true).keys()];
  const spots: Position[] = [];
  function destinations(deck: number, coords: number[][]) {
    const floor = nodes.filter((p) => p.deck === deck);
    if (!floor.length) return;
    for (const [x, z] of coords) {
      const spot = nearest(floor, { x, z, deck });
      if (!spots.includes(spot)) spots.push(spot);
    }
  }
  destinations(0, [
    [-2, -6],
    [2, -6],
    [0, -3],
    [-2, 0],
    [2, 0],
    [0, 3],
    [-2, 6],
    [2, 6],
    [3, -9],
    [-5, 3],
    [5, 3],
    [0, -8],
  ]);
  destinations(1, [
    [-3, -6],
    [3, -6],
    [0, 0],
    [-3, 5],
    [3, 5],
  ]);
  destinations(2, [
    [-4, -5],
    [4, -5],
    [0, 0],
    [-3, 5],
    [3, 5],
    [2, 8],
  ]);
  destinations(3, [
    [0, -6],
    [0, 0],
    [0, 6],
  ]);
  destinations(-1, [
    [-1, -8],
    [0, 1],
    [1, 7],
  ]);
  const beds=new Set<Position>()
  for(const node of nodes){
    if(pillowAt(node, plan)){
      beds.add(node)
      if(!spots.includes(node))spots.push(node)
    }
  }
  return { plan, nodes, spots, routes, edges, cells,beds };
}
