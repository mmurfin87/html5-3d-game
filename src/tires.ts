// The homeship's tires, shared by its chassis mesh, snow contact patches and
// collision checks. A vehicle's definition says which tires it has.
export const axles = [-5.36, 5.1];
export const axleHeight = -2.36;
export const tireOffset = 4;
export const tireRadius = 2.09;
export type Tire = {
  readonly x: number; readonly z: number;
  readonly minX: number; readonly maxX: number;
  readonly minY: number; readonly maxY: number;
  readonly minZ: number; readonly maxZ: number;
};
export const truckTires: readonly Tire[] = axles.flatMap((z) =>
  [-tireOffset, tireOffset].map((x) => ({
    x,
    z,
    minX: x - 1,
    maxX: x + 1,
    minY: axleHeight - tireRadius,
    maxY: axleHeight + tireRadius,
    minZ: z - tireRadius,
    maxZ: z + tireRadius,
  })),
);

// The pose transforms a unit box. Sum projected half axes to bound the
// animated part, then sweep the tire through this tick's road displacement.
export function underTire(tires: readonly Tire[], m: ArrayLike<number>, scroll: number) {
  const half = (i: number) =>
    (Math.abs(m[i]) + Math.abs(m[i + 4]) + Math.abs(m[i + 8])) / 2;
  const x = m[12],
    y = m[13],
    z = m[14];
  const w = half(0),
    h = half(1),
    d = half(2);
  return tires.some(
    (t) =>
      x + w >= t.minX &&
      x - w <= t.maxX &&
      y + h >= t.minY &&
      y - h <= t.maxY &&
      z + d >= t.minZ + Math.min(0, scroll) &&
      z - d <= t.maxZ + Math.max(0, scroll),
  );
}
