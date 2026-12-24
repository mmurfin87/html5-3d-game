import type { GroundTracks } from "./groundTracks.ts";
import type { Player } from "./player.ts";
import type { Journey } from "./power.ts";
import { isVan, type Position, type Walker } from "./ship.ts";
import { leaveTracks, shovel } from "./snow.ts";
import type { SnowStats } from "./snowpack.ts";
import { vanLocal } from "./vanSpace.ts";
import type { Vehicle } from "./vehicle.ts";
import { spillDoors } from "./walkSnow.ts";

// A player aboard a vehicle, and how they moved this tick.
export type Rider = { readonly player: Player; readonly walker: Walker; stride: { x: number; z: number; climbing: boolean } };
const still = { x: 0, z: 0, climbing: false };

// The buried cell this player is digging out, if they have their hands free.
export function dug({ player: { id, controls, struggle }, walker }: Rider): Position | undefined {
  if (controls.move.dig && controls.attention === "ship" && !struggle.helpless && !walker.vehicle.seats.seat(id)) return walker.snowTarget;
}
// Whether anyone can step off onto the road.
export function parked({ structure: { plan } }: Vehicle, journey: Journey) {
  return isVan(plan) ? journey.canToggleSteps : journey.stairLift === 0 && journey.speed === 0;
}
// Everyone heads for where they want to go, the doors move once, then everyone walks.
export function walk(riders: readonly Rider[], craft: Vehicle, journey: Journey, dt: number,
  wind: { east: number; forward: number }, tracks?: GroundTracks, timings?: SnowStats) {
  const { doors, snow: { deposits }, structure: { plan }, seats } = craft, van = isVan(plan);
  const time = (work: () => void) => {
    const start = performance.now();
    work();
    if (timings) timings.snowPhysicsMs += performance.now() - start;
  };
  const plans = riders.flatMap((rider) => {
    const { player: { id, controls, struggle }, walker } = rider, seat = seats.seat(id);
    rider.stride = still;
    if (struggle.helpless || seat?.startsWith("gun:")) {
      doors.approach(walker.p, 0, 0);
      return [];
    }
    const digging = dug(rider), { move } = controls;
    if (digging) {
      time(() => { if (!shovel(deposits, digging, dt * .6)) walker.snowTarget = undefined; });
      // Hold an automatic door open while working through it.
      const from = walker.doorPosition, to = van ? vanLocal(digging) : digging;
      doors.approach(from, to.x - from.x, to.z - from.z);
    }
    walker.held = move.held;
    walker.effort = move.effort;
    // Digging takes both hands, and nobody walks off in a seat.
    const [x, z] = digging || seat ? [0, 0] : [move.x, move.z];
    walker.approach(x, z);
    return [{ rider, x, z, sheltered: !!digging || seat === "driver" }];
  });
  doors.advance(dt);
  const stopped = parked(craft, journey);
  for (const { rider, x, z, sheltered } of plans)
    rider.stride = rider.walker.step(x, z, dt, stopped, rider.player.controls.move.run, sheltered ? undefined : wind, deposits);
  if (plans.length && doors.leaves.some((d) => d.open > 0)) time(() => spillDoors(deposits, doors));
  for (const { rider: { walker, stride: { x, z } } } of plans) {
    if (!x && !z) continue;
    time(() => {
      if (walker.p.deck === -2 && !walker.route && (van || walker.p.z < -11.5 || Math.round(walker.p.x) !== -2 || walker.p.z > -10.5)) {
        if (!walker.site) tracks?.step(walker.p, x, z);
      }
      else leaveTracks(deposits, walker.snowPosition, x, z);
    });
  }
}
