import { elevation } from "./model.ts";
import { sofaOf } from "./lounge.ts";
import { isSemi, isVan, type Walker } from "./ship.ts";
import { cargoHeight } from "./trailer.ts";
import { vanFloorHeight, vanLocal } from "./vanSpace.ts";

// Where a player's feet are.
export function feet(walker: Walker) {
  const { p, structure: { plan } } = walker;
  if (!isVan(plan)) return { x: p.x, y: elevation(walker.height) + walker.lift, z: p.z };
  const { x, z } = vanLocal(p);
  const trailer = isSemi(plan) && p.deck === -2 ? cargoHeight(p, walker.trailerAngle) : 0;
  return { x, y: vanFloorHeight(p) + trailer + walker.lift, z };
}

// Where a player sees and shoots from, on foot or lying back on a sofa.
export function eyes(walker: Walker, who: string) {
  const at = feet(walker), sofa = sofaOf(walker.vehicle.seats.seat(who));
  if (sofa) return { x: sofa.x, y: at.y + 0.82, z: sofa.z - Math.cos(sofa.yaw) * 0.09 };
  return { ...at, y: at.y + 1.35 };
}
