import { tires, axles, axleHeight, tireRadius } from "./tires.ts";
import type { Point } from "./roaming.ts";
import { nearbyTarget } from "./roaming.ts";
import type { approach } from "./zombieNavigation.ts";
import { shaftGuards } from "./staircase.ts";
import { entrances, type CabDoors } from "./doors.ts";
import { interiorStairs, tile, type Layout, type Position } from "./ship.ts";
import { rise, elevation } from "./model.ts";
import { roadHeight } from "./exterior.ts";
import { clearFlight } from "./birds.ts";
import { exposed } from "./exposure.ts";
import { wallBlocked } from "./walls.ts";
import { Matrix4, Vector3 } from "three";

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
// Someone guarded is out of reach for now, as when seated or at a gun.
export type DeckTarget = Point & {deck?: number; guarded?: boolean};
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
  pounce?: Pounce;
  stun: number;
  runTime?: number;
  barred?: number; // Seconds spent circling a hull with no way in.
  stuck: Map<string, number>; // Doors found shut, and seconds until it forgets.
  knock: number; // Seconds spent pushing at a shut door.
  retreat?: number;
  wallTurn: number;
  prey?: Position;
};
export const pounceRange = 2.3;
type Route = (cell: Position, target?: DeckTarget, anchor?: boolean) => Position | undefined;

// Skitters never know how a door is set, only whether it stands open. An
// automatic one slides back as they come close, as it does for anyone.
const notice = 3;
type Leaf = CabDoors["leaves"][number];
// Up against a closed door that will not budge. Remember, and try elsewhere.
function pushAt(a: Crawler, door: Leaf, dt: number) {
  a.knock = door.open ? 0 : a.knock+dt;
  if (a.knock<.4) return;
  a.stuck.set(door.name,90);
  a.knock = 0;
}
function recall(a: Crawler, doors: CabDoors, dt: number) {
  for (const [name,left] of a.stuck) {
    const door = doors.leaves.find(d=>d.name===name)!;
    const seen = door.open && levelOf(a.y)===door.deck && Math.hypot(door.x-a.x,door.z-a.z)<notice;
    if (seen || left<=dt) a.stuck.delete(name);
    else a.stuck.set(name,left-dt);
  }
}
const inCab = (p: Point) => p.z < -7.5 && p.x > -3.5 && p.x < .5;

// Turn a crawling body to suit its surface, before its heading is applied.
// Pitch into the climb, then roll underneath the overhead slab.
export function crawlTilt(angle: number, x: number, wallTurn: number) {
  const corner = Math.max(0,angle-Math.PI/2);
  return new Matrix4().makeRotationX(corner-Math.min(angle,Math.PI/2))
    .multiply(new Matrix4().makeRotationZ(2*corner*Math.sign(x || 1)))
    .multiply(new Matrix4().makeRotationY(wallTurn));
}

// The deck a body is level with, wherever it clings.
function levelOf(y: number) {
  for (const deck of [2,1,0,-1]) if (y >= elevation(deck)-.15) return deck;
  return -2;
}
// Can it spring from here, on any surface, and land on this victim?
export function canPounce(a: Pick<Crawler,"x"|"y"|"z">, victim: DeckTarget, plan: Layout, doors?: CabDoors) {
  const dx = victim.x-a.x, dz = victim.z-a.z, span = Math.hypot(dx,dz);
  if (span > pounceRange) return false;
  const deck = victim.deck ?? 0, level = levelOf(a.y);
  const outside = exposed({deck:level,x:a.x,z:a.z});
  if (level !== deck) {
    // Only the open air joins one level to another.
    const rise = elevation(deck)-a.y;
    if (rise > 2.7 || rise < -3.6 || !outside || !exposed({deck,x:victim.x,z:victim.z})) return false;
    const from = new Vector3(a.x,a.y+.1,a.z), to = new Vector3(victim.x,elevation(deck)+.5,victim.z);
    if (!clearFlight(from,to)) return false;
    const t = from.y/(from.y-to.y);
    return t<=0 || t>=1 || tile(0,Math.round(a.x+dx*t),Math.round(a.z+dz*t),plan)==="void";
  }
  if (doors?.blocksSkitter(a,victim,.12,deck)) return false;
  // Furniture is safely below the leap. Walls are only open at a doorway.
  const steps = Math.ceil(span/.1);
  let before = {x:a.x,z:a.z}, out = outside, cab = !out && deck===0 && inCab(a);
  for (let i=1;i<=steps;i++) {
    const p = {deck,x:a.x+dx*i/steps,z:a.z+dz*i/steps};
    const nowOut = exposed(p), nowCab = !nowOut && deck===0 && inCab(p);
    if ((nowOut!==out || nowCab!==cab) && !entrances.some(d=>d.deck===deck &&
      Math.abs((d.axis==="x" ? p.z : p.x)-(d.axis==="x" ? d.z : d.x))<.42 &&
      (before[d.axis]-d[d.axis])*(p[d.axis]-d[d.axis])<=.01)) return false;
    if (!nowOut) {
      const type = tile(deck,Math.round(p.x),Math.round(p.z),plan);
      // One climbing out of a shaft starts over the gap.
      if (type==="wall" || (type==="void" && span*i/steps>.8) || wallBlocked(p,.055,plan)) return false;
    }
    before = p;
    out = nowOut;
    cab = nowCab;
  }
  return true;
}

// Coil, then commit to where the target stands. Moving clear makes it miss.
export type Pounce = {
  elapsed: number; from: {x:number;y:number;z:number}; to: {x:number;y:number;z:number;deck:number};
  tilt: number; wallTurn: number; grab: boolean;
};
const coil = .4, flight = .42, grabRange = .8;
function startPounce(a: Crawler, to: DeckTarget, grab: boolean) {
  const deck = to.deck ?? 0;
  a.pounce = { elapsed: grab ? 0 : coil, from: {x:a.x,y:a.y,z:a.z},
    to: {x:to.x,y:elevation(deck),z:to.z,deck}, tilt:a.surface, wallTurn:a.wallTurn, grab };
}
function stepPounce(a: Crawler, target: DeckTarget | undefined, scroll: number, dt: number, plan: Layout, route: Route, doors?: CabDoors) {
  const p = a.pounce!, loose = !a.aboard;
  if (loose) p.from.z += scroll;
  a.attacking = false;
  a.tuck = 1;
  if (p.elapsed < coil) {
    a.z = p.from.z;
    if (!target || target.guarded || (target.deck ?? 0)!==p.to.deck || !canPounce(a,target,plan,doors)) {
      a.pounce = undefined;
      return;
    }
    p.to.x = target.x;
    p.to.z = target.z;
  } else a.yaw = Math.atan2(p.to.x-p.from.x,p.to.z-p.from.z);
  p.elapsed += dt;
  const t = Math.min(1,Math.max(0,p.elapsed-coil)/flight);
  a.x = p.from.x+(p.to.x-p.from.x)*t;
  a.z = p.from.z+(p.to.z-p.from.z)*t;
  a.y = p.from.y+(p.to.y-p.from.y)*t+(p.from.y-p.to.y>1 ? .15 : .55)*4*t*(1-t);
  a.surface = p.tilt*(1-t);
  a.wallTurn = p.wallTurn*(1-t);
  if (t<1) return;
  const {deck} = p.to;
  Object.assign(a,{pounce:undefined,deck,aboard:deck!==-2,climbing:false,search:undefined,transit:[],
    grounded:true,surface:0,wallTurn:0,y:p.to.y});
  if (a.aboard) a.waypoint = route({deck,x:a.x,z:a.z},{deck,x:a.x,z:a.z},true) ?? a.waypoint;
  if (p.grab && target && !target.guarded && (target.deck ?? 0)===deck && Math.hypot(target.x-a.x,target.z-a.z)<grabRange &&
      canPounce(a,target,plan,doors)) a.attacking = true;
  else a.stun = .8;
}
// Returns true while busy attacking.
function strike(a: Crawler, target: DeckTarget | undefined, plan: Layout, doors?: CabDoors) {
  if (!target || target.guarded || !canPounce(a,target,plan,doors)) return false;
  const near = Math.hypot(target.x-a.x,target.z-a.z);
  // A hold on the crew or an animal plays out its own leap. So does a drop
  // straight onto the player.
  if (a.prey || (levelOf(a.y)===(target.deck ?? 0) && near<(a.grounded ? grabRange : .53) && (a.grounded || a.surface===Math.PI))) {
    a.attacking = true;
    if (!a.prey) a.yaw = Math.atan2(target.x-a.x,target.z-a.z);
  } else startPounce(a,target,true);
  return true;
}

// Distances around the hull, so either way round can be compared.
const marks = perimeter.map(()=>0);
let around = 0;
perimeter.forEach((p,i)=>{
  marks[i] = around;
  const q = perimeter[(i+1)%perimeter.length];
  around += Math.hypot(q.x-p.x,q.z-p.z);
});
const wrap = (s: number) => (s%around+around)%around;
function ringAt(p: Point) {
  let s = 0, best = Infinity;
  perimeter.forEach((from,i)=>{
    const to = perimeter[(i+1)%perimeter.length], dx = to.x-from.x, dz = to.z-from.z, length = Math.hypot(dx,dz);
    const t = Math.max(0,Math.min(1,((p.x-from.x)*dx+(p.z-from.z)*dz)/length**2));
    const d = Math.hypot(from.x+dx*t-p.x,from.z+dz*t-p.z);
    if (d < best-1e-9) {
      best = d;
      s = wrap(marks[i]+t*length);
    }
  });
  return s;
}
function ringPoint(s: number) {
  const i = marks.filter(m=>m<=s).length-1, from = perimeter[i], to = perimeter[(i+1)%perimeter.length];
  const t = (s-marks[i])/Math.hypot(to.x-from.x,to.z-from.z);
  return {x:from.x+(to.x-from.x)*t, z:from.z+(to.z-from.z)*t};
}
// The next corner that way, or the goal if it comes first.
function ringNext(s: number, direction: number, goal = Infinity) {
  let corner = 0, best = Infinity;
  marks.forEach((m,i)=>{
    const d = wrap((m-s)*direction);
    if (d>1e-6 && d<around-1e-6 && d<best) {
      best = d;
      corner = i;
    }
  });
  return goal<=best ? ringPoint(wrap(s+goal*direction)) : perimeter[corner];
}
const cabEntry = (p: Stop) => p.door==="Port" || p.door==="Patio";
function landing(stop: Stop, axis: "x"|"z") {
  const p = {x:stop.x,z:stop.z};
  p[axis] = Math.trunc(p[axis]);
  return p;
}

// Climb outside independently of the stairs, then roll through an open door.
// Surface angle runs from zero on asphalt through pi/2 on steel to pi overhead.
export function climb(a: Crawler, step: number, scroll: number, player: DeckTarget | undefined,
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
  // Someone on the road is only within reach of those outside.
  const victim = target && (a.prey || canPounce(a,target,plan,doors)) ? target : player ?? target;
  if (a.pounce) {
    stepPounce(a,a.pounce.to.deck===-2 ? player : target,scroll,dt,plan,route,doors);
    return true;
  }
  a.attacking = false;
  if (!a.leap && !a.retreat && Math.abs(!a.aboard && dt ? scroll/dt : 0)<=7 && strike(a,victim,plan,doors)) {
    if (!a.aboard) a.z += scroll;
    if (a.pounce) (a.pounce as Pounce).from.z = a.z;
    return true;
  }
  if (!a.aboard) {
    if (a.grounded) Object.assign(a,{grounded:false,deck:0,y:roadHeight});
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
  // Out on the gangways or patio, where the hull itself is the way to them.
  const prowling = !!target && wanted<=0 && exposed({deck:wanted,x:target.x,z:target.z});
  if (doors) recall(a,doors,dt);
  const separated = a.stuck.has("Cockpit");
  if (a.climbing) {
    a.grounded = false;
    if (!a.search && a.y < 0.72) {
      // Pull over the tire shoulder into the recessed wheel well.
      const shoulder = axleHeight+tireRadius;
      const inset = Math.min(.83,Math.max(0,a.y-shoulder)*.9);
      toward(side*(edge-inset),0.72,a.z);
      a.surface = Math.min(1,(a.y-roadHeight)/0.6)*Math.PI/2;
      a.tuck = Math.max(0,Math.min(1,a.y+0.28));
      return true;
    }
    if ((a.barred ?? 0)>45 && Math.abs(a.x)>=4.7) {
      Object.assign(a,{barred:0,retreat:7,aboard:false,climbing:false,search:undefined,attacking:false,x:side*edge});
      a.leap = {elapsed:0,startX:a.x,run:0,rolling:true};
      return true;
    }
    // Set off the shorter way round toward the prey, then keep going.
    const heading = () => {
      const aim = wanted===-1 && !prowling ? perimeter.find(p=>p.door==="Engineering")! : target;
      return aim ? (wrap(ringAt(aim)-ringAt(a))<=around/2 ? 1 : -1) : side;
    };
    const search: Search = a.search ??= { index: 0, direction: heading(), entering:false };
    doors?.sense({deck:0,x:a.x,z:a.z},0,0,true);
    if (wanted===-1 || a.y<wallHeight) doors?.sense({deck:-1,x:a.x,z:a.z},0,0,true);
    const leaf = (stop: Stop): Leaf | undefined => doors?.leaves.find(d=>d.name===stop.door);
    const denied = (stop: Stop) => {
      const door = leaf(stop);
      return !stop.door || (stop.door==="Engineering") !== (wanted===-1) ||
        (stop.door!=="Engineering" && separated && target && cabEntry(stop)!==(wanted===0 && inCab(target))) ||
        (door && !door.open);
    };
    if (!search.entering && !search.leaving) {
      const grate = perimeter.find(p=>p.door==="Engineering")!;
      if (a.x===grate.x && a.z===grate.z && a.y<wallHeight) {
        // Back up the grille before moving on around the hull.
        a.yaw = a.wallTurn = 0;
        a.surface = Math.PI/2;
        toward(grate.x,wallHeight,grate.z);
        return true;
      }
      // Keep pace with someone outside. Otherwise walk around the hull until
      // an open door comes into view, ahead or behind.
      const here = ringAt(a);
      let goal = Infinity, gate = -1;
      function consider(mark: number, index = -1) {
        const apart = wrap(mark-here);
        if (index>=0 && Math.min(apart,around-apart)>notice) return;
        for (const direction of [search.direction,-search.direction]) {
          const d = wrap((mark-here)*direction), length = around-d<1e-6 ? 0 : d;
          if (length+(gate===index && index>=0 ? 0 : 1e-6)<goal) {
            goal = length;
            gate = index;
            way = direction;
          }
        }
      }
      let way = search.direction;
      if (target && prowling) consider(ringAt(target));
      else perimeter.forEach((stop,i)=>{ if (!denied(stop)) consider(marks[i],i); });
      search.direction = way;
      a.barred = doors && !prowling && gate<0 ? (a.barred ?? 0)+dt : 0;
      const next = ringNext(here,way,goal);
      const dx = next.x-a.x, dz = next.z-a.z;
      if (dx || dz || a.y!==wallHeight) {
        const yaw = dx || dz ? Math.atan2(dx,dz) : a.yaw+a.wallTurn;
        a.wallTurn = Math.abs(a.x)>5 || a.y<wallHeight ? 0 : way*Math.PI/2;
        a.yaw = yaw-a.wallTurn;
        a.surface = Math.PI/2;
        toward(next.x,wallHeight,next.z);
      }
      if (gate<0 || a.x!==perimeter[gate].x || a.z!==perimeter[gate].z || a.y!==wallHeight) return true;
      search.index = gate;
      search.entering = true;
    }
    const stop = perimeter[search.index];
    const door = leaf(stop);
    const service = stop.door==="Engineering";
    const entryDeck = service ? -1 : 0;
    const wallY = service ? underside(-1,0)-.25 : wallHeight;
    if (service && search.entering && a.x===stop.x && a.z===stop.z && a.y>wallY) {
      // The engineering stair is outside. Descend the grille to the door
      // instead of tunneling through the solid cockpit floor.
      if (denied(stop) || prowling) {
        search.entering = false;
        return true;
      }
      a.yaw = 0;
      a.surface = Math.PI/2;
      a.wallTurn = Math.PI;
      toward(stop.x,wallY,stop.z);
      return true;
    }
    if (search.leaving && door) {
      const dest = landing(stop,door.axis);
      const inside = (a[door.axis]-door[door.axis])*(dest[door.axis]-door[door.axis])>0;
      if (a.stuck.has(door.name) && inside) {
        search.leaving = false;
        search.entering = true;
      } else {
        a.yaw = Math.atan2(stop.x-dest.x,stop.z-dest.z);
        doors?.sense({deck:entryDeck,x:a.x,z:a.z},stop.x-a.x,stop.z-a.z,true);
        const leaf = doors?.leafBetween(a,stop,.18,entryDeck);
        if (leaf) {
          pushAt(a,leaf,dt);
          return true;
        }
        if (toward(stop.x,wallY,stop.z)) {
          search.leaving = false;
          search.direction = heading();
        }
        a.surface = Math.max(0,Math.PI/2 * (1+(a.y-wallY)/(underside(entryDeck,a.x)-wallY)));
        return true;
      }
    }
    const axis = door?.axis ?? entrances.find(d=>d.name===stop.door)!.axis;
    const sign = Math.sign((door?.[axis] ?? side*4.5)-stop[axis]);
    const dest = landing(stop,axis);
    const crossed = door && (a[axis]-door[axis])*sign >= 0;
    if ((denied(stop) || prowling) && !crossed) {
      search.entering = false;
      return true;
    }
    a.wallTurn = 0;
    a.yaw = Math.atan2(dest.x-stop.x,dest.z-stop.z);
    doors?.sense({deck:entryDeck,x:a.x,z:a.z},dest.x-a.x,dest.z-a.z,true);
    if (doors?.blocksSkitter(a,dest,.18,entryDeck)) return true;
    const arrived = toward(dest.x,underside(entryDeck,dest.x),dest.z);
    a.surface = Math.max(0,Math.PI/2 * (1+(a.y-wallY)/(underside(entryDeck,a.x)-wallY)));
    if (arrived) {
      a.climbing = false;
      a.search = undefined;
      a.deck = entryDeck;
      a.waypoint = {deck:a.deck,x:a.x,z:a.z};
    }
    return true;
  }

  if (a.grounded && exposed(a)) {
    // Thrown off outside, with no ceiling to go back to.
    if (a.deck===0) {
      a.climbing = true;
      a.search = {index:0,direction:side,entering:false};
    } else startPounce(a,a.deck===-1 ? {deck:-2,x:a.x+side*1.5,z:a.z} : {deck:-2,x:a.x,z:a.z+2},false);
    return true;
  }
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
  if ((wanted===-1 || prowling) && a.deck>0) goal = {deck:0,x:0,z:-7};
  if (a.deck===-1 && target && wanted!==-1) {
    goal = {deck:grille.deck,x:grille.x,z:Math.ceil(grille.z)};
    const door = doors?.leaves.find(d=>d.deck===-1);
    if (a.x===goal.x && a.z===goal.z && door && !a.stuck.has(door.name)) {
      a.climbing = true;
      a.search = {index:perimeter.findIndex(p=>p.door==="Engineering"),direction:1,entering:false,leaving:true};
      return true;
    }
  }
  if (doors && a.deck===0 && target && (wanted===-1 || prowling || (separated && inCab(a)!==(wanted===0 && inCab(target))))) {
    if (inCab(a)!==inCab(a.waypoint)) {
      a.waypoint = {deck:0,x:0,z:inCab(a)?-8:-7};
    }
    let best = Infinity;
    for (const stop of perimeter) {
      if (!stop.door || stop.door==="Engineering" || cabEntry(stop)!==inCab(a)) continue;
      const door = doors.leaves.find(d=>d.name===stop.door);
      if (!door || a.stuck.has(door.name)) continue;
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
    if (!isFinite(best)) {
      // Every way out was shut. Go round them again.
      for (const name of a.stuck.keys()) if (name!=="Cockpit") a.stuck.delete(name);
      if (!prowling) return true;
    }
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
    // It may have been thrown somewhere with no ceiling above.
    a.waypoint = next ?? route(a.waypoint,a.waypoint,true) ?? a.waypoint;
  }
  const dx = a.waypoint.x-a.x, dz = a.waypoint.z-a.z;
  doors?.sense({deck:a.deck,x:a.x,z:a.z},dx,dz,true);
  if (dx || dz) {
    a.yaw = Math.atan2(dx,dz);
    const leaf = doors?.leafBetween(a,{x:a.x+Math.sign(dx)*step,z:a.z+Math.sign(dz)*step},0.16,a.deck);
    if (leaf) pushAt(a,leaf,dt);
    else
      toward(a.waypoint.x,a.grounded ? elevation(a.deck) : underside(a.deck,a.waypoint.x),a.waypoint.z);
  }
  return true;
}
