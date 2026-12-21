import type { CabDoors } from "./doors.ts";
import { flat, key, type floor } from "./dogRoutes.ts";
import { fitsFloor, type Position } from "./ship.ts";
import { footing, snowPace, leaveTracks, type Deposit } from "./snow.ts";

export type FloorMap = ReturnType<typeof floor>;
// Pets and crew occupy an anchor cell or one edge of the shared floor graph.
export type Traveler = Position & { anchor: string; transit: string };
type Trip = { waypoint: Position | null; moving: boolean };

export function depart(d: Traveler, t: Trip, to: Position) {
  t.waypoint = to;
  d.transit = key(to);
}
// Move toward the waypoint, waiting for doors and wading through snow.
// Returns the displacement, or nothing if the traveler could not move.
export function travel(
  map: FloorMap,
  doors: CabDoors,
  d: Traveler,
  t: Trip,
  speed: number,
  dt: number,
  snow?: Deposit[],
) {
  const to = t.waypoint;
  if (!to) return;
  const from = map.cells.get(d.anchor)!;
  const n = flat(to, d);
  let step = Math.min(n, dt * speed);
  t.moving = false;
  if (!n) {
    t.waypoint = null;
    d.transit = "";
    return;
  }
  const flight = from.deck !== to.deck;
  if (snow) {
    const ahead = flight ? {
      x: d.x + (to.x - d.x) * step / n,
      z: d.z + (to.z - d.z) * step / n,
      deck: n - step < flat(from, to) / 2 ? to.deck : from.deck,
    } : d;
    const pace = snowPace(footing(snow, ahead));
    if (!pace || (flight && !snowPace(footing(snow, to)))) return;
    step = Math.min(n, dt * speed * pace);
  }
  const dx = ((to.x - d.x) * step) / n,
    dz = ((to.z - d.z) * step) / n;
  if (!flight) {
    doors.sense(d, dx, dz);
    if (doors.blocksSkitter(d, { x: d.x + dx, z: d.z + dz }, 0.2, d.deck)) {
      // Back out to the last cell if a closing leaf cuts this edge.
      if (
        map.edges
          .get(from)
          ?.some(
            (e) =>
              e.to === to &&
              e.door &&
              e.door.mode !== "Auto" &&
              !e.door.manualOpen,
          )
      )
        depart(d, t, from);
      return;
    }
  }
  t.moving = true;
  d.x += dx;
  d.z += dz;
  if (snow && step > 0) {
    // As for the player, use the destination deck past mid-flight.
    const p = flight && flat(d, to) < flat(d, from)
      ? { x: d.x, z: d.z, deck: to.deck }
      : d;
    leaveTracks(snow, p, dx, dz);
  }
  if (step === n) {
    Object.assign(d, to, { anchor: key(to), transit: "" });
    t.waypoint = null;
    t.moving = false;
  }
  return { dx, dz, flight };
}
// The fractional deck part way up a flight.
export function flightHeight(map: FloorMap, d: Traveler, to: Position | null) {
  const from = map.cells.get(d.anchor)!;
  if (!to || from.deck === to.deck) return d.deck;
  const progress = Math.max(0, Math.min(1, (flat(from, d) - 0.5) / (flat(from, to) - 1)));
  return from.deck + (to.deck - from.deck) * progress;
}
// Put a saved traveler back on the map, resuming a crossing only if the
// edited vehicle still has that edge.
export function settleTraveler(map: FloorMap, d: Traveler, nearest: Position) {
  const from = map.cells.get(d.anchor),
    to = map.cells.get(d.transit);
  if (
    from &&
    map.nodes.includes(from) &&
    from.deck === d.deck &&
    to &&
    map.edges.get(from)?.some((e) => e.to === to) &&
    Math.abs(flat(d, from) + flat(d, to) - flat(from, to)) < 1e-6
  )
    return to;
  Object.assign(d, nearest, { anchor: key(nearest), transit: "" });
  return null;
}
// Stand next to a moving companion instead of on top of them.
export function beside(
  map: FloorMap,
  hops: Map<Position, Position>,
  target: Position,
  end: Position,
  distance: (a: Position, b: Position) => number,
) {
  return [
    end,
    ...map.edges
      .get(end)!
      .filter((e) => !e.door || e.door.mode === "Auto" || e.door.manualOpen)
      .map((e) => e.to),
  ].filter(
    (n) =>
      n.deck === target.deck &&
      hops.has(n) &&
      distance(n, target) <= 1.45 &&
      distance(n, target) > 0.48,
  );
}
