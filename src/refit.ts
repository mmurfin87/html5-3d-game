import { validateLayout } from "./layout.ts";
import { fitsFloor, isVan, passage, type Layout, type Walker } from "./ship.ts";

// Everyone aboard a vehicle, and how to rebuild it around them.
export type Yard = { readonly aboard: readonly Walker[]; rebuild(plan: Layout): void };

// Switching to or from a bare chassis or van sets people down by the cab instead
// of asking them to make room.
const moves = (plan: Layout, walker: Walker) => isVan(walker.structure.plan) || plan.levels !== undefined;

// Throws the reason if this layout cannot replace the one everyone is standing in.
export function checkRefit(plan: Layout, aboard: readonly Walker[]) {
  validateLayout(plan);
  for (const walker of aboard) {
    const r = walker.route;
    if (!r) {
      if (!moves(plan, walker)) validateLayout(plan, walker.p);
      continue;
    }
    if (isVan(plan)) throw Error("Finish climbing before switching to the camper.");
    if (plan.levels !== undefined && (Math.max(r.start.deck, r.end.deck) > 2 ||
        (Math.min(r.start.deck, r.end.deck) === -1 && Math.abs(r.start.x) >= 5)))
      throw Error("Finish climbing before replacing the exterior.");
    if (Math.min(r.start.deck, r.end.deck) >= 0 && Math.max(r.start.deck, r.end.deck) <= 2) {
      const route = passage(r.start, plan, r.sign);
      if (!route || route.end.deck !== r.end.deck || route.end.x !== r.end.x || route.end.z !== r.end.z)
        throw Error("Finish climbing before replacing this staircase.");
    }
  }
}

// Rebuild a vehicle, or do nothing if the layout is no good.
export function refit({ aboard, rebuild }: Yard, plan: Layout) {
  try { checkRefit(plan, aboard); } catch { return; }
  for (const walker of aboard) {
    if (walker.route || !moves(plan, walker) || fitsFloor(walker.p, plan, walker.trailerAngle)) continue;
    Object.assign(walker.p, { deck: 0, x: 0, z: -7 });
    walker.resetInput();
    walker.doors.settle(aboard.map((w) => w.doorPosition));
  }
  // Their sofa or gun may be gone.
  aboard[0]?.vehicle.seats.clear();
  rebuild(plan);
}
