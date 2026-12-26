import { by, chance, stream } from "./chance.ts";
import { express, hold, reel, swingSeconds } from "./march.ts";
import { clearFlight, type Eagle, type Eagles } from "./birds.ts";
import { everyEnemy, groupSize, type EnemyKind } from "./enemySettings.ts";
import type { Strike } from "./severe.ts";
import { elevation, personHeight, rise } from "./model.ts";
import { factoryBody, fitsFloor, isVan, type Structure, type Layout, type Position } from "./ship.ts";
import { reachUp, vulnerable } from "./struggle.ts";
import { isAnimal, type Clasp } from "./holds.ts";
import type { PlayerId } from "./player.ts";
import { climb, canPounce, type Leap, type Pounce, type DeckTarget, type WallPoint, type Search } from "./skitter.ts";
import { queued, spread, stepOff, stepOn } from "./spacing.ts";
import { exposed, windStep, windThreshold } from "./exposure.ts";
import { wind, touchdown, projectile, obstacle, seized, type Flight, type Storm } from "./tornadoPhysics.ts";
import type { CabDoors } from "./doors.ts";
import { underTire, type Tire } from "./tires.ts";
import { definitionOf } from "./definitions.ts";
import {
  footRange,
  hearingRange,
  nearbyTarget,
  quietRange,
  encounter,
  type Encounter,
  type Point,
} from "./roaming.ts";
import type { Ground } from "./ground.ts";
import type { GroundTracks } from "./groundTracks.ts";
import type { Deposit } from "./snow.ts";
import { localSnow } from "./walkSnow.ts";
import { ladderFoot, ladderTop, midpoint, roadHeight } from "./exterior.ts";
import { approach, navigation } from "./zombieNavigation.ts";
import { carry, edge, gather, ground as footing, home, join, leave, level, lost, mostHerds, parting, ring, strayed, survey, walk, where, type Footing, type Herd } from "./herd.ts";
import { ease, gaitOf, impact, pace as paces, prone } from "./gait.ts";
import { loose, pickUp, reach, seek, settle } from "./carry.ts";
import { heap, topple, type Breach } from "./pile.ts";
import { notice, provoke, rally, rallyRange, rallySeconds, sprintSpeed, step as stepSprint, type Runner, type Sprint } from "./sprint.ts";
import * as T from "three";
import { Trails } from "./trail.ts";
import { blood, shape, spots } from "./bodies.ts";
import type { Emit } from "./events.ts";

export const ground = -4.42;
export const shirts = [0x78342e, 0x364956, 0x946636, 0x454632, 0x684259];
export const skin = [0x94ab72, 0x738c79, 0xb1ad82];
const vector = T.Vector3;

// The body below is drawn 1.93 units tall, then scaled to match people.
export const zombieScale = personHeight / 1.93;
const skitterHits = 0.4;
const shoveDrag = 6; // Per second. A shove covers its speed divided by this.
const shoveCone = Math.cos(35 * Math.PI / 180);
export const capacity = 420;
const fixated = () => 10 + chance() * 6; // Seconds that one sticks to whoever it has picked.
const watchers = .4; // This share of skitters watch.
// Beyond this, nobody is close enough to matter to a zombie by its next thought.
const remote = 45, thoughts = 12; // Units, and ticks from one thought to the next.
// Where each part of a body is, worked out only when someone asks. All bodies share
// this. A getter on each would make every one a different kind of object, and slow.
const body = {
  get centers(): T.Vector3[] {
    const a = this as unknown as Zombie;
    if (a.moved) {
      a.moved = false;
      shape(a, { joint: (part, x, y, z) => { a.parts[part].set(x, y, z); } });
    }
    return a.parts;
  },
};
function spawn(i: number, group: Encounter, plan: Layout, id = 0) {
  const skitter = !!group.skitter;
  const angle = i * 2.399963;
  const radius = 0.85 * Math.sqrt(i);
  return {
    __proto__: body,
    ...approach(
      group.x + Math.sin(angle) * radius,
      group.z + Math.cos(angle) * radius,
      group.heading,
    ),
    id, // Tells it from the others for as long as the world runs.
    skitter,
    rise: 0, // How far the ground here is above the vehicle's own level patch.
    storey: 0, // Which floor of a building it has climbed to.
    size: skitter ? 1 : zombieScale, // Zombies only. Skitters have one fixed size.
    grabbed: false,
    // The crew member or animal being hunted or held. Undefined means a player.
    prey: undefined as Position | undefined,
    mark: undefined as PlayerId | undefined, // Which player, when there is no prey.
    fixation: 0, // Seconds before it will consider anyone else.
    watches: false, // Would sooner stare at them through the glass than look for a way in.
    clasp: undefined as Clasp | undefined,
    grounded: false,
    stun: 0,
    // Velocity from a shotgun blast, while stunned by it.
    shoved: undefined as Point | undefined,
    deck: 0,
    layout: plan,
    transit: [] as WallPoint[],
    surface: 0,
    search: undefined as Search | undefined,
    wallTurn: 0,
    tuck: 0,
    leap: undefined as Leap | undefined,
    pounce: undefined as Pounce | undefined,
    waiting: false,
    pose: undefined as T.Quaternion | undefined,
    spread: undefined as T.Vector3 | undefined,
    stuck: new Map<string, number>(),
    knock: 0,
    hop: 0,
    cycle: 0,
    speed: 1.2 * (0.65 + chance() * 1.55),
    sprint: undefined as Sprint | undefined,
    cue: undefined as Runner["cue"],
    rest: 0,
    scream: 0,
    lean: 0,
    pivot: 1.12,
    hunch: 0,
    maul: 0,
    // Running free across a deck, off the floor graph.
    stray: false,
    club: undefined as unknown,
    carrier: undefined as unknown,
    fetch: undefined as unknown,
    patience: 0,
    swing: 0,
    hoist: 0,
    gather: undefined as Breach | undefined,
    idle: 0,
    eager: 0,
    under: undefined as unknown,
    riders: 0,
    offX: 0,
    offZ: 0,
    mount: undefined as { t: number; x: number; y: number; z: number; leap?: number } | undefined,
    haul: undefined as { t: number; x: number; y: number; z: number; leap?: number } | undefined,
    sprawl: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    brace: 0,
    scramble: 0,
    strike: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    phase: chance() * 6,
    flight: undefined as Flight | undefined,
    wounded: false,
    fall: 0,
    missing: 0,
    crushed: 0,

    // By number, so that everyone who knows it draws it the same.
    shirt: shirts[id % shirts.length],
    face: skin[id % skin.length],
    parts: Array.from({ length: skitter ? 10 : 6 }, () => new vector()), // See `centers`.
    moved: false, // Since those were last worked out.
    // Far from anyone, it walks on as it was and only thinks now and then.
    coasting: false,
    coast: 0, // Seconds since it last thought.
    beat: 0, // How fast its phase advances.
  };
}
// One with no mind of its own, for showing an enemy that lives on a server.
export const puppet = (id: number, plan: Layout, skitter = true) => spawn(0, { x: 0, z: 0, heading: 0, count: 1, skitter }, plan, id) as unknown as Zombie;
export type Zombie = Omit<ReturnType<typeof spawn>, "club" | "carrier" | "fetch" | "under" | "__proto__"> & { readonly centers: T.Vector3[]; club?: Zombie; carrier?: Zombie; fetch?: Zombie; under?: Zombie };
// A player the horde can go after. Leave out anyone on the stairs.
// `storey` and `rise` say how far up a building someone on foot is.
export type Hunted = DeckTarget & { readonly id: PlayerId; deck: number; storey?: number; rise?: number };

// One swing of a club landing: on a player, on whoever is named, or on the truck.
export type Blow = { attacker: Zombie; victim?: Position | PlayerId };
export type Missile = ReturnType<typeof projectile> & { rock?: boolean };
export type Horde = ReturnType<typeof horde>;
export function horde(
  structure: Structure,
  initial?: Encounter[],
  onShot?: (source?: {x:number,z:number})=>void,
  eagles?: Eagles,
  settings = everyEnemy(),
  emit: Emit = () => {},
  // With a seed, they do the same every time as long as the same happens around them.
  // A thrifty one lets those far from everyone think less often.
  // A strained one takes no newcomers.
  // `herds` is how many more zombies there can be, each only a place in a herd until
  // someone is near. See `herd.ts`. With none, every zombie is its own from the start.
  { seed, most = capacity, thrifty = false, strained = () => false, herds: throng = 0 }:
    { seed?: number; most?: number; thrifty?: boolean; strained?: () => boolean; herds?: number } = {},
) {
  const luck = seed === undefined ? undefined : stream(seed);
  const nav = navigation(structure);
  let tires = definitionOf(structure.plan).tires;
  const crowd: Zombie[] = [];
  const trails = new Trails();
  let born = 0;
  const pile = heap<Zombie>({ claim: (a, at) => nav.claim(a as Zombie, at), land: (a, at) => nav.land(a as Zombie, at) });
  let enemies = true;
  const active = (kind: EnemyKind) => enemies && settings[kind].enabled;
  const kindOf = (a: { skitter?: boolean }) => a.skitter ? "skitters" : "zombies";
  const bands: Herd[] = [];
  const herded = () => bands.reduce((n, h) => n + h.left, 0);
  // Zombies come as a herd, standing off so that its near edge is where a group would be.
  function muster(group: Encounter) {
    const count = bands.length < mostHerds ? Math.min(group.count, throng - herded()) : 0;
    if (count <= 0) return 0;
    const h = gather(group, group.heading, born + 1, count, zombieScale), out = h.radius / Math.max(1, Math.hypot(group.x, group.z));
    h.x += group.x * out;
    h.z += group.z * out;
    bands.push(h);
    born += count;
    return count;
  }
  function spawnGroup(group: Encounter) {
    if (!active(kindOf(group)) || strained()) return 0;
    if (throng && !group.skitter) return muster(group);
    const count = Math.max(0, Math.min(group.count, most - crowd.length));
    for (let i = 0; i < count; i++) crowd.push(spawn(i, group, structure.plan, ++born) as unknown as Zombie);
    return count;
  }
  function spawnKind(kind: EnemyKind, near = true, driving = false) {
    if (kind === "eagles") return eagles?.spawn() ?? 0;
    return spawnGroup(encounter(groupSize(settings[kind].size), near, driving, kind === "skitters"));
  }
  by(luck, () => {
    if (initial) for (const group of initial) spawnGroup(group);
    else for (let i = 1 + Math.floor(chance() * 3); i > 0; i--) spawnKind("zombies", false);
  });
  // Skitters are the greater threat, so their groups arrive less often.
  const interval = { zombies: () => 10 + chance() * 15, skitters: () => 40 + chance() * 40 };
  const herds = ["zombies", "skitters"] as const;
  const nextSpawn = by(luck, () => ({ zombies: interval.zombies(), skitters: interval.skitters() }));
  const present = { zombies: active("zombies"), skitters: active("skitters") };
  function refresh() {
    for (const kind of herds) {
      const on = active(kind);
      if (on === present[kind]) continue;
      present[kind] = on;
      if (on) {
        nextSpawn[kind] = 10 + chance() * 15;
        if (kind === "zombies") spawnKind(kind, false);
      } else {
        for (let i = crowd.length - 1; i >= 0; i--)
          if (kindOf(crowd[i]) === kind) {
            nav.release(crowd[i]);
            crowd.splice(i, 1);
          }
        if (kind === "zombies") bands.length = 0;
      }
    }
    eagles?.setEnabled(active("eagles"));
  }

  const blows: Blow[] = [];
  let kills = 0,
    feedback = "",
    timer = 0;
  let shotAge = Infinity;
  const downward = new vector(0, -1, 0);
  function kill(a: Zombie, message: string) {
    kills++;
    a.flight = undefined;
    // Bodies in a heap lie there long enough to be climbed.
    a.delay = (2 + chance() * 3) * (a.gather ? 5 : 1);
    a.attacking = false;
    a.strike = 0;
    nav.release(a);
    feedback = message;
    timer = 0.6;
  }

  // A spray of blood, limbs or splinters, for the view to scatter.
  function burst(at: T.Vector3, dir: T.Vector3, count: number, size?: T.Vector3, color = blood, limb = !!size) {
    emit({ is: "burst", at: at.clone(), dir: dir.clone(), count, size, color, limb });
  }
  // Note that the parts of a body are elsewhere now, for shots to hit, and let the wheels
  // destroy whatever they roll over.
  function measure(a: Zombie, scroll: number) {
    a.moved = true;
    if (!scroll || Math.abs(a.x) >= 7 || Math.abs(a.z) >= 10 + Math.abs(scroll) || (a.skitter && a.delay)) return;
    const { centers } = a;
    shape(a, {
      joint: (part, x, y, z) => { centers[part].set(x, y, z); },
      crush: (part, at) => (!a.skitter || !a.delay) && underTire(tires, at.elements, scroll) && crush(a, part),
    });
  }
  function crush(a: Zombie, part: number) {
    if (a.skitter) {
      burst(a.centers[part], downward, 8);
      if (part < 2) kill(a, "RUN OVER");
      else a.missing |= 1 << part;
      return true;
    }
    a.crushed |= 1 << part;
    a.missing |= 1 << part;
    burst(a.centers[part], downward, 8);
    if (part === 1 && !a.delay) kill(a, "RUN OVER");
    else {
      const away = (t: Tire) => Math.hypot(t.x - a.x, t.z - a.z);
      const tire = tires.reduce((near, t) => away(t) < away(near) ? t : near);
      provoke(a.carrier ?? a, tire.x - a.x, tire.z - a.z);
    }
    return true;
  }
  const zombieLimb = (a: Zombie) => new vector(0.2, 0.82, 0.22).multiplyScalar(a.size);
  const missiles: Missile[] = [];
  function groundStrike(event: Strike, distance: number) {
    if (event.target !== "Ground") return;
    // Use the true endpoint, never the bolt renderer's horizon projection.
    const x = event.x/1.8, z = distance-event.y/1.8;
    if (Math.hypot(x,z)>240/1.8) return;
    lightningBlast(x,z);
  }

  function lightningBlast(x:number,z:number,direct?:Zombie) {
    emit({ is: "erupt", x, z });
    rouse(x, z, 6);
    for (let i=0; i<32 && missiles.length<96; i++) {
      const angle = i*Math.PI/16, speed = 13+chance()*6;
      missiles.push({
        p:new vector(x,roadHeight+.24,z),
        v:new vector(speed*Math.cos(angle),3.8+chance()*2,speed*Math.sin(angle)),
        angle, color:i%2 ? 0x785638 : 0x51453c, rock:true,
      });
    }
    for (const a of crowd) {
      if (a.delay || a.aboard || a.grabbed) continue;
      const dx = a.x-x, dz = a.z-z;
      const r = a===direct ? 0 : Math.hypot(dx,dz,a.y-roadHeight);
      if (r>=6) continue;
      const angle = dx || dz ? Math.atan2(dz,dx) : chance()*Math.PI*2;
      const dir = new vector(Math.cos(angle),.8,Math.sin(angle));
      nav.release(a);
      a.stun = 0;
      a.shoved = undefined;
      a.pounce = undefined;
      a.attacking = false;
      a.flight = {lightning:r<2.5 ? "fatal" : "survive", age:0, angle, radius:r,
        velocity:dir.clone().multiplyScalar(12-1.35*r)};
      a.wounded = true;
      if (r>=2.5) provoke(a,-dx,-dz);
      burst(a.centers[0],dir,10);
      const limbs = a.centers.map((_,i)=>i).filter(i=>i>=2 && !(a.missing & (1<<i)));
      for (let n=r<2.5 ? 3 : r<4.5 ? 1 : 0; n && limbs.length; n--) {
        const [part] = limbs.splice(Math.floor(chance()*limbs.length),1);
        a.missing |= 1<<part;
        burst(a.centers[part],dir,1,a.skitter ? new vector(.05,.2,.05) : zombieLimb(a),
          a.skitter ? 0x292332 : part>=4 ? 0x292833 : a.face);
      }
    }
  }
  let launch = 0, angle = 0;
  let turn = 0, last = 0; // Ticks so far, and how long the last one was.
  // Walking along the road with nothing else on its mind.
  const placid = (a: Zombie) => !a.skitter && !a.delay && !a.aboard && !a.climbing && !a.missing && !a.stun && !a.sprint && !a.cue && !a.rest &&
    !a.carrier && !a.grabbed && !a.flight && !a.club && !a.fetch && !a.patience && !a.attacking &&
    !a.gather && !a.under && !a.riders && !a.mount && !a.haul && !a.sprawl && !a.fall && a.y === roadHeight;
  function throwDebris(dt: number, scroll: number, storm: Storm, core: ReturnType<typeof touchdown>) {
    if (core && Math.hypot(core.x,core.z) < 110) {
      launch += dt * 16 * core.power;
      while (launch >= 1) {
        launch--;
        angle += 2.399963;
        if (missiles.length < 64) missiles.push(projectile(core, angle, chance()));
      }
    }
    for (let i = missiles.length-1; i >= 0; i--) {
      const m = missiles[i], {p,v} = m;
      // Resolve thin barriers even at driving speed.
      const steps = Math.max(1, Math.ceil((Math.abs(scroll)+dt*(v.length()+15*dt))/.18));
      let struck = false;
      for (let j=1; j<=steps; j++) {
        v.y -= 15*dt/steps;
        p.addScaledVector(v,dt/steps);
        p.z += scroll/steps;
        const surface = obstacle(p,storm,tires);
        if (surface) {
          if (surface === "vehicle") storm.impact(p.x);
          burst(p,v.normalize().negate(),6,new vector(.08,.09,.23),
            surface === "vehicle" ? 0xffc55c : m.color,false);
          struck = true;
          break;
        }
        if (p.y < roadHeight + 2.5) rouse(p.x, p.z, .8);
        const victim = crowd.find(a => !a.delay && !a.aboard &&
          !(m.rock && a.flight?.lightning) &&
          Math.abs(a.x-p.x)<.55 && Math.abs(a.z-p.z)<.55 &&
          p.y>a.y && p.y<a.y+(a.skitter ? .36 : a.size*(a.fall ? .72 : 2.1)));
        if (victim) {
          burst(p,v.normalize(),10);
          kill(victim,"FLYING DEBRIS");
          struck = true;
          break;
        }
      }
      if (struck) missiles.splice(i,1);
      else m.angle += dt*9;
    }
  }

  // Navigation and tire sweeps already apply the longitudinal scroll. Apply
  // the remaining translation and rotation before building the neighbor grid.
  function moveGround(motion:T.Matrix4, scroll:number) {
    const m=motion.elements;
    const yaw=Math.atan2(m[8],m[0]);
    const rotation=new T.Matrix3().setFromMatrix4(motion);
    for (const a of crowd) {
      if (a.aboard || a.grabbed || a.climbing) continue;
      const {x,z,driftX,driftZ,dx,dz}=a;
      a.x=m[0]*x+m[8]*z+m[12];
      a.z=m[2]*x+m[10]*z+m[14]-scroll;
      a.yaw+=yaw;
      a.heading+=yaw;
      if (a.sprint) a.sprint.heading+=yaw;
      a.driftX=m[0]*driftX+m[8]*driftZ;
      a.driftZ=m[2]*driftX+m[10]*driftZ;
      a.dx=m[0]*dx+m[8]*dz;
      a.dz=m[2]*dx+m[10]*dz;
      if (a.flight) {
        a.flight.velocity.applyMatrix3(rotation);
        a.flight.angle-=yaw;
      }
    }
    for (const m of missiles) {
      m.p.applyMatrix4(motion);
      m.p.z-=scroll;
      m.v.applyMatrix3(rotation);
    }
  }

  function step(
    dt: number,
    scroll: number,
    lowered = true,
    tracks?: GroundTracks,
    snow?: Deposit[],
    stats?: { snowPhysicsMs: number },
    players: readonly Hunted[] = [],
    speedNow = dt ? scroll / dt : 0,
    doors?: CabDoors,
    storm?: Storm,
    motion?: T.Matrix4,
    crew: Position[] = [],
    obstructed?: (x: number, z: number) => boolean,
    terrain?: Pick<Ground, "pace" | "toward" | "rise" | "site"> & Partial<Footing>,
  ) {
    tires = definitionOf(structure.plan).tires;
    if (motion) moveGround(motion,scroll);
    for (const h of bands) carry(h, scroll, motion);
    shotAge += dt;
    const range = hearingRange(speedNow, shotAge);
    for (const kind of herds) {
      if (!present[kind]) continue;
      nextSpawn[kind] -= dt + Math.abs(scroll) / 6;
      if (nextSpawn[kind] > 0) continue;
      spawnKind(kind, false, scroll > 0);
      nextSpawn[kind] = interval[kind]();
    }
    const core = touchdown(storm);
    const gust = storm?.gust;
    const windy = gust && Math.hypot(gust.east,gust.forward)>windThreshold;
    // Hunt whoever is closest to reach, and stay fixated on them for a while.
    // Zombies aboard keep to the cockpit deck and the open level below it.
    const afoot = players.filter(p => p.deck === -2), within = players.filter(p => p.deck !== -2);
    const closest = (a: Zombie, from: readonly Hunted[]) => from.length < 2 ? from[0] : from.reduce((p, q) =>
      Math.hypot(q.x - a.x, q.z - a.z) < Math.hypot(p.x - a.x, p.z - a.z) ? q : p);
    const walks = (p?: { deck?: number }) => (p?.deck ?? 0) === 0 || p?.deck === -1;
    function quarry(a: Zombie): DeckTarget | undefined {
      const old = a.prey;
      a.prey = undefined;
      const walkers = a.skitter ? within : within.filter(walks);
      const outside = !a.aboard && !a.climbing;
      if (outside || (!crew.length && walkers.length < 2)) {
        const walker = closest(a, walkers);
        a.mark = walker?.id;
        a.fixation = outside ? 0 : Math.max(0, a.fixation-dt);
        return walker;
      }
      // Zombies want people first, then animals. The nearest comes first within each,
      // and anyone they cannot walk to comes last.
      const rank = (p: object, reachable: boolean) => a.skitter ? 0 : 1000 * (reachable || a.climbing ? Number(isAnimal(p)) : 2);
      const route = a.skitter ? nav.ceilingRoute : nav.deckRoute;
      function cost(p: DeckTarget) {
        const at = {deck:p.deck ?? 0,x:p.x,z:p.z};
        const steps = a.climbing ? Infinity : route.steps(a.waypoint,at);
        // Outside, or off the floor graph, fall back on the direct distance.
        return rank(p, Number.isFinite(steps)) + (Number.isFinite(steps) ? steps
          : a.climbing ? Math.hypot(p.x-a.x,p.z-a.z)+6*Math.abs(elevation(at.deck)-a.y)/rise
          : 40+Math.hypot(p.x-a.x,p.z-a.z)+6*Math.abs(at.deck-a.deck));
      }
      // Stick with them, whoever else comes closer, unless they are out of reach for now.
      a.fixation = Math.max(0, a.fixation-dt);
      if (a.fixation) {
        const can = (p: DeckTarget) => a.skitter || (walks(p) && Number.isFinite(route.steps(a.waypoint,{deck:p.deck ?? 0,x:p.x,z:p.z})));
        if (old && crew.includes(old) && can(old)) return a.prey = old;
        const same = old ? undefined : walkers.find(p => p.id===a.mark && !p.guarded && can(p));
        if (same) return same;
        a.fixation = 0;
      }
      // Among players, anyone in the open comes before someone out of reach for now.
      let walker: Hunted | undefined, best = Infinity;
      for (const p of walkers) {
        // A skitter has no use for someone it cannot catch for now.
        const c = cost(p)+(a.skitter && p.guarded ? 20 : 0);
        const open = Number(!!walker?.guarded)-Number(!!p.guarded);
        if (walker && (open<0 || (!open && c>=best))) continue;
        best = c;
        walker = p;
      }
      a.mark = walker?.id;
      for (const p of crew) {
        if (!a.skitter && !walks(p)) continue;
        const c = cost(p);
        if (c<best) {
          best = c;
          a.prey = p;
        }
      }
      return a.prey ?? walker;
    }
    const parked = !scroll && !speedNow && !isVan(structure.plan);
    pile.begin(crowd, parked, dt, factoryBody(structure.plan));
    turn++;
    // Only wanderers and those a long way off, with nothing else on their minds.
    const far = (a: Zombie) => placid(a) &&
      Math.hypot(a.x, a.z) > remote && !afoot.some((p) => Math.hypot(p.x - a.x, p.z - a.z) < remote);
    const calm = thrifty && !core && !windy && dt > 0 && last > 0;
    for (const a of crowd) a.coasting = calm && (turn + a.id) % thoughts !== 0 && far(a);
    nav.begin(crowd.filter((a) => !a.carrier && !a.under && !a.sprawl));
    rally(crowd, dt);
    blows.length = 0;
    settle(crowd);
    const lying = loose(crowd);
    // Is there anything to attack close enough to turn a sprinter aside?
    function finds(a: Zombie, player?: Hunted, target?: DeckTarget) {
      if (a.aboard) return !!target && Number.isFinite(nav.deckRoute.steps(nearest(a), { deck: target.deck ?? 0, x: target.x, z: target.z }));
      const near = player && Math.hypot(player.x - a.x, player.z - a.z) <= (a.sprint!.found ? footRange : notice);
      return !!nearbyTarget(a.x, a.z + scroll, near ? player : undefined, quietRange);
    }
    const nearest = (a: Zombie) => nav.deckRoute(a.waypoint, a, true) ?? a.waypoint;
    timer -= dt;
    for (let i = crowd.length - 1; i >= 0; i--) {
      const a = crowd[i];
      a.dy=0;
      if (a.delay > 0) {
        a.delay -= dt;
        if (a.delay <= 0) crowd.splice(i, 1);
        else {
          if (!a.aboard) a.z += scroll;
          a.y = Math.max(a.aboard && !a.search ? elevation(a.deck) : pile.settle(a, ground, dt), a.y - 7 * dt);
          a.fall = Math.min(1, a.fall + dt * 3);
          measure(a, scroll);
        }
        continue;
      }
      if (a.coasting) {
        const k = dt / last, x = a.x + a.dx * k, z = a.z + a.dz * k + scroll;
        a.z += scroll;
        const on = terrain ? terrain.pace(a, { x, z }, .25, a.storey) : 0;
        if (on !== undefined) [a.x, a.z, a.storey] = [x, z, on];
        a.dx *= k;
        a.dz *= k;
        a.phase += a.beat * dt;
        a.coast += dt;
        continue;
      }
      // All the time that has passed since it last thought.
      const span = dt + a.coast;
      a.coast = 0;
      if (!a.skitter && !a.carrier) ease(a, span);
      if (a.carrier) {
        a.attacking = false;
        a.dx = a.dz = 0;
        a.phase += dt * 9;
        continue;
      }
      if (a.grabbed) {
        a.spread = undefined;
        a.stray = true;
        if (!a.aboard && !a.skitter) a.z += scroll;
        continue;
      }
      if ((core || a.flight) && (!a.aboard || a.search || exposed(a))) {
        const shift = a.aboard || a.climbing ? 0 : scroll;
        a.z += shift;
        const state = wind(a, core, dt, a.aboard || a.climbing);
        if (state) {
          a.aboard = false;
          a.search = undefined;
          a.stun = 0;
          a.shoved = undefined;
          a.leap = a.pounce = a.pose = a.spread = undefined;
          a.stuck.clear();
          a.knock = 0;
          a.hop = 0;
          nav.release(a);
          a.attacking = false;
          a.strike = a.dx = a.dz = 0;
          a.phase += dt*9;
          if (state === "landed") {
            const outcome = a.flight?.lightning;
            if (outcome === "survive") a.flight = undefined;
            else {
              kill(a,outcome ? "LIGHTNING" : "TORNADO");
              a.fall = 1;
            }
            burst(new vector(a.x,a.y+.3,a.z),downward,12);
          }
          continue;
        }
        a.z -= shift;
      }
      if (a.stun > 0) {
        if (!a.aboard && !a.climbing) a.z += scroll;
        a.stun = Math.max(0,a.stun-dt);
        if (a.shoved) {
          const {deck} = a;
          nav.shove(a,a.shoved.x*dt,a.shoved.z*dt,deck,scroll,lowered,doors,obstructed);
          a.shoved.x *= Math.exp(-shoveDrag*dt);
          a.shoved.z *= Math.exp(-shoveDrag*dt);
          // Reel back from it.
          if (!a.skitter) reel(a, dt);
          else if (a.aboard) a.waypoint = nav.ceilingRoute({deck,x:Math.round(a.x),z:Math.round(a.z)},{deck,x:a.x,z:a.z},true) ?? a.waypoint;
          if (!a.stun) a.shoved = undefined;
        }
        a.y = Math.max(a.skitter || a.aboard ? elevation(a.deck) : a.climbing ? a.y : roadHeight,a.y-3*dt);
        a.phase += dt*15;
        a.dx = a.dz = 0;
        continue;
      }

      // Whoever is closest on the road, or the one it is already springing at there.
      const player = a.pounce?.to.deck === -2 ? afoot.find(p => p.id === a.mark) : closest(a, afoot);
      stepSprint(a, dt);
      stepOff(a);
      const gait = gaitOf(a.missing), crawling = !a.skitter && prone(gait);
      if (a.skitter) a.cycle = (a.cycle + dt) % 2.3;
      if (crawling) a.fall = Math.min(1, a.fall + dt * 3);
      const near = a.skitter || a.aboard ? undefined : nearbyTarget(a.x, a.z + scroll, player, range);
      const { x: fromX, z: fromZ } = a;
      if (pile.step(a, dt, scroll, !!near && near !== player, !lowered)) {
        a.dx = a.mount || a.haul ? a.x - fromX : 0;
        a.dz = a.mount || a.haul ? a.z - fromZ : 0;
        a.driftX = a.driftZ = 0;
        a.lean *= Math.exp(-8 * dt);
        a.strike += (Number(a.attacking) - a.strike) * (1 - Math.exp(-12 * dt));
        a.phase += dt * (a.mount || a.haul ? a.sprint ? 18 : 8 : a.attacking || a.sprawl ? 5 : 1.5);
        continue;
      }
      const rush = a.cycle < 0.58 || (a.cycle > 0.83 && a.cycle < 1.16);
      const speed = a.skitter
        ? (rush ? 6.8 : 0) * (a.missing ? 0.55 : 1)
        : (a.sprint ? sprintSpeed(a) : a.speed) * paces[gait] *
          // One arm, or none, only gets it along in heaves.
          (gait === "drag" || gait === "stump" ? 0.3 + 2.2 * Math.max(0, Math.sin(a.phase)) : 1);
      const x = a.x,
        z = a.z + (a.aboard ? 0 : scroll);
      const oldY = a.y;
      let via: { x: number; z: number } | undefined; // The next place on its way round the walls of a building.
      // Once it has picked someone to leap at, it sees it through.
      let target: DeckTarget | undefined = !a.pounce ? quarry(a) : !a.prey ? within.find(p => p.id === a.mark) : crew.includes(a.prey) ? a.prey : undefined;
      // Take anyone within reach before going after someone further away.
      if (a.skitter && !a.fixation && !a.pounce && !a.leap && !(target && !target.guarded && canPounce(a,target,structure.plan,doors))) {
        const other = within.find(p => p !== target && !p.guarded && canPounce(a,p,structure.plan,doors));
        const easy = other ? undefined : crew.find(p => canPounce(a,p,structure.plan,doors));
        if (other) {
          target = other;
          a.prey = undefined;
          a.mark = other.id;
        }
        if (easy) target = a.prey = easy;
      }
      if (!a.fixation && !a.pounce && target && !target.guarded && (a.aboard || a.climbing)) {
        a.fixation = fixated();
        a.watches = a.skitter && chance() < watchers;
      }
      a.waiting = a.skitter && !a.pounce && !!target && queued(crowd, a, target);
      const springing = !!a.pounce;
      const attached = a.skitter && climb(a,dt*speed*(1-0.45*a.tuck),scroll,player,range,target,nav.ceilingRoute,structure.plan,doors,dt);
      if (a.pounce && !springing && a.pounce.to.deck === -2) a.mark = player?.id;
      // Go for a limbless one lying nearby, unless there is someone right here to attack.
      const person = a.aboard ? target : player;
      if (!a.skitter && (lying.length || a.fetch || a.patience)) {
        if (person && Math.hypot(person.x - a.x, person.z - a.z) < 2.5) a.fetch = undefined;
        else seek(a, crowd, lying, dt, (b) => !a.aboard || Number.isFinite(nav.deckRoute.steps(nearest(a), nearest(b))));
      }
      const steps = a.atFoot || nav.onStairs(a);
      if (a.sprint && !steps) a.sprint.found = !!a.fetch || finds(a, player, target);
      // Until it finds something, a sprinter runs blindly the way it was hurt from.
      // One already on the steps climbs them first.
      const charging = !!a.sprint && !steps && !a.sprint.found;
      if (a.aboard && a.stray && !charging && !a.skitter) nav.rejoin(a);
      a.stray = charging;
      if (charging) {
        if (nav.charge(a, a.sprint!.heading, dt * speed, scroll, lowered, dt, doors, obstructed)) a.sprint = undefined;
      } else if (a.fetch) {
        const b = a.fetch;
        // Head for it as for a person on foot, ignoring the truck.
        nav.advance(a, dt * speed, scroll, false, true, dt, b, 0, b, doors);
        a.attacking = false;
        if (a.deck === b.deck && Math.hypot(a.x - b.x, a.z - b.z) < reach) {
          pickUp(a, b);
          lying.splice(lying.indexOf(b), 1);
          b.sprint = b.cue = undefined;
        }
      } else if (!attached) {
        // Get at someone indoors by way of the door. Aim well past it to keep up the pace.
        // One that has gone into a building with stairs keeps to the way out however far off they are.
        via = player && !a.aboard && (a.storey || Math.hypot(player.x - a.x, player.z - a.z) < footRange || terrain?.site(a)?.climbed)
          ? terrain?.toward(a, player, a.storey, player.storey) : undefined;
        const far = via && 2 / Math.max(.05, Math.hypot(via.x - a.x, via.z - a.z));
        nav.advance(
        a,
        dt * speed,
        scroll,
        lowered && !a.skitter,
        crawling,
        span,
        via && player ? { ...player, x: a.x + (via.x - a.x) * far!, z: a.z + (via.z - a.z) * far! } : player,
        range,
        walks(target) ? target : undefined,
        doors,
        );
      }
      // Slide along the walls of buildings, and go up and down their stairs.
      if (terrain && !a.aboard && !a.climbing && !a.flight) {
        const from = { x, z }, ways = [{ x: a.x, z: a.z }];
        // Where the crowd has pushed it into something, it keeps to its way instead.
        if (via) {
          const gap = Math.hypot(via.x - x, via.z - z), share = gap && Math.min(gap, dt * speed) / gap, tx = x + (via.x - x) * share, tz = z + (via.z - z) * share;
          ways.push({ x: tx, z: tz }, { x: tx, z }, { x, z: tz });
        }
        ways.push({ x: a.x, z }, { x, z: a.z }, from);
        for (const to of ways) {
          const on = to === from ? a.storey : terrain.pace(from, to, .25, a.storey);
          if (on === undefined) continue;
          [a.x, a.z, a.storey] = [to.x, to.z, on];
          break;
        }
        // Nobody is reached from the floor above or below.
        if (a.attacking && player && Math.abs((player.rise ?? 0) - a.rise) > reachUp && Math.hypot(player.x - a.x, player.z - a.z) < 1.5) a.attacking = false;
      }
      if (a.sprint?.found) a.sprint.heading = a.yaw;
      if (a.club) wield(a, player, target);
      if (a.skitter) {
        if (!attached) a.attacking = false; // Only a pounce can catch anyone.
        // Occasionally bound during a long rush, keeping the ground navigation intact.
        if (a.aboard || a.leap || a.pounce || a.attacking) a.hop = 0;
        else if (a.cycle<dt && speed && Math.hypot(a.x-x,a.z-z)>0 && chance()<.32) a.hop = .38;
        else a.hop = Math.max(0,a.hop-dt);
      }
      if (windy && !a.climbing && !a.aboard) {
        const pushed = windStep(a.x-x,a.z-z,dt,gust);
        a.x = x+pushed.dx;
        a.z = z+pushed.dz;
      }
      a.dy = a.y-oldY;
      a.dx = a.x - x;
      a.dz = a.z - z;
      stepOn(a);
      if (
        Math.hypot(a.x, a.z) > 125 &&
        (!player || Math.hypot(a.x - player.x, a.z - player.z) > 125)
      ) {
        crowd.splice(i, 1);
        continue;
      }
      express(a, span);
      const pace = a.aboard && !a.skitter ? Math.min(1, Math.hypot(a.dx, a.dz) / Math.max(1e-6, dt * speed)) : a.climbing || a.aboard ? 1 : Math.hypot(a.driftX, a.driftZ);
      // Bounds and swings cover more ground than steps.
      const beat = gait === "hound" ? 2.4 : gait === "hop" || gait === "hands" ? 3 : 4;
      const tempo = Math.max(crawling ? 3 : 1, Math.min(24, pace * (crawling ? (a.sprint ? 9 : 3) : beat * speed / a.size)));
      a.beat = tempo;
      a.phase += a.skitter
        ? Math.hypot(a.dx, a.dz, a.y-oldY) * 12
        : dt * (a.attacking ? 5 : tempo);
    }
    for (const a of crowd) if (a.club) hold(a, a.club, dt);
    // Swing at whoever it has reached, and note each blow that lands.
    function wield(a: Zombie, player?: Hunted, target?: DeckTarget) {
      const before = a.swing;
      if (a.attacking || a.swing) a.swing += dt / swingSeconds;
      if (before < impact && a.swing >= impact && a.attacking) {
        const on = a.aboard ? target : nearbyTarget(a.x, a.z, player, range) === player ? player : undefined;
        const close = on && (a.aboard ? (on.deck ?? 0) === a.deck : Math.abs((player?.rise ?? 0) - a.rise) <= reachUp) && Math.hypot(on.x - a.x, on.z - a.z) < 1.4;
        blows.push({ attacker: a, victim: close ? a.prey ?? (a.aboard ? a.mark : player?.id) : undefined });
        burst(a.club!.centers[1], downward, 5);
      }
      if (a.swing >= 1) a.swing = a.attacking ? a.swing - 1 : 0;
    }

    spread(crowd, dt, structure.plan, doors);

    if (
      tracks &&
      snow &&
      (snow.at(-1)!.mass || crowd.some((a) => a.atFoot || a.aboard))
    ) {
      const start = performance.now();
      for (const a of crowd) {
        const { dx, dz } = a;
        if (a.delay || a.carrier || (a.skitter && a.aboard) || (!dx && !dz)) continue;
        if (a.atFoot || a.aboard) {
          const deck = a.aboard
            ? a.deck
            : a.x < ladderFoot.x + 1
              ? -2
              : a.x < midpoint.x + 1
                ? -1
                : 0;
          localSnow(
            snow,
            { deck, x: a.x, z: a.z },
            Math.hypot(dx, dz) * 1.8,
            dx,
            dz,
          );
        } else if (a.y === roadHeight)
          tracks.step(a, dx, dz, prone(gaitOf(a.missing)));
      }
      if (stats) stats.snowPhysicsMs += performance.now() - start;
    }
    last = dt;
    if (storm) throwDebris(dt, scroll, storm, core);
    if (throng) drove(dt, afoot, range, terrain, core, windy ? gust : undefined);
    for (const a of crowd) {
      a.rise = terrain && !a.aboard && !a.climbing && !a.haul && !a.flight ? terrain.rise(a.x, a.z, a.storey) : 0;
      if (!a.delay) measure(a, scroll);
    }
  }

  const truck = { x: 0, z: 0 }, spot = { x: 0, z: 0 }, stood = { x: 0, z: 0 };
  // How near it is to the truck or to whoever is on foot, and which of them that is.
  // The truck comes first, and is as near as its hull.
  function nearestOf(at: Point, foci: readonly Point[]) {
    let by = foci[0], d = Math.hypot(Math.max(0, Math.abs(at.x) - 6), Math.max(0, -10.6 - at.z, at.z - 8));
    for (let i = 1; i < foci.length; i++) {
      const f = foci[i], r = Math.hypot(at.x - f.x, at.z - f.z);
      if (r < d) [by, d] = [f, r];
    }
    return { by, d };
  }
  // Whether it is within `reach` of any of them, or as near as makes no difference.
  function about(at: Point, foci: readonly Point[], reach: number) {
    const x = Math.max(0, Math.abs(at.x) - 6), z = Math.max(0, -10.6 - at.z, at.z - 8), r = (reach + 1e-6) ** 2;
    if (x * x + z * z < r) return true;
    for (let i = 1; i < foci.length; i++) if ((at.x - foci[i].x) ** 2 + (at.z - foci[i].z) ** 2 < r) return true;
    return false;
  }
  // One of a herd steps out of it, a zombie from here on.
  function single(h: Herd, i: number, at: Point) {
    const a = spawn(0, { ...at, heading: h.heading, count: 1 }, structure.plan, h.ids[i]) as unknown as Zombie;
    a.yaw = h.heading + h.sway[i];
    a.phase = h.phase + h.beat[i];
    a.speed = h.pace[i];
    a.driftX = Math.sin(h.heading) * h.moving;
    a.driftZ = Math.cos(h.heading) * h.moving;
    a.rise = footing(h, i);
    a.moved = true;
    leave(h, i);
    crowd.push(a);
    return a;
  }
  // However many are alive, there are never more bodies than the view can draw.
  const crammed = () => crowd.length >= 2 * most;
  // Whatever happens here happens to zombies, so whoever in a herd is this close is
  // one from now on, whether or not there was room.
  function rouse(x: number, z: number, radius: number) {
    spot.x = x;
    spot.z = z;
    for (const h of bands) {
      if (edge(h, spot) >= radius) continue;
      for (let i = 0; i < h.out.length && !crammed(); i++) {
        if (h.out[i]) continue;
        const at = where(h, i, stood);
        if (Math.hypot(at.x - x, at.z - z) < radius) single(h, i, at);
      }
    }
  }
  // And one goes back to being a place in a herd, if there is a herd for it.
  const herdable = (a: Zombie) => placid(a) && !a.wounded && !a.crushed && !a.atFoot && !a.scream;
  function fold(a: Zombie) {
    const h = home(bands, a, a.size);
    if (!h) return false;
    join(h, a);
    return lose(a);
  }
  function lose(a: Zombie) {
    nav.release(a);
    crowd.splice(crowd.indexOf(a), 1);
    return true;
  }
  // Left behind on the road, too hurt to be one of a herd again.
  const straggling = (a: Zombie) => !a.skitter && !a.aboard && !a.climbing && !a.grabbed && !a.carrier && !a.flight;
  // Herds notice what a zombie would, walk on, and give up whoever has come within
  // the ring. The nearest become their own first. When there is no room for more,
  // whoever of them is furthest off makes way: back into a herd if it has nothing on
  // its mind, and forgotten if it is a straggler beyond where they part. Failing
  // that the herd waits at the ring.
  function drove(dt: number, afoot: readonly Hunted[], range: number, terrain?: Pick<Ground, "rise"> & Partial<Footing>,
    core?: ReturnType<typeof touchdown>, gust?: NonNullable<Storm["gust"]>) {
    const foci: Point[] = [truck, ...afoot];
    // Each herd looks to what is solid around it, so that nobody stands in a wall.
    if (terrain?.onMap && terrain.solids) for (const h of bands) survey(h, terrain as Footing, dt);
    type Member = { h: Herd; i: number; d: number; by: Point; x: number; z: number };
    const waiting: Member[] = [], swept: Member[] = [];
    let alive = -1;
    const room = () => {
      if (alive < 0) alive = crowd.reduce((n, a) => n + Number(!a.delay), 0);
      return alive < most && !crammed();
    };
    // A scream sets off whoever is near it, in a herd or out of one, while there is room.
    for (const a of [...crowd]) {
      if (!a.sprint || a.delay || a.aboard || a.sprint.age >= rallySeconds - 2 * dt) continue;
      for (const h of bands) {
        if (edge(h, a) >= rallyRange) continue;
        for (let i = 0; i < h.out.length && room(); i++) {
          if (h.out[i]) continue;
          const at = where(h, i, stood), dx = at.x - a.x, dz = at.z - a.z;
          if (dx * dx + dz * dz > rallyRange * rallyRange) continue;
          single(h, i, at);
          alive++;
        }
      }
    }
    for (const h of bands) {
      // A funnel takes whoever it reaches. Those there is no room to see fly are gone.
      if (seized(core, h.x, h.z, h.radius))
        for (let i = 0; i < h.out.length; i++) {
          if (h.out[i]) continue;
          const at = where(h, i, spot);
          if (seized(core, at.x, at.z)) swept.push({ h, i, ...nearestOf(at, foci), x: at.x, z: at.z });
        }
      const walker = afoot.length < 2 ? afoot[0] : afoot.reduce((p, q) => edge(h, q) < edge(h, p) ? q : p);
      h.target = walker && edge(h, walker) <= footRange ? walker : edge(h, truck) <= range ? truck : undefined;
      h.held = undefined;
      if (!foci.some((f) => edge(h, f) < ring + (f === truck ? 13 : 0) + strayed(h))) continue;
      for (let i = 0; i < h.out.length; i++) {
        if (h.out[i]) continue;
        // Most of a herd is nowhere near the ring, and this is asked of all of it.
        if (!about(where(h, i, spot), foci, ring)) continue;
        const { by, d } = nearestOf(spot, foci);
        if (d < ring) waiting.push({ h, i, d, by, x: spot.x, z: spot.z });
      }
    }
    swept.sort((a, b) => a.d - b.d);
    for (const w of swept) {
      if (!room()) leave(w.h, w.i);
      else {
        single(w.h, w.i, w);
        alive++;
      }
    }
    waiting.sort((a, b) => a.d - b.d);
    // The dead take up no room, short of twice as many bodies as there may be zombies.
    let swaps = 4, open = true;
    for (const w of waiting) {
      if (w.h.out[w.i]) continue;
      if (open && !room()) {
        // Whoever is furthest out, if that is well beyond this one.
        let furthest: Zombie | undefined, beyond = w.d + 8;
        if (swaps-- > 0) for (const a of crowd) {
          if (a.delay) continue;
          const { d } = nearestOf(a, foci);
          if (d > beyond && (herdable(a) || d > parting && straggling(a))) [furthest, beyond] = [a, d];
        }
        open = !!furthest && (herdable(furthest) && fold(furthest) || beyond > parting && lose(furthest));
        if (open) alive--;
      }
      if (open) {
        single(w.h, w.i, w);
        alive++;
      } else w.h.held ??= w.by;
    }
    // Now and then, let go of whoever has wandered off with nothing on its mind.
    if (turn % 8 === 0) for (let i = crowd.length - 1; i >= 0; i--) {
      const a = crowd[i];
      if (herdable(a) && nearestOf(a, foci).d > parting) fold(a);
    }
    for (let i = bands.length - 1; i >= 0; i--) {
      const h = bands[i];
      if (!h.left || foci.every((f) => edge(h, f) > lost(h))) {
        bands.splice(i, 1);
        continue;
      }
      const { x, z } = h;
      walk(h, dt);
      // A gale holds a herd back or hurries it on, as it does a zombie.
      if (gust) {
        const pushed = windStep(h.x - x, h.z - z, dt, gust);
        h.x = x + pushed.dx;
        h.z = z + pushed.dz;
      }
      // A few herds each tick find how the ground lies under them.
      if (terrain && (turn + i) % 8 === 0) level(h, (x, z) => terrain.rise(x, z), 0.5);
    }
  }

  const ray = new T.Ray(),
    sphere = new T.Sphere(),
    point = new vector();
  const shift = new vector();
  function trace(ray: T.Ray, nearest: number, scale: number, ago: number) {
    let victim: Zombie | undefined,
      part = 0;
    for (const a of crowd) {
      if (a.delay > 0) continue;
      trails.back(a, ago, shift);
      // Nowhere near it, so there is no need to know where its parts are.
      if (ray.distanceSqToPoint(point.set(a.x, a.y + a.rise + 1, a.z).add(shift)) > 16 * scale * scale) continue;
      if (ray.distanceSqToPoint(point.addVectors(a.centers[0], shift)) > 1.8 * scale * scale + (scale > 1 ? 1 : 0)) continue;
      const centers = spots(a, scale);
      if (ray.distanceSqToPoint(point.addVectors(centers[0], shift)) > 1.8) continue;
      for (let j = 0; j < centers.length; j++) {
        if (a.missing & (1 << j)) continue;
        sphere.center.addVectors(centers[j], shift);
        sphere.radius = j === 0 ? 0.38 : j === 1 ? 0.28 : 0.235;
        sphere.radius *= a.skitter ? skitterHits : a.size * scale;
        if (!ray.intersectSphere(sphere, point)) continue;
        const d = point.distanceToSquared(ray.origin);
        if (d <= nearest) {
          nearest = d;
          victim = a;
          part = j;
        }
      }
    }
    return {victim, part, nearest};
  }
  function strikeEagle(eagle:Eagle,amount:number) {
    const down = eagle.damage(amount);
    if (down) kills++;
    feedback = down ? "EAGLE DOWN" : "EAGLE HIT";
    timer = .8;
    burst(eagle.p,ray.direction,8);
  }
  function strikeCrow(crow:Eagles["crows"][number]) {
    crow.gone = 40;
    if ("hp" in crow) {
      crow.hp = 0;
      kills++;
      feedback = "CROW DOWN";
      timer = .8;
    }
    burst(crow.p,ray.direction,4);
  }
  // The first few in a herd that a shot passes through are zombies by the time it
  // reaches them, so it lands on them as it would on any other.
  const foot = new vector(), crown = new vector(), along = new vector();
  function flush(ray: T.Ray, length: number, scale: number) {
    const close: { h: Herd; i: number; d: number; x: number; z: number }[] = [];
    for (const h of bands) {
      const tall = 2.1 * h.size * scale, wide = 0.65 * h.size * scale;
      const round = h.radius * (1 + Math.abs(h.slopeX) + Math.abs(h.slopeZ)) + tall;
      point.set(h.x, roadHeight + h.rise, h.z);
      if (point.distanceTo(ray.origin) > length + round || ray.distanceSqToPoint(point) > round * round) continue;
      for (let i = 0; i < h.out.length; i++) {
        if (h.out[i]) continue;
        const at = where(h, i, stood);
        foot.set(at.x, roadHeight + footing(h, i), at.z);
        if (ray.distanceSqToPoint(foot) > (tall + wide) ** 2) continue;
        crown.copy(foot).y += tall;
        if (ray.distanceSqToSegment(foot, crown, along) > wide * wide) continue;
        const d = along.distanceTo(ray.origin);
        if (d <= length + wide) close.push({ h, i, d, x: at.x, z: at.z });
      }
    }
    close.sort((a, b) => a.d - b.d);
    for (const c of close.slice(0, 3)) if (!crammed()) single(c.h, c.i, c);
  }
  // `scale` is how much larger than life the shooter sees zombies, and `ago` is how
  // many seconds behind they see everything.
  function hit(start: T.Vector3, end: T.Vector3, scale = 1, ago = 0) {
    ray.origin.copy(start);
    ray.direction.subVectors(end, start).normalize();
    if (bands.length) flush(ray, start.distanceTo(end), scale);
    const {victim, part, nearest} = trace(ray,start.distanceToSquared(end),scale,ago);
    let closest=nearest;
    let crow: Eagles["crows"][number] | undefined;
    let giant:Eagle | undefined;
    if (eagles) {
      for (const b of eagles.crows) {
        sphere.center.copy(b.p).add(trails.back(b,ago,shift));
        sphere.radius=.31;
        if (ray.intersectSphere(sphere,point) && start.distanceToSquared(point)<=closest && clearFlight(start,point)) {
          closest=start.distanceToSquared(point);
          crow=b;
        }
      }
      for (const eagle of eagles.live) {
        sphere.center.copy(eagle.p).add(trails.back(eagle,ago,shift));
        sphere.radius=.73;
        if (ray.intersectSphere(sphere,point) && start.distanceToSquared(point)<=closest && clearFlight(start,point)) {
          closest=start.distanceToSquared(point);
          giant=eagle;
        }
      }
    }
    // Only the part of the shot that was not stopped can scare an eagle.
    eagles?.disturb(new T.Line3(start,start.clone().addScaledVector(ray.direction,Math.sqrt(closest))));
    if (giant) {
      strikeEagle(giant,1);
      return true;
    }
    if (crow) {
      strikeCrow(crow);
      return true;
    }
    if (!victim) return false;
    const a = victim;
    const at = spots(a, scale)[part];
    burst(at, ray.direction, part === 1 ? 14 : 10);
    if (a.skitter && part >= 2) {
      a.missing |= 1 << part;
      feedback = "LEG OFF";
    } else if (a.skitter && part === 0 && a.wounded) {
      kill(a, "SKITTER DOWN");
    } else if (part === 1) {
      kill(a, "HEADSHOT");
    } else if (part >= 2) {
      a.missing |= 1 << part;
      burst(
        at,
        ray.direction,
        1,
        zombieLimb(a),
        part >= 4 ? 0x292833 : a.face,
      );
      feedback = part >= 4 ? "LEG OFF" : "ARM OFF";
    } else {
      a.wounded = true;
      feedback = "HIT";
    }
    provoke(a.carrier ?? a, -ray.direction.x, -ray.direction.z);
    timer = 0.6;
    return true;
  }
  // Past the crouch and on its way to someone.
  const airborne = (a: Zombie) => !!a.pounce && Math.hypot(a.x - a.pounce.from.x, a.z - a.pounce.from.z) > 0;
  // Knock back everyone in a short cone. Direction is a unit vector, and reach
  // is measured across the floor to the near side of a body.
  function shove(origin: T.Vector3, direction: T.Vector3, reach: number, clear: (p: T.Vector3) => boolean = () => true, scale = 1) {
    for (const a of crowd) {
      // Those clinging to the hull or in a tornado keep hold. Bodies and clubs stay where they are.
      if (a.delay || a.grabbed || a.carrier || a.flight || a.leap || (a.skitter && a.climbing && !airborne(a))) continue;
      const dx = a.x - origin.x, dz = a.z - origin.z, distance = Math.hypot(dx, dz);
      if (distance > reach + 0.2) continue;
      // Aiming at either the chest or the head will do.
      const centers = spots(a, scale);
      const facing = centers.slice(0, 2).some(c => {
        point.subVectors(c, origin);
        return Math.abs(point.y) < 1.5 && point.dot(direction) >= shoveCone * point.length();
      });
      if (!facing || !clear(centers[0])) continue;
      const flat = Math.hypot(direction.x, direction.z);
      const [ux, uz] = distance > 0.05 ? [dx / distance, dz / distance]
        : flat ? [direction.x / flat, direction.z / flat] : [-Math.sin(a.yaw), -Math.cos(a.yaw)];
      const speed = 7.5 - 2.5 * Math.min(1, distance / reach);
      a.attacking = false;
      a.strike = a.swing = 0;
      if (!a.skitter && (a.climbing || a.under || nav.onStairs(a))) {
        // Off the steps or the heap, clear of whichever side of the truck it is on.
        nav.release(a);
        a.aboard = false;
        a.deck = 0;
        a.waypoint = ladderTop;
        a.haul = undefined;
        topple(a);
        const { x: inX, z: inZ } = a.gather?.inward ?? (Math.abs(a.x) > 4.9 ? { x: -Math.sign(a.x), z: 0 } : { x: 0, z: 1 });
        a.vx = ux * speed / 2;
        a.vz = uz * speed / 2;
        const short = Math.max(0, 1.5 + a.vx * inX + a.vz * inZ);
        a.vx -= short * inX;
        a.vz -= short * inZ;
        continue;
      }
      if (a.skitter) knockDown(a);
      a.stun = Math.max(a.stun, a.skitter ? 1 : 0.6);
      a.shoved = { x: ux * speed, z: uz * speed };
      a.stray = true; // Find the floor graph again from wherever it stops.
    }
  }
  // Swat a skitter off the ceiling, or out of the air.
  function knockDown(a: Zombie) {
    const to = airborne(a) ? a.pounce!.to : undefined;
    if (to) {
      // It may still be over the edge of the deck it was leaping to.
      if (to.deck !== -2) for (let i = 0; i < 10 && !fitsFloor({ deck: to.deck, x: a.x, z: a.z }, structure.plan); i++) {
        a.x += (to.x - a.x) / (10 - i);
        a.z += (to.z - a.z) / (10 - i);
      }
      a.deck = to.deck;
      a.aboard = to.deck !== -2;
      a.climbing = false;
      a.search = undefined;
    } else if (!a.aboard) a.deck = -2;
    a.pounce = a.pose = a.spread = undefined;
    a.transit = [];
    a.grounded = true;
    a.surface = a.wallTurn = a.hop = 0;
    a.tuck = 0.54;
  }
  const lucky = <A extends unknown[], R>(act: (...given: A) => R) => (...given: A) => by(luck, () => act(...given));
  by(luck, () => step(0, 0));
  return {
    step: lucky(step),
    // Note where everything is, for shots from players who see it late.
    remember(dt: number) {
      trails.note(dt, function* (): Generator<[object, T.Vector3Like]> {
        for (const a of crowd) if (!a.delay) yield [a, a];
        for (const b of [...eagles?.live ?? [], ...eagles?.crows ?? []]) yield [b, b.p];
      }());
    },
    // What the server of this world says, on a copy of it.
    tally: "",
    setEnemies(enabled: boolean) {
      enemies = enabled;
      by(luck, refresh);
    },
    spawnGroup: lucky(spawnGroup),
    spawnKind: lucky((kind: EnemyKind) => spawnKind(kind)),
    count: (kind: EnemyKind) => kind === "eagles" ? eagles?.live.length ?? 0
      : crowd.filter((a) => !a.delay && kindOf(a) === kind).length + (kind === "zombies" ? herded() : 0),
    // Whether zombies far from everyone walk as herds, and the herds there are.
    herding: throng > 0,
    herds: bands as readonly Herd[],
    // Eagles, and the Crows they have sent to attack.
    get raiders() { return eagles ? [...eagles.members,...eagles.minions.filter(c=>c.phase==="attack")] : []; },
    groundStrike: lucky(groundStrike),
    strikeVictim: lucky((a: Zombie) => {
      // Keep the bolt on the picked limb, but center the shockwave under the victim.
      if (!a.aboard && !a.grabbed) return lightningBlast(a.x,a.z,a);
      burst(a.centers[0],downward,10);
      kill(a,"LIGHTNING");
    }),
    spawnSkitter: lucky(() => spawnGroup({x: 0, z: -13, heading: 0, count: 1, skitter: true})),
    get voices() { return crowd; },
    // Whatever the storm or lightning has thrown into the air.
    missiles: missiles as readonly Missile[],
    // Clubs that landed during the last step.
    get blows(): readonly Blow[] { return blows; },
    // A few drops where the jaws close.
    gnaw(a: Zombie) { burst(a.centers[1],downward,3); },
    bite: lucky((a: Zombie, source = "DOG", from: Point = a) => {
      if (!crowd.includes(a) || !a.aboard || a.climbing || a.delay || !vulnerable(a) ||
          (a.clasp && a.clasp.wrap<1)) return;
      if (a.clasp && a.wounded) {
        // Pry a clinging skitter off one leg at a time.
        const leg = a.centers.findIndex((_,i)=>i>=2 && !(a.missing & (1 << i)));
        if (leg>=0) {
          a.missing |= 1 << leg;
          burst(a.centers[leg],downward,6);
          burst(a.centers[leg],downward,1,new vector(.05,.3,.05),0x292332);
          feedback = "LEG OFF";
          timer = 0.6;
          return;
        }
      }
      if (a.wounded) kill(a, source + " DEFENSE");
      else {
        a.wounded = true;
        feedback = source === "DOG" ? "DOG BITE" : source + " HIT";
        provoke(a.carrier ?? a, from.x - a.x, from.z - a.z);
        timer = 0.6;
      }
    }),
    gunshot(source?: {x:number,z:number}) {
      onShot?.(source);
      shotAge = 0;
    },
    hit: lucky(hit),
    shove: lucky(shove),
    airburst(path:T.Line3,radius:number) {
      return eagles?.proximity(path,radius) ?? false;
    },
    blast: lucky((center: T.Vector3, radius: number) => {
      if (eagles) for (const b of eagles.crows) {
        if (b.p.distanceTo(center)<radius && clearFlight(center,b.p)) {
          ray.direction.subVectors(b.p,center).normalize();
          strikeCrow(b);
        }
      }
      if (eagles) for (const eagle of eagles.live) {
        const range = center.distanceTo(eagle.p);
        if (range>=radius+4 || !clearFlight(center,eagle.p)) continue;
        if (range<radius) strikeEagle(eagle,4);
        else eagle.flee();
      }
      rouse(center.x, center.z, radius);
      for (const a of crowd) {
        if (a.delay > 0 || a.centers[0].distanceToSquared(center) > radius * radius) continue;
        burst(a.centers[0], ray.direction.subVectors(a.centers[0], center).normalize(), 12);
        kill(a, "GRENADE");
      }
      // The blast knocks down anyone else perched nearby.
      for (const a of crowd)
        if (!a.delay && !a.haul && (a.under || a.riders) && a.centers[0].distanceTo(center) < radius + 1.5) topple(a);
    }),
    get status() {
      return this.tally || "KILLS " + kills + (timer > 0 ? " · " + feedback : "");
    },
  };
}
