import { Vector3 } from "three";
import type { CabDoors } from "./doors.ts";
import { exposed } from "./exposure.ts";
import { elevation } from "./model.ts";
import { fitsFloor, tile, type Layout } from "./ship.ts";
import { crawlPose, footholds, inCab, tireEdge, underside, type Crawler, type DeckTarget } from "./skitter.ts";
import { wallBlocked } from "./walls.ts";

// Skitters follow shared routes, cell by cell. Each also keeps an offset from
// its place on the route, so that a crowd fans out over the surface it is on.
export type Spaced = Crawler & { skitter: boolean; delay: number; grabbed: boolean; flight?: unknown; spread?: Vector3 };
export const elbowRoom = 0.95;
const farthest = 1.6, sidle = 2.4; // Units, and units per second.
const coiling = (a: Spaced) => !!a.pounce && a.y === a.pounce.from.y;

export function stepOff(a: Spaced) {
  if (!a.spread) return;
  a.x -= a.spread.x;
  a.y -= a.spread.y;
  a.z -= a.spread.z;
}
export function stepOn(a: Spaced) {
  if (!a.spread) return;
  a.x += a.spread.x;
  a.y += a.spread.y;
  a.z += a.spread.z;
  // A leap starts from where it really is.
  if (a.pounce) {
    a.pounce.from = { x: a.x, y: a.y, z: a.z };
    a.spread = undefined;
  }
}

// A leap needs somewhere to come down. Two at a time are enough for anyone.
export function queued(crowd: readonly Spaced[], a: Spaced, target: DeckTarget) {
  const deck = target.deck ?? 0;
  const close = (p: { x: number; z: number }) => Math.hypot(p.x - target.x, p.z - target.z) < 0.8;
  return crowd.filter((b) => b !== a && b.skitter && !b.delay && !b.grabbed &&
    (b.pounce ? b.pounce.to.deck === deck && close(b.pounce.to) : b.stun > 0 && b.deck === deck && close(b))).length >= 2;
}

// Is there something to hold on to over there, with nothing in the way?
function reaches(a: Spaced, by: Vector3, plan: Layout, doors?: CabDoors) {
  const x = a.x + by.x, z = a.z + by.z;
  if (a.search) return footholds(a.search, new Vector3(x, a.y + by.y, z));
  if (a.climbing) return Math.abs(by.z) < 0.5; // On a tire.
  if (!a.aboard) return Math.abs(x) >= tireEdge || Math.abs(z) > 10 || Math.abs(a.x) < tireEdge;
  const { deck } = a, out = exposed({ deck, x: a.x, z: a.z }), cab = deck === 0 && inCab(a);
  if (doors?.blocksSkitter(a, { x, z }, 0.12, deck)) return false;
  const steps = Math.ceil(Math.hypot(by.x, by.z) / 0.2);
  for (let i = 1; i <= steps; i++) {
    const p = { deck, x: a.x + by.x * i / steps, z: a.z + by.z * i / steps };
    if (exposed(p) !== out || (deck === 0 && inCab(p)) !== cab) return false;
    if (out) {
      if (!fitsFloor(p, plan)) return false;
      continue;
    }
    const type = tile(deck, Math.round(p.x), Math.round(p.z), plan);
    if (type === "wall" || type === "void" || wallBlocked(p, 0.055, plan)) return false;
  }
  return true;
}

// Shuffle apart, sideways along the surface, and drift back once there is room.
export function spread(crowd: readonly Spaced[], dt: number, plan: Layout, doors?: CabDoors) {
  const near = crowd.filter((a) => a.skitter && !a.delay && !a.grabbed && !a.flight && !a.leap && (!a.pounce || coiling(a)));
  const places = near.map((a) => new Vector3(a.x, a.y, a.z));
  for (const [i, a] of near.entries()) {
    if (a.pounce) continue;
    const old = a.spread ?? new Vector3(), want = old.clone();
    const fixed = a.transit.length || a.search?.entering || a.search?.leaving;
    const up = new Vector3(0, 1, 0).applyQuaternion(crawlPose(a));
    let crowded = false;
    if (!fixed) for (const [j, p] of places.entries()) {
      const away = places[i].clone().sub(p), gap = away.length();
      if (i === j || gap >= elbowRoom) continue;
      crowded = true;
      // Exactly on top of one another, each picks a side of its own.
      if (gap < 0.05) away.set(Math.cos(i * 2.4), Math.sin(i * 2.4), Math.sin(i * 2.4 + 1));
      away.addScaledVector(up, -away.dot(up));
      if (away.lengthSq() > 1e-8) want.addScaledVector(away.normalize(), (elbowRoom - gap) / 2);
    }
    // One that is staring at someone does not stir once it has room.
    if (!crowded) want.multiplyScalar(fixed ? 0 : a.staring ? 1 : Math.exp(-0.7 * dt));
    want.addScaledVector(up, -want.dot(up)).clampLength(0, farthest);
    if (a.climbing && !a.search) want.x = want.y = 0;
    const step = want.sub(old).clampLength(0, (fixed ? 5 : sidle) * dt);
    stepOff(a);
    const options = fixed ? [] : [step, new Vector3(step.x, 0, 0), new Vector3(0, 0, step.z), new Vector3(0, step.y, 0), new Vector3()];
    const move = options.find((by) => reaches(a, old.clone().add(by), plan, doors)) ?? old.clone().negate().clampLength(0, 5 * dt);
    const next = old.clone().add(move);
    // Follow the slope of the greenhouse roof.
    if (a.aboard && !a.climbing && !fixed) next.y = a.surface === Math.PI && Math.abs(a.y - underside(a.deck, a.x)) < 0.01
      ? underside(a.deck, a.x + next.x) - underside(a.deck, a.x) : 0;
    a.spread = next.lengthSq() > 1e-7 ? next : undefined;
    stepOn(a);
    places[i].set(a.x, a.y, a.z);
  }
}
