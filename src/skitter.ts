import { chance } from "./chance.ts";
import { truckTires, axles, axleHeight, tireRadius } from "./tires.ts";
import type { Point } from "./roaming.ts";
import { nearbyTarget } from "./roaming.ts";
import type { approach } from "./zombieNavigation.ts";
import { shaftGuards } from "./staircase.ts";
import type { CabDoors, Leaf } from "./doors.ts";
import { definitionOf } from "./definitions.ts";
import { factoryBody, interiorStairs, tile, type Layout, type Position } from "./ship.ts";
import { rise, elevation } from "./model.ts";
import { roadHeight } from "./exterior.ts";
import { hullOf, type Hull, type Panel } from "./hull.ts";
import { exposed } from "./exposure.ts";
import { wallBlocked } from "./walls.ts";
import { Matrix4, Quaternion, Vector3 } from "three";

const ceiling = rise - 0.22;
const edge = truckTires[1].maxX + 0.55;
export { edge as tireEdge };
export type Leap = {elapsed:number; startX:number; startY?:number; run:number; rolling:boolean};
// Where it is on the hull: the panel it is on or making for, and the way there.
export type Search = {
  hull: Hull; panel: Panel; path: { p: Vector3; n: Vector3 }[];
  goal?: Panel; scouting?: boolean; checked: Set<string>;
  entering?: boolean; leaving?: boolean;
};
// Someone guarded is out of reach for now, as when driving or on the stairs.
export type DeckTarget = Point & {deck?: number; guarded?: boolean; spine?: number};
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

export type Crawler = ReturnType<typeof approach> & {
  layout: Layout;
  grounded: boolean;
  deck: number;
  transit: WallPoint[];
  surface: number;
  tuck: number;
  search?: Search;
  pose?: Quaternion; // Overrides the surface angles below, out on the hull.
  leap?: Leap;
  pounce?: Pounce;
  waiting?: boolean; // Others are already leaping at the same spot.
  stun: number;
  runTime?: number;
  barred?: number; // Seconds spent circling a hull with no way in.
  stuck: Map<string, number>; // Doors found shut, and seconds until it forgets.
  knock: number; // Seconds spent pushing at a shut door.
  retreat?: number;
  wallTurn: number;
  prey?: Position;
  watches?: boolean; // See `overhead`.
  staring?: boolean; // In place there.
};
export const pounceRange = 2.3;
type Route = (cell: Position, target?: DeckTarget, anchor?: boolean) => Position | undefined;

// Skitters never know how a door is set, only whether it stands open. An
// automatic one slides back as they come close, as it does for anyone.
const notice = 3.2;
// Up against a closed door that will not budge. Remember, and try elsewhere.
function pushAt(a: Crawler, door: Leaf, dt: number) {
  a.knock = door.open ? 0 : a.knock+dt;
  if (a.knock<.4) return;
  a.stuck.set(door.name,90);
  a.knock = 0;
}
function recall(a: Crawler, doors: CabDoors, dt: number) {
  for (const [name,left] of a.stuck) {
    const door = doors.leaf(name);
    const seen = !door || door.open && levelOf(a.y)===door.deck && Math.hypot(door.x-a.x,door.z-a.z)<notice;
    if (seen || left<=dt) a.stuck.delete(name);
    else a.stuck.set(name,left-dt);
  }
}
export const inCab = (p: Point) => p.z < -7.5 && p.x > -3.5 && p.x < .5;

// Turn a crawling body to suit its surface, before its heading is applied.
// Pitch into the climb, then roll underneath the overhead slab.
export function crawlTilt(angle: number, x: number, wallTurn: number) {
  const corner = Math.max(0,angle-Math.PI/2);
  return new Matrix4().makeRotationX(corner-Math.min(angle,Math.PI/2))
    .multiply(new Matrix4().makeRotationZ(2*corner*Math.sign(x || 1)))
    .multiply(new Matrix4().makeRotationY(wallTurn));
}

type Clinging = { x: number; yaw: number; surface: number; wallTurn: number; pose?: Quaternion };
export function crawlPose(a: Clinging) {
  return a.pose?.clone() ?? new Quaternion().setFromRotationMatrix(
    new Matrix4().makeRotationY(a.yaw).multiply(crawlTilt(a.surface,a.x,a.wallTurn)));
}
const upright = (yaw: number) => new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw);
// Belly to the panel, head toward wherever it is going.
function facing(normal: Vector3, ahead: Vector3) {
  const z = ahead.clone().addScaledVector(normal,-ahead.dot(normal));
  if (z.lengthSq()<1e-6) return;
  z.normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(normal,z),normal,z));
}

// The deck a body is level with, wherever it clings.
function levelOf(y: number) {
  for (const deck of [3,2,1,0,-1]) if (y >= elevation(deck)-.15) return deck;
  return -2;
}
// A leap through the open air, to someone outside.
function leaps(a: Point & {y:number}, victim: DeckTarget, plan: Layout) {
  const floor = elevation(victim.deck ?? 0), rise = floor-a.y;
  return rise<=2.7 && rise>=-3.6 &&
    hullOf(plan).clear({x:a.x,y:a.y+.1,z:a.z},{x:victim.x,y:floor+.5,z:victim.z});
}
// Can it spring from here, on any surface, and land on this victim?
export function canPounce(a: Pick<Crawler,"x"|"y"|"z"|"search">, victim: DeckTarget, plan: Layout, doors?: CabDoors) {
  const dx = victim.x-a.x, dz = victim.z-a.z, span = Math.hypot(dx,dz);
  if (span > pounceRange) return false;
  const deck = victim.deck ?? 0, level = levelOf(a.y);
  const outside = !!a.search || exposed({deck:level,x:a.x,z:a.z});
  if (outside && exposed({deck,x:victim.x,z:victim.z})) {
    return leaps(a,victim,plan);
  }
  // Only the open air joins one level to another.
  if (level!==deck) return false;
  if (doors?.blocksSkitter(a,victim,.12,deck)) return false;
  // Furniture is safely below the leap. Walls are only open at a doorway.
  const steps = Math.ceil(span/.1);
  let before = {x:a.x,z:a.z}, out = outside, cab = !out && deck===0 && inCab(a);
  for (let i=1;i<=steps;i++) {
    const p = {deck,x:a.x+dx*i/steps,z:a.z+dz*i/steps};
    const nowOut = exposed(p), nowCab = !nowOut && deck===0 && inCab(p);
    if ((nowOut!==out || nowCab!==cab) && !definitionOf(plan).doors.some(d=>d.deck===deck &&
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

// Coil, then commit to where the target stands. It only catches someone it
// meets on the way, so moving clear makes it miss, player, crew or animal.
export type Pounce = {
  elapsed: number; from: {x:number;y:number;z:number}; to: {x:number;y:number;z:number;deck:number};
  tilt: number; pose: Quaternion; grab: boolean;
};
const coil = .4, flight = .42;
const face = .95, contact = .5; // It springs at someone's face, and has them as soon as they overlap.
function startPounce(a: Crawler, to: DeckTarget, grab: boolean) {
  const deck = to.deck ?? 0;
  a.pounce = { elapsed: grab ? 0 : coil, from: {x:a.x,y:a.y,z:a.z},
    to: {x:to.x,y:elevation(deck)+(grab ? to.spine ?? face : 0),z:to.z,deck}, tilt:a.surface, pose:crawlPose(a), grab };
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
      if (!a.search) a.pose = undefined;
      return;
    }
    p.to.x = target.x;
    p.to.z = target.z;
    // Square up to them while it crouches.
    const turn = facing(new Vector3(0,1,0).applyQuaternion(p.pose),new Vector3(p.to.x-a.x,p.to.y-a.y,p.to.z-a.z));
    if (turn) p.pose.rotateTowards(turn,10*dt);
    a.pose = p.pose.clone();
    if (a.grounded) a.yaw = Math.atan2(p.to.x-a.x,p.to.z-a.z);
  } else a.yaw = Math.atan2(p.to.x-p.from.x,p.to.z-p.from.z);
  p.elapsed += dt;
  const t = Math.min(1,Math.max(0,p.elapsed-coil)/flight);
  a.x = p.from.x+(p.to.x-p.from.x)*t;
  a.z = p.from.z+(p.to.z-p.from.z)*t;
  a.y = p.from.y+(p.to.y-p.from.y)*t+(p.from.y-p.to.y>1 ? .15 : .4)*4*t*(1-t);
  a.surface = p.tilt*(1-t);
  if (t) a.pose = p.pose.clone().slerp(upright(a.yaw),t);
  const caught = p.grab && t>0 && !!target && !target.guarded && (target.deck ?? 0)===p.to.deck &&
    Math.hypot(target.x-a.x,target.z-a.z)<contact && Math.abs(a.y-p.to.y)<contact &&
    canPounce(a,target,plan,doors);
  if (t<1 && !caught) return;
  const {deck} = p.to;
  Object.assign(a,{pounce:undefined,pose:undefined,deck,aboard:deck!==-2,climbing:false,search:undefined,transit:[],
    grounded:true,surface:0,wallTurn:0});
  if (a.aboard) a.waypoint = route({deck,x:a.x,z:a.z},{deck,x:a.x,z:a.z},true) ?? a.waypoint;
  if (caught) a.attacking = true;
  else {
    a.y = elevation(deck);
    a.stun = .8;
  }
}
// Returns true while busy attacking.
function strike(a: Crawler, target: DeckTarget | undefined, plan: Layout, doors?: CabDoors) {
  if (!target || target.guarded || a.waiting || !canPounce(a,target,plan,doors)) return false;
  startPounce(a,target,true);
  return true;
}

const cabEntry = (p: Panel) => p.door==="Port" || p.door==="Patio";
// The nearest spot on the same panel, short of its edges.
function within(panel: Panel, p: Vector3) {
  const [c,right,,up] = panel.corners, spot = panel.at.clone(), gap = p.clone().sub(panel.at);
  for (const end of [right,up]) {
    const along = end.clone().sub(c), half = along.length()/2;
    along.normalize();
    spot.addScaledVector(along,Math.max(-half,Math.min(half,gap.dot(along))));
  }
  return spot;
}

// The pane of the greenhouse roof right above someone, clear of the gangway on its
// ridge. A watcher lies still there and stares down at them.
function overhead(hull: Hull, reach: Float64Array, target: DeckTarget) {
  let best: Panel | undefined, gap = Infinity;
  for (const p of hull.panels) {
    if (p.deck!==2 || p.normal.y<.5 || !p.x || !isFinite(reach[p.id])) continue;
    const d = Math.hypot(p.at.x-target.x,p.at.z-target.z);
    if (d<gap) [best,gap] = [p,d];
  }
  return best;
}
const stir = 1.6; // It only moves once they are this far from under it.

// Whether a point lies on the panels around it.
export function footholds(search: Search, p: Vector3) {
  return [search.panel,...search.panel.links.map(l=>l.to)].some(q=>within(q,p).distanceTo(p)<.07);
}

// Climb outside independently of the stairs, then roll through an open door.
// Surface angle runs from zero on asphalt through pi/2 on steel to pi overhead.
// Out on the hull itself, a pose takes over.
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
        a.x = jump.startX + (x+side*1.8-jump.startX)*t;
        a.y = roadHeight + (1-t)*((jump.startY ?? roadHeight+3.4)-roadHeight+arc);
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
            jump.startX = a.x;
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
  // Out on a gangway, the patio or the roof, where the hull is the way to them.
  const prowling = !!target && exposed({deck:wanted,x:target.x,z:target.z});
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
    const hull = hullOf(plan);
    // Editor changes rebuild the hull under it.
    if (a.search?.hull!==hull) a.search = undefined;
    const at = () => new Vector3(a.x,a.y,a.z);
    let search = a.search!;
    if (!search) {
      const panel = hull.nearest(a);
      a.pose = crawlPose(a);
      search = a.search = { hull, panel, path:[{p:panel.at,n:panel.normal}], checked:new Set() };
    }
    a.surface = Math.PI/2;
    a.wallTurn = 0;
    a.tuck = 1;
    a.staring = false;
    function crawl(p: Vector3, normal: Vector3, head = p.clone().sub(at())) {
      const turn = facing(normal,head);
      if (turn) {
        a.pose!.rotateTowards(turn,10*dt);
        const ahead = new Vector3(0,0,1).applyQuaternion(a.pose!);
        if (Math.hypot(ahead.x,ahead.z)>.1) a.yaw = Math.atan2(ahead.x,ahead.z);
      }
      return toward(p.x,p.y,p.z);
    }
    a.deck = Math.max(-1,Math.min(2,levelOf(a.y)));
    doors?.sense({deck:a.deck,x:a.x,z:a.z},0,0,true);
    const leaf = (p: Panel): Leaf | undefined => doors?.leaves.find(d=>d.name===p.door);
    // Whether a doorway leads to the prey at all. Its door may still be shut.
    const useful = (p: Panel) => (p.deck===-1)===(wanted===-1) &&
      (p.deck!==0 || !separated || !target || cabEntry(p)===(wanted===0 && inCab(target)));
    const ajar = (p: Panel) => !doors || !!leaf(p)?.open;
    const {panel} = search;

    if (search.entering || search.leaving) {
      const door = leaf(panel);
      const roof = underside(panel.deck,panel.x), {x,z} = panel;
      const heading = Math.atan2(-panel.normal.x,-panel.normal.z);
      if (search.leaving) {
        const inside = (a.x-panel.at.x)*panel.normal.x+(a.z-panel.at.z)*panel.normal.z<=-panel.offset;
        if (door && a.stuck.has(door.name) && inside) {
          search.leaving = false;
          search.entering = true;
          return true;
        }
        doors?.sense({deck:panel.deck,x:a.x,z:a.z},panel.at.x-a.x,panel.at.z-a.z,true);
        const shut = doors?.leafBetween(a,panel.at,.18,panel.deck);
        if (shut) {
          pushAt(a,shut,dt);
          return true;
        }
        if (crawl(panel.at,panel.normal,new Vector3(0,1,0))) {
          search.leaving = false;
          search.checked.add(panel.door!);
        }
        return true;
      }
      const crossed = door && (a[door.axis]-door[door.axis])*panel.normal[door.axis]<=0;
      if ((!ajar(panel) || !useful(panel) || prowling) && !crossed) {
        search.entering = false;
        search.path = [{p:panel.at,n:panel.normal}];
        return true;
      }
      doors?.sense({deck:panel.deck,x:a.x,z:a.z},x-a.x,z-a.z,true);
      if (doors?.blocksSkitter(a,{x,z},.18,panel.deck)) return true;
      const gap = Math.hypot(x-a.x,roof-a.y,z-a.z);
      a.pose!.slerp(crawlPose({x,yaw:heading,surface:Math.PI,wallTurn:0}),gap ? Math.min(1,step/gap) : 1);
      a.yaw = heading;
      if (toward(x,roof,z)) Object.assign(a,{climbing:false,search:undefined,pose:undefined,surface:Math.PI,
        deck:panel.deck,waypoint:{deck:panel.deck,x,z}});
      return true;
    }

    a.barred = doors && !prowling ? (a.barred ?? 0)+dt : 0;
    if (search.path.length) {
      const {p,n} = search.path[0];
      if (crawl(p,n)) search.path.shift();
      return true;
    }
    // At rest on a panel. Look around, and decide where to go next.
    const reach = hull.distances(panel);
    function follow(goal: Panel) {
      const left = hull.distances(goal);
      // Any panel nearer the goal will do, so a swarm spreads out.
      const ways = panel.links.filter(l=>left[l.to.id]+l.length<left[panel.id]+.5 && left[l.to.id]<left[panel.id]);
      const way = ways[Math.floor(chance()*ways.length)];
      if (!way) return;
      search.panel = way.to;
      if (way.via) search.path.push({p:way.via,n:panel.normal});
      search.path.push({p:way.to.at,n:way.to.normal});
    }
    if ((a.barred ?? 0)>45) {
      // Nothing is open. Drop off the side, where it is a short way down.
      const ledges = hull.panels.filter(p=>!p.deck && p.normal.x && p.at.y<.95 && Math.abs(p.z)<=6 && isFinite(reach[p.id]));
      const ledge = ledges.reduce((best,p)=>reach[p.id]<reach[best.id] ? p : best,ledges[0]);
      if (ledge && ledge!==panel) follow(ledge);
      else {
        const run = {elapsed:0,startX:a.x,startY:a.y,run:0,rolling:true};
        Object.assign(a,{barred:0,retreat:7,aboard:false,climbing:false,search:undefined,pose:undefined,deck:0,leap:run});
      }
      return true;
    }
    if (prowling) {
      // Keep pace with someone outside.
      const spot = new Vector3(target!.x,elevation(wanted)+.5,target!.z);
      // Make for the closest place to leap from, if there is one.
      let goal: Panel | undefined, rest = spot;
      for (const p of hull.panels) {
        if (Math.hypot(p.at.x-spot.x,p.at.z-spot.z)>pounceRange+.7 || !(reach[p.id]<(goal ? reach[goal.id] : Infinity))) continue;
        const from = within(p,spot);
        if (Math.hypot(from.x-spot.x,from.z-spot.z)>=pounceRange || !leaps(from,target!,plan)) continue;
        goal = p;
        rest = from;
      }
      if (!goal) {
        goal = hull.nearest(spot);
        rest = within(goal,spot);
      }
      search.goal = undefined;
      if (goal!==panel && isFinite(reach[goal.id])) follow(goal);
      else if (goal===panel && rest.distanceTo(at())>.05) search.path.push({p:rest,n:panel.normal});
      return true;
    }
    const doorways = hull.doors.filter(p=>useful(p) && isFinite(reach[p.id]));
    const seen = doorways.filter(p=>ajar(p) && reach[p.id]<=notice)
      .reduce<Panel | undefined>((best,p)=>best && reach[best.id]<=reach[p.id] ? best : p,undefined);
    if (seen) {
      a.barred = 0;
      search.goal = seen;
      search.scouting = false;
      if (seen===panel) search.entering = true;
      else follow(seen);
      return true;
    }
    if (a.watches && target && wanted===2 && factoryBody(plan)) {
      const pane = overhead(hull,reach,target);
      const settled = panel.deck===2 && panel.normal.y>.5 && !!panel.x && Math.hypot(a.x-target.x,a.z-target.z)<stir;
      if (pane) {
        search.goal = undefined;
        a.staring = settled;
        if (settled) {
          // Only its head follows them.
          const turn = facing(panel.normal,new Vector3(target.x-a.x,elevation(wanted)-a.y,target.z-a.z));
          if (turn) a.pose!.rotateTowards(turn,1.2*dt);
        } else if (pane!==panel) follow(pane);
        return true;
      }
    }
    if (search.goal===panel) {
      // No way in here. An automatic door would have opened by now.
      if (panel.door) search.checked.add(panel.door);
      search.goal = undefined;
    }
    if (!search.goal) {
      let left = doorways.filter(p=>!search.checked.has(p.door!) && p!==panel);
      if (!left.length) {
        search.checked.clear();
        left = doorways.filter(p=>p!==panel);
      }
      // Try the doorways nearest the prey, with a look around in between.
      search.scouting = !left.length || !search.scouting && search.checked.size>0 && chance()<.5;
      const cost = (p: Panel) => reach[p.id]+(target ? Math.hypot(p.x-target.x,3*(p.deck-wanted),p.z-target.z) : 0);
      if (!search.scouting) search.goal = left.reduce((best,p)=>cost(p)<cost(best) ? p : best);
      else {
        const open = hull.panels.filter(p=>p!==panel && isFinite(reach[p.id]));
        search.goal = open[Math.floor(chance()*open.length)];
      }
    }
    if (search.goal) follow(search.goal);
    return true;
  }

  if (a.grounded && exposed(a)) {
    // Thrown off outside, with no ceiling to go back to.
    if (a.deck>=0) {
      const hull = hullOf(plan), panel = hull.nearest(a);
      a.climbing = true;
      a.pose = crawlPose(a);
      a.search = { hull, panel, path:[{p:panel.at,n:panel.normal}], checked:new Set() };
    } else startPounce(a,{deck:-2,x:a.x+side*1.5,z:a.z},false);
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
  // When the prey is outside, or shut off from here, leave through a door on
  // this deck and carry on along the hull.
  let goal = target;
  const inside = a.deck===0 && inCab(a);
  if (doors && target && (prowling || (a.deck===-1)!==(wanted===-1) ||
      (separated && a.deck===0 && inside!==(wanted===0 && inCab(target))))) {
    if (a.deck===0 && inside!==inCab(a.waypoint)) a.waypoint = {deck:0,x:0,z:inside?-8:-7};
    const exits = hullOf(plan).doors.filter(p=>p.deck===a.deck && (a.deck!==0 || cabEntry(p)===inside) && !a.stuck.has(p.door!));
    const exit = a.deck>0 && !prowling ? undefined : exits.reduce<Panel | undefined>((best,p)=>
      best && Math.hypot(best.x-a.x,best.z-a.z)<=Math.hypot(p.x-a.x,p.z-a.z) ? best : p,undefined);
    if (exit && a.x===exit.x && a.z===exit.z) {
      a.pose = crawlPose(a);
      a.climbing = true;
      a.search = { hull:hullOf(plan), panel:exit, path:[], checked:new Set(), leaving:true };
      return true;
    }
    if (exit) goal = {deck:a.deck,x:exit.x,z:exit.z};
    else if (a.deck>0) goal = {deck:0,x:0,z:-7};
    else {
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
