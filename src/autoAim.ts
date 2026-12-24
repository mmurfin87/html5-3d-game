import { Vector3 } from "three";
import { partition, tile, type Walker } from "./ship.ts";
import { wallBlocked } from "./walls.ts";
import type { horde } from "./horde.ts";

type Threat = ReturnType<typeof horde>["voices"][number];

// Trace from the player's hands, independent of the cutaway camera.
export function clearRange(start: Vector3, end: Vector3, walker: Walker) {
  const deck = walker.p.deck;
  const distance = start.distanceTo(end), wall = deck === -2 && walker.ground ? walker.ground.sight(start,end) : distance;
  const steps = Math.ceil(distance / .08);
  const { plan } = walker.structure;
  const p = {deck,x:start.x,z:start.z};
  for (let i=1;i<=steps;i++) {
    p.x = start.x+(end.x-start.x)*i/steps;
    p.z = start.z+(end.z-start.z)*i/steps;
    if (deck === -2) {
      if (Math.abs(p.x)<5 && Math.abs(p.z)<7.5) return Math.min(wall,distance*(i-1)/steps);
      continue;
    }
    const x = Math.round(p.x), z = Math.round(p.z);
    const cell = tile(deck,x,z,plan);
    const panel = cell==="wall" && partition(deck,x,z,plan);
    const cabWall = deck===0 && (
      (Math.abs(p.z+7.5)<.055 && p.x<-.5 && p.x>-3.5) ||
      (Math.abs(p.z+9.5)<.055 && p.x> -3.5 && p.x<.5) ||
      (z===-9 && Math.abs(Math.abs(p.x+1.5)-2)<.055));
    if (cabWall || walker.doors.blocks(p.x,p.z,.055,deck) || wallBlocked(p,.055,plan) ||
        cell==="locker" || cell==="engine" ||
        (panel && ((panel.across && Math.abs(p.z-z)<.09) ||
          (panel.lengthwise && Math.abs(p.x-x)<.09))))
      return distance*(i-1)/steps;
  }
  return wall;
}

export function nearestTarget(origin: Vector3, walker: Walker, crowd: Threat[]) {
  let best = 32;
  let target: Vector3 | undefined;
  for (const a of crowd) {
    if (a.delay || a.flight || (a.aboard ? (a.deck ?? 0) !== walker.p.deck : walker.p.deck!==-2)) continue;
    const point = a.centers[1];
    if (Math.abs(point.y-origin.y)>(a.skitter && a.deck===2 ? 2.4 : 1.25)) continue;
    const distance = origin.distanceTo(point);
    if (distance < best && clearRange(origin,point,walker) >= distance) {
      target = point;
      best = distance;
    }
  }
  return target;
}
