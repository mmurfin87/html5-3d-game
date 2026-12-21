import { exposed } from "./exposure.ts";
import { conditionsAt, type Sky } from "./animalWeather.ts";
import type { Deposit } from "./snow.ts";
import type { Position } from "./ship.ts";

export const shakeSeconds = 3;
export function dryCoat() {
  return { water: 0, snow: 0, paws: 0, returning: false };
}
export type Coat = ReturnType<typeof dryCoat>;

// Sample on the pack clock. Track wet feet separately from the coat so
// shaking off at a threshold doesn't erase the trail into the room.
export function soak(
  c: Coat,
  p: Position,
  moving: boolean,
  dt: number,
  snow?: Deposit[],
  sky?: Sky,
) {
  const outside = exposed(p);
  const melt = Math.min(c.snow, dt * (outside ? 0.008 : 0.07));
  c.snow -= melt;
  c.water = Math.max(0, c.water - dt * 0.024) + melt * 0.5;
  c.paws = Math.max(0, c.paws - dt * 0.046);
  for (const { kind, intensity } of conditionsAt(p, snow, sky)) {
    const amount = dt * (0.16 + 0.32 * intensity);
    if (kind === "snow underfoot") {
      if (!moving) continue;
      c.snow += amount * 0.65;
    } else if (kind === "falling snow") c.snow += amount;
    else c.water += amount;
    if (outside && c.snow + c.water >= 0.08) c.returning = true;
    c.paws += amount * 2;
  }
  c.water = Math.min(1, c.water);
  c.snow = Math.min(1, c.snow);
  c.paws = Math.min(1, c.paws);
  if (c.snow + c.water < 0.02) c.returning = false;
  return c.returning && !outside;
}

export function shakeOff(c: Coat) {
  const flakes = c.snow > c.water;
  c.water = Math.min(1, c.water * 0.24 + c.snow * 0.14);
  c.snow = 0;
  c.returning = false;
  return flakes;
}

export function stride() {
  return { distance: 0, side: 1 };
}
export function pawStep(
  state: ReturnType<typeof stride>,
  dx: number,
  dz: number,
  scale: number,
) {
  const length = Math.hypot(dx, dz);
  state.distance += length;
  if (!length || state.distance < 0.34 * scale) return;
  state.distance -= 0.34 * scale;
  state.side *= -1;
  const offset = (state.side * 0.098 * scale) / length;
  return { x: dz * offset, z: -dx * offset, yaw: Math.atan2(dx, dz) };
}
