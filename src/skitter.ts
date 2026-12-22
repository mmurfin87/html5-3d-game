import { tires, axles, axleHeight, tireRadius } from "./tires.ts";
import type { Point } from "./roaming.ts";
import { nearbyTarget } from "./roaming.ts";
import type { approach } from "./zombieNavigation.ts";
import { shaftGuards } from "./staircase.ts";
import { entrances, type CabDoors } from "./doors.ts";
import { interiorStairs, tile, type Layout, type Position } from "./ship.ts";
import { rise, elevation } from "./model.ts";
import { roadHeight } from "./exterior.ts";

const ceiling = rise - 0.22;
const edge = tires[1].maxX + 0.55;
export type Leap = {elapsed:number; startX:number; run:number; rolling:boolean};
type Stop = Point & { door?: string };
// Follow the wall clockwise or counterclockwise, including the projecting cab.
const perimeter: Stop[] = [
  {x:4.72,z:-5},
  {x:4.72,z:0,door:"Starboard mid"},
  {x:4.72,z:5,door:"Starboard aft"},
  {x:4.72,z:7.72}, {x:-4.72,z:7.72},
  {x:-4.72,z:5,door:"Port aft"},
  {x:-4.72,z:0,door:"Port mid"},
  {x:-4.72,z:-5,door:"Port fore"},
  {x:-4.72,z:-7.72}, {x:-4,z:-7.72,door:"Port bow"},
  {x:-3.72,z:-7.72}, {x:-3.72,z:-8,door:"Port"},
  {x:-3.72,z:-9.72}, {x:0,z:-9.72,door:"Engineering"}, {x:.72,z:-9.72},
  {x:.72,z:-8,door:"Patio"}, {x:.72,z:-7.72},
  {x:3,z:-7.72,door:"Main patio"}, {x:4.72,z:-7.72},
];
export type Search = { index: number; direction: number; entering: boolean; leaving?: boolean };
const wallHeight = 1.24;
const grille = entrances.find(d=>d.name==="Engineering")!;
export type DeckTarget = Point & {deck?: number};
export type WallPoint = Point & { y: number; yaw: number; tilt: number; turn: number };
export const roofSlope = 1.36 / 4.5;
export function underside(deck:number, x:number) {
  return elevation(deck) + (deck===2 ? 3.00 - Math.abs(x)*roofSlope : ceiling);
}

// Travel along the edge of the actual opening, with a vertical run on the
// shaft wall. Reversing the same path keeps descending claws on that wall.
function shaftPath(from: Position, to: Position, plan: Layout): WallPoint[] {
  const down = from.deck > to.deck;
  const bottom = down ? to : from, top = down ? from : to;
  const matches = (a:Position,b:Position) => a.deck===b.deck && a.x===b.x && a.z===b.z;
  const stairs = interiorStairs(plan).find(s=>matches(s.landings[0],bottom) && matches(s.landings.at(-1)!,top));
  if (!stairs) return [];
  const path: WallPoint[] = [];
  const turn = down ? Math.PI : 0;
  const yaw = Math.atan2(top.x-bottom.x,top.z-bottom.z);
  const flat = (p: Position) => ({x:p.x,z:p.z,y:underside(p.deck,p.x),yaw,tilt:Math.PI,turn});
  path.push(flat(bottom));
  const guards = shaftGuards(stairs,bottom.deck);
  for (const [i,cell] of stairs.shaft.entries()) {
    const prev = stairs.shaft[i-1] ?? bottom;
    const dx = cell.x-prev.x, dz = cell.z-prev.z;
    // A switchback can turn into the preferred side of the shaft. Pick
    // an actual guarded edge instead of crossing that open corner.
    const sides = guards.filter(g=>g.c===cell);
    const edge = sides.find(g=>g.edge.x===dz && g.edge.z===-dx)?.edge ??
      sides.find(g=>g.edge.x===-dz && g.edge.z===dx)?.edge ?? sides[0]?.edge ?? {x:dz,z:-dx};
    const x = cell.x+.39*edge.x, z = cell.z+.39*edge.z;
    const wall = {x,z,yaw:Math.atan2(edge.x,edge.z),tilt:Math.PI/2,turn};
    const low = underside(bottom.deck,x), high = underside(top.deck,x);
    if (!i) {
      path.push({...wall,y:low-.03,tilt:Math.PI*.76});
      path.push({...wall,y:low+.26});
    }
    path.push({...wall,y:low+(high-low-.26)*(i+1)/stairs.shaft.length});
    if (i===stairs.shaft.length-1) path.push({...wall,y:high,tilt:Math.PI*.76});
  }
  path.push(flat(top));
  if (down) path.reverse();
  return path.slice(1);
}

type Crawler = ReturnType<typeof approach> & {
  layout: Layout;
  grounded: boolean;
  deck: number;
  transit: WallPoint[];
  surface: number;
  tuck: number;
  search?: Search;
  leap?: Leap;
  runTime?: number;
  barred?: number; // Seconds spent circling a hull with no way in.
  retreat?: number;
  wallTurn: number;
  prey?: Position;
};
export const pounceRange = 2.3;
type Route = (cell: Position, target?: DeckTarget, anchor?: boolean) => Position | undefined;

const shut = (d: CabDoors["leaves"][number]) =>
  d.mode==="Manual" && !d.manualOpen;
const inCab = (p: Point) => p.z < -7.5 && p.x > -3.5 && p.x < .5;
// Walls, bulkheads and shut doors spoil a leap. Furniture is safely below it.
function clearLeap(a: Crawler, prey: Position, route: Route, plan: Layout, doors?: CabDoors) {
  if (a.grounded || a.surface!==Math.PI || inCab(a)!==inCab(prey) ||
      doors?.blocksSkitter(a,prey,.12,a.deck)) return false;
  const cell = route(a.waypoint,prey,true);
  if (cell?.x!==Math.round(prey.x) || cell.z!==Math.round(prey.z)) return false;
  for (let i=0;i<=8;i++) {
    const type = tile(a.deck,Math.round(a.x+(prey.x-a.x)*i/8),Math.round(a.z+(prey.z-a.z)*i/8),plan);
    if (type==="void" || type==="wall" || type==="walk" || type==="patio") return false;
  }
  return true;
}
const cabEntry = (p: Stop) => p.door==="Port" || p.door==="Patio";
function landing(stop: Stop, axis: "x"|"z") {
  const p = {x:stop.x,z:stop.z};
  p[axis] = Math.trunc(p[axis]);
  return p;
}

// Climb outside independently of the stairs, then roll through an open door.
// Surface angle runs from zero on asphalt through pi/2 on steel to pi overhead.
export function climb(a: Crawler, step: number, scroll: number, player: Point | undefined,
  range: number, target: DeckTarget | undefined, route: Route, plan: Layout, doors?: CabDoors, dt = 1/60) {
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
    // Back off after giving up on the hull, then come in again.
    if (a.retreat && !a.leap) {
      a.retreat = Math.max(0,a.retreat-dt);
      a.z += scroll;
      a.runTime = 0;
      a.attacking = false;
      a.yaw = side*Math.PI/2;
      toward(a.x+side*20,roadHeight,a.z);
      return true;
    }
    if (!a.leap && (!prey || prey === player)) {
      a.runTime = 0;
      return false;
    }
    a.z += scroll;
    a.attacking = false;
    const speed = dt ? scroll/dt : 0;
    const x = side*edge;
    if (a.leap) {
      const jump = a.leap;
      jump.elapsed += dt;
      const t = Math.min(1,jump.elapsed/(jump.rolling ? .62 : .48));
      const arc = 4*t*(1-t);
      if (jump.rolling) {
        a.x = x + side*1.8*t;
        a.y = roadHeight + (1-t)*(3.4+arc);
        a.wallTurn = 0;
        if (t===1) a.leap = undefined;
      } else {
        // Keep the launch velocity in world space. Acceleration can spoil the catch.
        a.z -= jump.run*dt;
        a.x = jump.startX + (x-jump.startX)*t;
        a.y = roadHeight + 3.4*t + 1.22*arc;
        if (t===1) {
          if (Math.abs(a.z)<=7 && Math.abs(speed-jump.run)<=7) {
            a.aboard = a.climbing = true;
            a.leap = undefined;
          } else {
            jump.rolling = true;
            jump.elapsed = 0;
          }
        }
      }
      a.yaw = inward;
      a.surface = jump.rolling ? 0 : t*Math.PI/2;
      a.tuck = .48*arc;
      return true;
    }
    // Round the end of the chassis before turning alongside a wheel.
    const outside = Math.abs(a.x)>=edge;
    const axle = axles.reduce((best,z)=>Math.abs(z-a.z)<Math.abs(best-a.z)?z:best);
    const moving = Math.abs(speed)>.25;
    const z = !outside ? a.z : moving ? -Math.sign(speed)*6 : axle;
    const alongside = moving && outside && Math.abs(a.x)<=edge+2.7 && Math.abs(a.z)<=8;
    a.runTime = alongside ? (a.runTime ?? 0)+dt : 0;
    if (alongside && a.runTime >= Math.min(.28,1.8/Math.abs(speed))) {
      a.leap = {elapsed:0,startX:a.x,run:Math.max(-6.8,Math.min(6.8,speed)),rolling:false};
      a.runTime = 0;
      return true;
    }
    const lane = moving && outside ? side*(edge+1.65) : x;
    a.yaw = Math.atan2(lane-a.x,z-a.z);
    if (toward(lane,roadHeight,z) && outside && !moving) {
      a.aboard = a.climbing = true;
      a.yaw = inward;
    }
    return true;
  }
  const wanted = target?.deck ?? 0;
  const separated = doors?.leaves.some(d=>d.name==="Cockpit" && shut(d));
  if (a.climbing) {
    if (!a.search && a.y < 0.72) {
      // Pull over the tire shoulder into the recessed wheel well.
      const shoulder = axleHeight+tireRadius;
      const inset = Math.min(.83,Math.max(0,a.y-shoulder)*.9);
      toward(side*(edge-inset),0.72,a.z);
      a.surface = Math.min(1,(a.y-roadHeight)/0.6)*Math.PI/2;
      a.tuck = Math.max(0,Math.min(1,a.y+0.28));
      return true;
    }
    const locked = doors && perimeter.every(p=>!p.door || doors.leaves.some(d=>d.name===p.door && shut(d)));
    a.barred = locked ? (a.barred ?? 0)+dt : 0;
    if (a.barred>45 && Math.abs(a.x)>=4.7) {
      Object.assign(a,{barred:0,retreat:7,aboard:false,climbing:false,search:undefined,attacking:false,x:side*edge});
      a.leap = {elapsed:0,startX:a.x,run:0,rolling:true};
      return true;
    }
    const nearestDoor = a.z < -2.5 ? -5 : a.z > 2.5 ? 5 : 0;
    const search: Search = a.search ??= {
      index: perimeter.findIndex(p=>p.x*side>0 && p.z===nearestDoor),
      direction: side, entering:false,
    };
    const stop = perimeter[search.index];
    const door = doors?.leaves.find(d=>d.name===stop.door);
    const service = stop.door==="Engineering";
    const entryDeck = service ? -1 : 0;
    const wallY = service ? underside(-1,0)-.25 : wallHeight;
    const wrongRoom = service !== (wanted===-1) ||
      (!service && separated && target && cabEntry(stop)!==(wanted===0 && inCab(target)));
    if (service && !search.leaving && a.x===stop.x && a.z===stop.z) {
      // The engineering stair is outside. Descend the grille to the door
      // instead of tunneling through the solid cockpit floor.
      const descend = wanted===-1 && (!door || !shut(door));
      const y = descend ? wallY : wallHeight;
      if (a.y!==y) {
        a.yaw = 0;
        a.surface = Math.PI/2;
        a.wallTurn = descend ? Math.PI : 0;
        toward(stop.x,y,stop.z);
        return true;
      }
    }
    if (search.leaving && door) {
      const dest = landing(stop,door.axis);
      const inside = (a[door.axis]-door[door.axis])*(dest[door.axis]-door[door.axis])>0;
      if (shut(door) && inside) {
        search.leaving = false;
        search.entering = true;
      } else {
        a.yaw = Math.atan2(stop.x-dest.x,stop.z-dest.z);
        doors?.sense({deck:entryDeck,x:a.x,z:a.z},stop.x-a.x,stop.z-a.z,true);
        if (doors?.blocksSkitter(a,stop,.18,entryDeck)) return true;
        if (toward(stop.x,wallY,stop.z)) search.leaving = false;
        a.surface = Math.PI/2 * (1+(a.y-wallY)/(underside(entryDeck,a.x)-wallY));
        return true;
      }
    }
    const denied = wrongRoom || (door && shut(door));
    const dx = stop.x-a.x, dz = stop.z-a.z;
    if (!search.entering) {
      if (dx || dz) {
        const heading = Math.atan2(dx,dz);
        a.wallTurn = Math.abs(a.x)>5 || a.y<wallHeight ? 0 : search.direction*Math.PI/2;
        a.yaw = heading-a.wallTurn;
        if (!toward(stop.x,wallHeight,stop.z)) return true;
        if (service) return true;
      }
      if (!stop.door || denied) {
        search.index = (search.index+search.direction+perimeter.length)%perimeter.length;
        return true;
      }
      search.entering = true;
    }
    const axis = door?.axis ?? entrances.find(d=>d.name===stop.door)!.axis;
    const sign = Math.sign((door?.[axis] ?? side*4.5)-stop[axis]);
    const dest = landing(stop,axis);
    const crossed = door && (a[axis]-door[axis])*sign >= 0;
    if (denied && !crossed) {
      search.entering = false;
      return true;
    }
    a.wallTurn = 0;
    a.yaw = Math.atan2(dest.x-stop.x,dest.z-stop.z);
    doors?.sense({deck:entryDeck,x:a.x,z:a.z},dest.x-a.x,dest.z-a.z,true);
    if (doors?.blocksSkitter(a,dest,.18,entryDeck)) return true;
    const arrived = toward(dest.x,underside(entryDeck,dest.x),dest.z);
    a.surface = Math.PI/2 * (1+(a.y-wallY)/(underside(entryDeck,a.x)-wallY));
    if (arrived) {
      a.climbing = false;
      a.search = undefined;
      a.deck = entryDeck;
      a.waypoint = {deck:a.deck,x:a.x,z:a.z};
    }
    return true;
  }

  a.attacking = false;
  if (a.layout!==plan) {
    // Editor changes invalidate both the next cell and any partial shaft.
    // Reattach to a valid tile on the current floor of the rebuilt graph.
    a.layout = plan;
    a.transit = [];
    const anchor = route(a,a,true);
    if (anchor) {
      a.waypoint = anchor;
      a.x = anchor.x;
      a.z = anchor.z;
      a.y = a.grounded ? elevation(a.deck) : underside(a.deck,a.x);
      a.surface = a.grounded ? 0 : Math.PI;
      a.wallTurn = 0;
    }
  }
  if (a.transit.length) {
    const p = a.transit[0];
    const dist = Math.hypot(p.x-a.x,p.y-a.y,p.z-a.z);
    const blend = dist ? Math.min(1,step/dist) : 1;
    a.yaw += Math.atan2(Math.sin(p.yaw-a.yaw),Math.cos(p.yaw-a.yaw))*blend;
    a.surface += (p.tilt-a.surface)*blend;
    a.wallTurn += (p.turn-a.wallTurn)*blend;
    if (toward(p.x,p.y,p.z)) {
      a.transit.shift();
      if (!a.transit.length) {
        a.deck = a.waypoint.deck;
        a.surface = Math.PI;
        a.wallTurn = 0;
      }
    }
    return true;
  }
  // If a bulkhead shuts after boarding, leave through an accessible door
  // on this side and resume the perimeter search from there.
  let goal = target;
  if (wanted===-1 && a.deck>0) goal = {deck:0,x:0,z:-7};
  if (a.deck===-1 && target && wanted!==-1) {
    goal = {deck:grille.deck,x:grille.x,z:Math.ceil(grille.z)};
    const door = doors?.leaves.find(d=>d.deck===-1);
    if (a.x===goal.x && a.z===goal.z && door && !shut(door)) {
      a.climbing = true;
      a.search = {index:perimeter.findIndex(p=>p.door==="Engineering"),direction:1,entering:false,leaving:true};
      return true;
    }
  }
  if (doors && a.deck===0 && target && (wanted===-1 || (separated && inCab(a)!==(wanted===0 && inCab(target))))) {
    if (inCab(a)!==inCab(a.waypoint)) {
      a.waypoint = {deck:0,x:0,z:inCab(a)?-8:-7};
    }
    let best = Infinity;
    for (const stop of perimeter) {
      if (!stop.door || stop.door==="Engineering" || cabEntry(stop)!==inCab(a)) continue;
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
  if (a.x === a.waypoint.x && a.z === a.waypoint.z) {
    const next = route(a.waypoint,goal);
    if (next && next.deck!==a.deck) {
      a.transit = shaftPath(a.waypoint,next,plan);
      if (a.transit.length) {
        a.grounded = false;
        a.tuck = 1;
        a.waypoint = next;
      }
      return true;
    }
    if (next) a.waypoint = next;
  }
  const dx = a.waypoint.x-a.x, dz = a.waypoint.z-a.z;
  doors?.sense({deck:a.deck,x:a.x,z:a.z},dx,dz,true);
  if (target && a.deck===wanted && (a.prey
    ? Math.hypot(target.x-a.x,target.z-a.z) < pounceRange && clearLeap(a,a.prey,route,plan,doors)
    : Math.hypot(target.x-a.x,target.z-a.z) < 0.53 && !doors?.blocksSkitter(a,target,0.12,a.deck))) {
    a.attacking = true;
    a.yaw = Math.atan2(target.x-a.x,target.z-a.z);
  } else if (dx || dz) {
    a.yaw = Math.atan2(dx,dz);
    if (!doors?.blocksSkitter(a,{x:a.x+Math.sign(dx)*step,z:a.z+Math.sign(dz)*step},0.16,a.deck))
      toward(a.waypoint.x,a.grounded ? elevation(a.deck) : underside(a.deck,a.waypoint.x),a.waypoint.z);
  }
  return true;
}
