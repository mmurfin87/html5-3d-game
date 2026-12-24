import { chance } from "./chance.ts";

export type Point = { x: number; z: number };
export type Encounter = Point & { count: number; heading: number; skitter?: boolean };

export function encounter(count: number, near = false, driving = false, skitter = false): Encounter {
  const angle = chance() * Math.PI * 2;
  const radius = near ? 26 : 50 + chance() * 30;
  return {
    x: driving ? (chance() - 0.5) * 60 : Math.sin(angle) * radius,
    z: driving ? -radius : Math.cos(angle) * radius,
    skitter,
    count,
    heading: chance() * Math.PI * 2,
  };
}

const truck = { x: 0, z: 0 };
export const quietRange = 14;
export const footRange = 36;
export function hearingRange(speed: number, shotAge: number) {
  const engine = speed ? 40 + 6 * Math.min(5, Math.abs(speed)) : quietRange;
  const report = 115 * Math.min(1, Math.max(0, (20 - shotAge) / 8));
  return Math.max(engine, report);
}

export function nearbyTarget(
  x: number,
  z: number,
  player?: Point,
  range = quietRange,
) {
  const vehicleDistance = Math.hypot(x, z);
  const onFoot = player ? Math.hypot(x - player.x, z - player.z) : Infinity;
  // Anyone on foot is a better meal than the truck, however close it is.
  if (onFoot <= footRange) return player;
  if (vehicleDistance <= range) return truck;
}
