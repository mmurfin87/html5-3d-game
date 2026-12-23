import { ridgeRise, rise, roofDeck, switchback } from "./exterior.ts";
import type { Position } from "./ship.ts";
import { turretEntries } from "./walls.ts";

// Where a gun stands, and which way it faces at rest.
export type GunSite = {
  readonly deck: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
};
const aft = switchback[1];
const roofHeight = 2 * rise + ridgeRise;
export const truckGuns: readonly GunSite[] = [
  { deck: 0, x: 4, y: 0, z: -10.46, yaw: 0 },
  ...[-1, 1].flatMap((side) => [
    ...[-5, 5].map((z) => ({
      deck: 0,
      x: side * 5.46,
      y: 0,
      z,
      yaw: (-side * Math.PI) / 2,
    })),
  ]),
  ...turretEntries.map(({ x, z }) => ({
    deck: 1,
    x: x + Math.sign(x),
    y: rise,
    z,
    yaw: (-Math.sign(x) * Math.PI) / 2,
  })),
  {
    deck: aft.deck,
    x: aft.x,
    y: 2 * rise + ridgeRise / 3,
    z: aft.z + 0.46,
    yaw: Math.PI,
  },
  { deck: roofDeck, x: 0.46, y: roofHeight, z: 2, yaw: -Math.PI / 2 },
  { deck: roofDeck, x: 0, y: roofHeight, z: -7.46, yaw: 0 },
];

export function withinReach(p: Position, site: GunSite) {
  if (p.deck !== site.deck) return false;
  if (site.deck === 1)
    return Math.abs(p.x - site.x) <= 1.35 && Math.abs(p.z - site.z) <= 0.45;
  return Math.hypot(p.x - site.x, p.z - site.z) <= 1.05;
}

export function stationName(site: GunSite) {
  if (site.deck === roofDeck) return site.z > 0 ? "quad AA" : "twin flak";
  const side = site.x < 0 ? "port" : "starboard";
  if (site.deck === 1) return side + " twin turret";
  if (site.deck) return "rear stair MG";
  return site.z < -8 ? "patio MG" : side + (site.z < 0 ? " fore MG" : " aft MG");
}
