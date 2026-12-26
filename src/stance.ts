import { bedOf, headOf } from "./beds.ts";
import { elevation } from "./model.ts";
import { sofaOf } from "./lounge.ts";
import { isSemi, isVan, type Walker } from "./ship.ts";
import { cargoHeight } from "./trailer.ts";
import { trial, verticalMetres } from "./worldScale.ts";
import { vanFloorHeight, vanLocal } from "./vanSpace.ts";

// Where a player's feet are.
export function feet(walker: Walker) {
  const { p, structure: { plan } } = walker;
  if (!isVan(plan)) return { x: p.x, y: elevation(walker.height) + walker.lift, z: p.z };
  const { x, z } = vanLocal(p);
  const trailer = isSemi(plan) && p.deck === -2 ? cargoHeight(p, walker.trailerAngle) : 0;
  return { x, y: vanFloorHeight(p) + trailer + walker.lift, z };
}

// Where a player sees and shoots from, on foot lying back on a sofa or propped up in bed.
export function eyes(walker: Walker, who: string) {
  const at = feet(walker), seat = walker.vehicle.seats.seat(who), sofa = sofaOf(seat), bed = bedOf(seat);
  // Against the wall, clear of the reading lamp over the pillow.
  if (bed) return { x: bed.x, y: at.y + 0.86, z: bed.z + (headOf(bed) < 0 ? -0.24 : 0) };
  if (sofa) return { x: sofa.x, y: at.y + 0.82, z: sofa.z - Math.cos(sofa.yaw) * 0.09 };
  return { ...at, y: at.y + (trial ? 1.68 / verticalMetres : 1.35) };
}
