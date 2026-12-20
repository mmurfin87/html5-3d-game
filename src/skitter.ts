import type { Point } from "./roaming.ts";
import { nearbyTarget } from "./roaming.ts";
import type { approach } from "./zombieNavigation.ts";
import type { CabDoors } from "./doors.ts";
import type { Position } from "./ship.ts";
import { rise } from "./model.ts";
import { roadHeight } from "./exterior.ts";

const ceiling = rise - 0.22;
const edge = 5.55;
type Stop = Point & { door?: string };
// Follow the wall clockwise or counterclockwise, including the projecting cab.
const perimeter: Stop[] = [
  {x:4.72,z:-5,door:"Starboard fore"},
  {x:4.72,z:0,door:"Starboard mid"},
  {x:4.72,z:5,door:"Starboard aft"},
  {x:4.72,z:7.72}, {x:-4.72,z:7.72},
  {x:-4.72,z:5,door:"Port aft"},
  {x:-4.72,z:0,door:"Port mid"},
  {x:-4.72,z:-5,door:"Port fore"},
  {x:-4.72,z:-7.72}, {x:-4,z:-7.72,door:"Port bow"},
  {x:-3.72,z:-7.72}, {x:-3.72,z:-8,door:"Port"},
  {x:-3.72,z:-9.72}, {x:.72,z:-9.72},
  {x:.72,z:-8,door:"Patio"}, {x:.72,z:-7.72},
  {x:3,z:-7.72,door:"Main patio"}, {x:4.72,z:-7.72},
];
export type Search = { index: number; direction: number; entering: boolean; leaving?: boolean };
const wallHeight = 1.24;
type Crawler = ReturnType<typeof approach> & { surface: number; tuck: number; search?: Search; wallTurn: number };
type Route = (cell: Position, target?: Point) => Position | undefined;

const shut = (d: CabDoors["leaves"][number]) =>
  d.mode==="Locked" || (d.mode==="Manual" && !d.manualOpen);
const inCab = (p: Point) => p.z < -7.5 && p.x > -3.5 && p.x < .5;
const cabEntry = (p: Stop) => p.door==="Port" || p.door==="Patio";
function landing(stop: Stop, axis: "x"|"z") {
  const p = {x:stop.x,z:stop.z};
  p[axis] = Math.trunc(p[axis]);
  return p;
}

// Climb outside independently of the stairs, then roll through an open door.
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
  const separated = doors?.leaves.some(d=>d.name==="Cockpit" && shut(d));
  if (a.climbing) {
    if (a.y < 0.72) {
      toward(side*edge,0.72,-5);
      a.surface = Math.min(1,(a.y-roadHeight)/0.6)*Math.PI/2;
      a.tuck = Math.max(0,Math.min(1,a.y+0.28));
      return true;
    }
    const search: Search = a.search ??= {
      index: perimeter.findIndex(p=>p.x*side>0 && p.z===-5),
      direction: side, entering:false,
    };
    const stop = perimeter[search.index];
    const door = doors?.leaves.find(d=>d.name===stop.door);
    const wrongRoom = separated && target && cabEntry(stop)!==inCab(target);
    if (search.leaving && door) {
      const dest = landing(stop,door.axis);
      const inside = (a[door.axis]-door[door.axis])*(dest[door.axis]-door[door.axis])>0;
      if (shut(door) && inside) {
        search.leaving = false;
        search.entering = true;
      } else {
        a.yaw = Math.atan2(stop.x-dest.x,stop.z-dest.z);
        doors?.sense({deck:0,x:a.x,z:a.z},stop.x-a.x,stop.z-a.z,true);
        if (doors?.blocksSkitter(a,stop,.18)) return true;
        if (toward(stop.x,wallHeight,stop.z)) search.leaving = false;
        a.surface = Math.PI/2 * (1+(a.y-wallHeight)/(ceiling-wallHeight));
        return true;
      }
    }
    const denied = door && (shut(door) || wrongRoom);
    const dx = stop.x-a.x, dz = stop.z-a.z;
    if (!search.entering) {
      if (dx || dz) {
        const heading = Math.atan2(dx,dz);
        a.wallTurn = Math.abs(a.x)>5 || a.y<wallHeight ? 0 : search.direction*Math.PI/2;
        a.yaw = heading-a.wallTurn;
      }
      if (!toward(stop.x,wallHeight,stop.z)) return true;
      if (!stop.door || denied) {
        search.index = (search.index+search.direction+perimeter.length)%perimeter.length;
        return true;
      }
      search.entering = true;
    }
    const axis = door?.axis ?? "x";
    const sign = Math.sign((door?.[axis] ?? side*4.5)-stop[axis]);
    const dest = landing(stop,axis);
    const crossed = door && (a[axis]-door[axis])*sign >= 0;
    if (denied && !crossed) {
      search.entering = false;
      return true;
    }
    a.wallTurn = 0;
    a.yaw = Math.atan2(dest.x-stop.x,dest.z-stop.z);
    doors?.sense({deck:0,x:a.x,z:a.z},dest.x-a.x,dest.z-a.z,true);
    if (doors?.blocksSkitter(a,dest,.18)) return true;
    const arrived = toward(dest.x,ceiling,dest.z);
    a.surface = Math.PI/2 * (1+(a.y-wallHeight)/(ceiling-wallHeight));
    if (arrived) {
      a.climbing = false;
      a.search = undefined;
      a.waypoint = {deck:0,x:a.x,z:a.z};
    }
    return true;
  }

  a.attacking = false;
  // If a bulkhead shuts after boarding, leave through an accessible door
  // on this side and resume the perimeter search from there.
  let goal = target;
  if (doors && target && separated && inCab(a)!==inCab(target)) {
    if (inCab(a)!==inCab(a.waypoint)) {
      a.waypoint = {deck:0,x:0,z:inCab(a)?-8:-7};
    }
    let best = Infinity;
    for (const stop of perimeter) {
      if (!stop.door || cabEntry(stop)!==inCab(a)) continue;
      const door = doors.leaves.find(d=>d.name===stop.door);
      if (!door || shut(door)) continue;
      const exit = landing(stop,door.axis);
      const distance = Math.hypot(exit.x-a.x,exit.z-a.z);
      if (distance < best) {
        best = distance;
        goal = exit;
      }
      if (distance===0) {
        a.climbing = true;
        a.search = {index:perimeter.indexOf(stop),direction:1,entering:false,leaving:true};
        return true;
      }
    }
    if (!isFinite(best)) return true;
  }
  if (a.x === a.waypoint.x && a.z === a.waypoint.z)
    a.waypoint = route(a.waypoint,goal) ?? a.waypoint;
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
