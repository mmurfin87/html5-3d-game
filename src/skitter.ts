import type { Point } from "./roaming.ts";
import { nearbyTarget } from "./roaming.ts";
import type { approach } from "./zombieNavigation.ts";
import type { CabDoors } from "./doors.ts";
import type { Position } from "./ship.ts";
import { rise } from "./model.ts";
import { roadHeight } from "./exterior.ts";

const ceiling = rise - 0.22;
const edge = 5.55;
type Crawler = ReturnType<typeof approach> & { surface: number; tuck: number };
type Route = (cell: Position, target?: Point) => Position | undefined;

// Follow a cross section through the side opening, independent of the stairs.
// Surface angle runs from zero on asphalt through pi/2 on steel to pi overhead.
export function climb(a: Crawler, step: number, scroll: number, player: Point | undefined,
  range: number, target: Point | undefined, route: Route, doors?: CabDoors) {
  const side = Math.sign(a.x) || 1;
  const inward = -side * Math.PI / 2;
  function toward(x: number, y: number, z: number) {
    const dx = x-a.x, dy = y-a.y, dz = z-a.z;
    const distance = Math.hypot(dx,dy,dz);
    if (distance <= step) {
      Object.assign(a, {x,y,z});
      return true;
    }
    a.x += dx*step/distance;
    a.y += dy*step/distance;
    a.z += dz*step/distance;
    return false;
  }
  if (!a.aboard) {
    const prey = nearbyTarget(a.x, a.z+scroll, player, range);
    if (!prey || prey === player || Math.abs(scroll) > 0.3) return false;
    a.z += scroll;
    a.attacking = false;
    // Round the front or rear before turning alongside the hull.
    const outside = Math.abs(a.x) >= edge;
    const x = side*edge, z = outside ? -5 : a.z;
    a.yaw = Math.atan2(x-a.x,z-a.z);
    if (toward(x,roadHeight,z) && z === -5) {
      a.aboard = true;
      a.climbing = true;
      a.yaw = inward;
    }
    return true;
  }
  if (a.climbing) {
    if (a.y < 0.72) {
      toward(side*edge,0.72,-5);
      a.surface = Math.min(1,(a.y-roadHeight)/0.6)*Math.PI/2;
      a.tuck = Math.max(0,Math.min(1,a.y+0.28));
    } else {
      doors?.sense({deck:0,x:a.x,z:a.z},-side,0,true);
      if (doors?.blocksSkitter(a,{x:a.x-side*step,z:a.z},0.18)) return true;
      const arrived = toward(side*4,ceiling,-5);
      a.surface = Math.PI/2 * (1+(a.y-0.72)/(ceiling-0.72));
      if (arrived) {
        a.climbing = false;
        a.waypoint = {deck:0,x:a.x,z:a.z};
      }
    }
    return true;
  }

  a.attacking = false;
  if (a.x === a.waypoint.x && a.z === a.waypoint.z)
    a.waypoint = route(a.waypoint,target) ?? a.waypoint;
  const dx = a.waypoint.x-a.x, dz = a.waypoint.z-a.z;
  doors?.sense({deck:0,x:a.x,z:a.z},dx,dz,true);
  if (target && Math.hypot(target.x-a.x,target.z-a.z) < 0.53 &&
      !doors?.blocksSkitter(a,target,0.12)) {
    a.attacking = true;
    a.yaw = Math.atan2(target.x-a.x,target.z-a.z);
  } else if (dx || dz) {
    a.yaw = Math.atan2(dx,dz);
    if (!doors?.blocksSkitter(a,{x:a.x+Math.sign(dx)*step,z:a.z+Math.sign(dz)*step},0.16))
      toward(a.waypoint.x,ceiling,a.waypoint.z);
  }
  return true;
}
