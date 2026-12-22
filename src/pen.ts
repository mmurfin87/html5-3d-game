import { tile, interiorStairs, type Layout, type Position } from "./ship.ts";
type Point = { x: number; z: number };
export const sides = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const key = (x: number, z: number) => Math.round(x) + "," + Math.round(z);
const home = (p: Point) => key(p.x, p.z);
export function pens(plan: Layout) {
  const result: Run[] = [];
  const stairs = interiorStairs(plan);
  for (const deck of [0, 1, 2]) {
    const left = new Map<string, Position>();
    for (let z = -7; z <= 7; z++)
      for (let x = -4; x <= 4; x++)
        if (tile(deck, x, z, plan, stairs) === "pen")
          left.set(key(x, z), { x, z, deck });
    for (const first of left.values()) {
      const cells = [first];
      left.delete(home(first));
      for (const p of cells)
        for (const [dx, dz] of sides) {
          const id = key(p.x + dx, p.z + dz),
            next = left.get(id);
          if (next) {
            cells.push(next);
            left.delete(id);
          }
        }
      result.push(new Run(cells));
    }
  }
  return result.sort((a, b) => b.cells.length - a.cells.length);
}
export class Run {
  cells: Point[];
  deck: number;
  nest: Point;
  private map = new Map<string, Point>();
  private routes = new Map<string, Map<string, Point>>();
  constructor(cells: Position[]) {
    this.deck = cells[0].deck;
    this.cells = cells.map(({ x, z }) => ({ x, z }));
    for (const p of this.cells) this.map.set(home(p), p);
    this.nest = { x: cells[0].x - 0.06, z: cells[0].z - 0.04 };
  }
  has(x: number, z: number) {
    return this.map.has(key(x, z));
  }
  inside(p: Point) {
    return [-0.19, 0.19].every((x) =>
      [-0.19, 0.19].every((z) => this.has(p.x + x, p.z + z)),
    );
  }
  // Flood backwards from a destination once. Stay on the centerline around corners.
  waypoint(p: Point, goal: Point) {
    const start = home(p),
      end = home(goal);
    if (start === end) {
      // Even within one tile, a diagonal can clip the fence at a concave turn.
      if (
        !this.inside({ x: p.x, z: goal.z }) ||
        !this.inside({ x: goal.x, z: p.z })
      )
        return this.map.get(start)!;
      return goal;
    }
    let route = this.routes.get(end);
    if (!route) {
      route = new Map();
      const queue = [this.map.get(end)!];
      route.set(end, queue[0]);
      for (const cell of queue)
        for (const [dx, dz] of sides) {
          const id = key(cell.x + dx, cell.z + dz),
            next = this.map.get(id);
          if (next && !route.has(id)) {
            queue.push(next);
            route.set(id, cell);
          }
        }
      this.routes.set(end, route);
    }
    const at = this.map.get(start)!,
      next = route.get(start)!;
    if (
      next.x === at.x
        ? Math.abs(p.x - at.x) > 0.27
        : Math.abs(p.z - at.z) > 0.27
    )
      return at;
    return next;
  }
}
