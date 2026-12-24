import { clearFlight, type Eagle, type Eagles } from "./birds.ts";
import { enemyDefaults, groupSize, type EnemyKind } from "./enemySettings.ts";
import { strikeDust } from "./strikeDust.ts";
import type { Strike } from "./severe.ts";
import { elevation, personHeight } from "./model.ts";
import { factoryBody, fitsFloor, isVan, tile, type Structure, type Layout, type Position } from "./ship.ts";
import { vulnerable } from "./struggle.ts";
import { isAnimal, type Clasp } from "./holds.ts";
import type { PlayerId } from "./player.ts";
import { climb, roofSlope, canPounce, crawlPose, type Leap, type Pounce, type DeckTarget, type WallPoint, type Search } from "./skitter.ts";
import { queued, spread, stepOff, stepOn } from "./spacing.ts";
import { exposed, windStep, windThreshold } from "./exposure.ts";
import { wind, touchdown, projectile, obstacle, type Flight, type Storm } from "./tornadoPhysics.ts";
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
import { clubPose, ease, gaitOf, impact, pace as paces, posture, prone } from "./gait.ts";
import { loose, pickUp, reach, seek, settle } from "./carry.ts";
import { heap, topple, type Breach } from "./pile.ts";
import { notice, provoke, rally, sprintSpeed, step as stepSprint, type Runner, type Sprint } from "./sprint.ts";
import { struckPart } from "./protection.ts";
import * as T from "three";
import type { Flares } from "./flares.ts";

const ground = -4.42;
const shirts = [0x78342e, 0x364956, 0x946636, 0x454632, 0x684259];
const skin = [0x94ab72, 0x738c79, 0xb1ad82];
const blood = 0x970d21;
const rand = () => Math.random();
const vector = T.Vector3;

// The body below is drawn 1.93 units tall, then scaled to match people.
export const zombieScale = personHeight / 1.93;
// Skitters are flattened to clear people under the ceilings they cross.
const skitterScale = new vector(0.42, 0.27, 0.47);
const skitterHits = 0.4;
const shoveDrag = 6; // Per second. A shove covers its speed divided by this.
const shoveCone = Math.cos(35 * Math.PI / 180);
const capacity = 420;
function spawn(i: number, group: Encounter, plan: Layout) {
  const skitter = !!group.skitter;
  const angle = i * 2.399963;
  const radius = 0.85 * Math.sqrt(i);
  return {
    ...approach(
      group.x + Math.sin(angle) * radius,
      group.z + Math.cos(angle) * radius,
      group.heading,
    ),
    skitter,
    size: skitter ? 1 : zombieScale, // Zombies only. Skitters have one fixed size.
    grabbed: false,
    // The crew member or animal being hunted or held. Undefined means a player.
    prey: undefined as Position | undefined,
    mark: undefined as PlayerId | undefined, // Which player, when there is no prey.
    hunting: false,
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
    speed: 1.2 * (0.65 + rand() * 1.55),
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
    phase: rand() * 6,
    flight: undefined as Flight | undefined,
    wounded: false,
    fall: 0,
    missing: 0,
    crushed: 0,

    shirt: shirts[i % shirts.length],
    face: skin[i % skin.length],
    centers: Array.from({ length: skitter ? 10 : 6 }, () => new vector()),
  };
}
type Zombie = Omit<ReturnType<typeof spawn>, "club" | "carrier" | "fetch" | "under"> & { club?: Zombie; carrier?: Zombie; fetch?: Zombie; under?: Zombie };
// A player the horde can go after. Leave out anyone on the stairs.
export type Hunted = DeckTarget & { readonly id: PlayerId; deck: number };
// One swing of a club landing: on a player, on whoever is named, or on the truck.
export type Blow = { attacker: Zombie; victim?: Position | PlayerId };
type Fragment = {
  p: T.Vector3;
  v: T.Vector3;
  size: T.Vector3;
  color: number;
  life: number;
  limb: boolean;
  spin: number;
  angle: number;
};

export function horde(
  scene: T.Scene,
  structure: Structure,
  initial?: Encounter[],
  onShot?: (source?: {x:number,z:number})=>void,
  eagles?: Eagles,
  settings = enemyDefaults(),
  flares?: Flares,
) {
  const nav = navigation(structure);
  let tires = definitionOf(structure.plan).tires;
  const crowd: Zombie[] = [];
  const pile = heap<Zombie>({ claim: (a, at) => nav.claim(a as Zombie, at), land: (a, at) => nav.land(a as Zombie, at) });
  let enemies = true, figureScale = 1;
  const active = (kind: EnemyKind) => enemies && settings[kind].enabled;
  const kindOf = (a: { skitter?: boolean }) => a.skitter ? "skitters" : "zombies";
  function spawnGroup(group: Encounter) {
    if (!active(kindOf(group))) return 0;
    const count = Math.min(group.count, capacity - crowd.length);
    for (let i = 0; i < count; i++) crowd.push(spawn(i, group, structure.plan) as Zombie);
    return count;
  }
  function spawnKind(kind: EnemyKind, near = true, driving = false) {
    if (kind === "eagles") return eagles?.spawn() ?? 0;
    return spawnGroup(encounter(groupSize(settings[kind].size), near, driving, kind === "skitters"));
  }
  if (initial) for (const group of initial) spawnGroup(group);
  else for (let i = 1 + Math.floor(rand() * 3); i > 0; i--) spawnKind("zombies", false);
  // Skitters are the greater threat, so their groups arrive less often.
  const interval = { zombies: () => 10 + rand() * 15, skitters: () => 40 + rand() * 40 };
  const herds = ["zombies", "skitters"] as const;
  const nextSpawn = { zombies: interval.zombies(), skitters: interval.skitters() };
  const present = { zombies: active("zombies"), skitters: active("skitters") };
  function refresh() {
    for (const kind of herds) {
      const on = active(kind);
      if (on === present[kind]) continue;
      present[kind] = on;
      if (on) {
        nextSpawn[kind] = 10 + rand() * 15;
        if (kind === "zombies") spawnKind(kind, false);
      } else for (let i = crowd.length - 1; i >= 0; i--)
        if (kindOf(crowd[i]) === kind) {
          nav.release(crowd[i]);
          crowd.splice(i, 1);
        }
    }
    eagles?.setEnabled(active("eagles"));
    if (!enemies) debris.length = boxes.count = 0;
  }

  const blows: Blow[] = [];
  const debris: Fragment[] = [];
  const boxes = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    capacity * 32 + 1200 + 96,
  );
  const owners: Zombie[] = [];
  boxes.count = 0;
  boxes.frustumCulled = false;
  boxes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(boxes);
  const pose = new T.Object3D(),
    tint = new T.Color();
  let kills = 0,
    feedback = "",
    timer = 0;
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    yaw = 0,
    pitch = 0,
    roll = 0,
  ) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(pitch, yaw, roll, "YXZ");
    pose.updateMatrix();
    boxes.setMatrixAt(boxes.count, pose.matrix);
    boxes.setColorAt(boxes.count++, tint.setHex(color));
  }

  let shotAge = Infinity;
  const downward = new vector(0, -1, 0);
  function kill(a: Zombie, message: string) {
    kills++;
    a.flight = undefined;
    // Bodies in a heap lie there long enough to be climbed.
    a.delay = (2 + rand() * 3) * (a.gather ? 5 : 1);
    a.attacking = false;
    a.strike = 0;
    nav.release(a);
    feedback = message;
    timer = 0.6;
  }

  // Carry a limbless zombie overhead, wherever the swing has got to.
  function hold(a: Zombie, b: Zombie, dt: number) {
    a.hoist = Math.min(1, a.hoist + dt / 0.6);
    const { height, front, tilt } = clubPose(a);
    const k = 1 - Math.exp(-(a.swing ? 40 : 4 + 10 * a.hoist) * dt);
    b.fall = Math.max(0, b.fall - 4 * dt);
    b.pivot += (height - b.pivot) * k;
    b.hunch += (tilt - b.hunch) * k;
    const x = a.x + front * a.size * Math.sin(a.yaw), z = a.z + front * a.size * Math.cos(a.yaw);
    const near = a.hoist < 1 ? 1 - Math.exp(-12 * dt) : 1;
    b.x += (x - b.x) * near;
    b.z += (z - b.z) * near;
    b.y = a.y;
    b.yaw = a.yaw;
    b.aboard = a.aboard;
    b.deck = a.deck;
    b.waypoint = a.waypoint;
    b.heading = a.heading;
    b.stray = true;
    b.swing = a.swing;
  }

  // Place parts in a skitter's own frame and record where bullets can hit them.
  function builder(a: Zombie, frame: T.Matrix4, scroll = 0) {
    function plate(x: number, y: number, z: number, w: number, h: number,
      d: number, color: number, index = -1, turn = 0, pitch = 0) {
      pose.position.set(x,y,z);
      pose.scale.set(w,h,d);
      pose.rotation.set(pitch,turn,0,"YXZ");
      pose.updateMatrix();
      pose.matrix.premultiply(frame);
      boxes.setMatrixAt(boxes.count,pose.matrix);
      boxes.setColorAt(boxes.count++,tint.setHex(color));
      if (index < 0) return;
      a.centers[index].setFromMatrixPosition(pose.matrix);
      if (scroll && !a.delay && underTire(tires, pose.matrix.elements, scroll)) {
        burst(a.centers[index], downward, 8);
        if (index < 2) kill(a, "RUN OVER");
        else a.missing |= 1 << index;
      }
    }
    // Orient each segment along its local Z axis between the two joints.
    function bone(x: number, y: number, z: number, u: number, v: number,
      w: number, width: number, color: number, index = -1) {
      const dx = u-x, dy = v-y, dz = w-z;
      plate((x+u)/2, (y+v)/2, (z+w)/2, width, width, Math.hypot(dx,dy,dz),
        color, index, Math.atan2(dx,dz), -Math.atan2(dy,Math.hypot(dx,dz)));
    }
    return { plate, bone };
  }

  // Clinging to someone's back, in their frame: feet at zero, facing -Z. Four
  // pairs of legs meet across the chest and the jaws reach over the crown.
  function drawClasp(a: Zombie, { frame, wrap, snap, time }: Clasp) {
    const { plate, bone } = builder(a,frame);
    const shell = a.wounded ? blood : 0x292332, joint = 0x674339, ivory = 0xe0c398;
    const open = 1-wrap, gape = 1-snap;
    plate(0,.6,.36,.36,.42,.2,shell,0);
    plate(0,.32,.39,.26,.2,.22,joint);
    const y = 1.19-.08*snap, z = .11-.07*snap;
    bone(0,.76,.37,0,y,.27,.17,joint);
    plate(0,y,z,.32,.17,.34,joint,1);
    plate(0,y+.09,z+.03,.35,.06,.27,shell);
    for (const s of [-1,1]) {
      plate(s*.065,y+.03,z-.18,.07,.065,.03,0xff612b);
      plate(s*.135,y+.06,z-.18,.04,.04,.03,0xffb344);
      // Sickles sweep down past the ears and cross in front of the throat.
      const wide = s*(.23+.17*gape), low = s*(.2+.16*gape);
      bone(s*.13,y-.03,z-.05,wide,y-.13,-.12,.08,joint);
      bone(wide,y-.13,-.12,low,y-.33,-.22,.065,ivory);
      bone(low,y-.33,-.22,s*(.24*gape-.03),y-.37,-.3,.045,ivory);
      for (let i=0;i<4;i++) {
        const index = 2+i*2+Number(s>0);
        if (a.missing & (1 << index)) continue;
        const h = .29+.14*i, squeeze = .02*Math.sin(time*7+i*1.9+s);
        const flail = open*.12*Math.sin(time*31+i*2.4+s);
        const knee = s*(.39+.27*open+squeeze), bend = s*(.29+.42*open);
        const rise = h+.09+.22*open+flail, reach = -.21-.16*open;
        bone(s*.15,.45+.09*i,.34,knee,rise,.1,.075,joint,index);
        bone(knee,rise,.1,bend,h+.02+flail,reach,.06,shell);
        bone(bend,h+.02+flail,reach,s*(.52*open-.05),h-.05,-.27-.3*open,.045,ivory);
      }
    }
  }

  function drawSkitter(a: Zombie, scroll: number) {
    if (a.clasp) return drawClasp(a,a.clasp);
    const fold = a.tuck * (1-a.fall);
    const pose = crawlPose({...a,surface:a.surface*(1-a.fall)});
    if (a.pose) pose.slerp(new T.Quaternion().setFromAxisAngle(new vector(0,1,0),a.yaw),a.fall);
    const frame = new T.Matrix4().makeRotationFromQuaternion(pose);
    if (a.flight) frame.premultiply(new T.Matrix4().makeRotationAxis(
      new vector(Math.cos(a.yaw),0,-Math.sin(a.yaw)),a.flight.age*4));
    frame.scale(skitterScale);
    if (a.deck===2 && a.surface===Math.PI && !a.fall)
      frame.premultiply(new T.Matrix4().makeRotationZ(-Math.sign(a.x)*Math.atan(roofSlope)));
    if (a.leap?.rolling)
      frame.multiply(new T.Matrix4().makeRotationX(Math.PI*(-.5+2.5*a.leap.elapsed/.62)));
    const bound = a.hop/.38;
    frame.setPosition(a.x,a.y+3.2*bound*(1-bound),a.z);
    const shell = 0x292332, joint = 0x674339, ivory = 0xe0c398;
    const live = 1 - a.fall;
    const snap = a.strike * Math.max(0, Math.sin(a.cycle * 11)) ** 5;
    const twitch = Math.sin(a.cycle * 64) * Math.max(0, Math.sin(a.cycle * 16)) ** 8;
    const belly = 0.12 + live * (0.34 + 0.04 * Math.sin(a.phase * 2) + snap * 0.18);
    const { plate, bone } = builder(a,frame,scroll);
    plate(0, 0.006, 0, 1.06, 0.01, 1.18, 0x332933);
    plate(0, belly, -0.1, 0.71, 0.26+0.2*live, 0.81, a.wounded ? blood : shell, 0);
    const neck = belly + live * (0.05 + twitch*0.085);
    const reach = 0.43 + snap*(0.32-0.29*fold);
    plate(0, neck, reach, 0.49, 0.34, 0.45, joint, 1);
    for (const s of [-1, 1]) {
      if (!a.delay) {
        plate(s*0.09, neck+0.04, reach+0.23, 0.095, 0.085, 0.04, 0xff612b);
        plate(s*0.185, neck+0.09, reach+0.23, 0.05, 0.05, 0.04, 0xffb344);
      }
      // Sickle jaws flare outward, then cross and pull toward the throat.
      const gape = live*(0.29 + 0.05*twitch - 0.28*snap);
      const bend = s*(0.22+gape);
      const bite = neck + fold*(0.36+0.25*snap);
      bone(s*0.18,neck,reach+0.09,bend,bite,reach+0.32,0.16,joint);
      bone(bend,bite,reach+0.32,s*(0.13+gape),bite,reach+0.6,0.125,ivory);
      bone(s*(0.13+gape),bite,reach+0.6,s*(gape-0.06),
        bite+fold*0.15-0.14*(1-fold),reach+0.51,0.075,ivory);
      for (let i = 0; i < 4; i++) {
        const index = 2+i*2+Number(s>0);
        if (a.missing & (1 << index)) continue;
        const beat = a.phase + i*2.8 + (s>0 ? Math.PI : 0);
        const lift = live*Math.max(0, Math.sin(beat));
        const spread = (i-1.5)*0.64;
        const knee = s*(0.84-0.18*Math.abs(spread));
        const high = belly + live*(0.37+lift*0.17+(i===3 ? twitch*0.12 : 0));
        const swing = spread*0.69 + live*0.13*Math.cos(beat);
        bone(s*0.23, belly, spread*0.28, knee, high, swing, 0.13, joint, index);
        bone(knee, high, swing, knee*1.58, 0.04+lift*0.27,
          spread+live*0.26*Math.cos(beat), 0.085, shell);
      }
    }
  }

  function draw(a: Zombie, scroll: number) {
    const checkTires =
      scroll !== 0 &&
      Math.abs(a.x) < 7 &&
      Math.abs(a.z) < 10 + Math.abs(scroll);
    if (!a.skitter) a.size = zombieScale * figureScale;
    const size = a.size;
    const yaw = a.yaw,
      sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    if (a.skitter) {
      drawSkitter(a, checkTires && !a.aboard ? scroll : 0);
      return;
    }
    const body = posture(a);
    // A club is stiff, and goes wherever its carrier swings it.
    const { lift, tilt: pitched, roll: loll, side: sway } = a.carrier ? { lift: a.pivot, tilt: a.hunch, roll: 0, side: 0 } : body;
    const tilt = a.flight ? a.flight.age * 4 : pitched;
    const jaw = a.carrier ? 0.24 : body.jaw;
    const y = a.y + size * lift;
    function part(
      side: number,
      height: number,
      front: number,
      w: number,
      h: number,
      d: number,
      color: number,
      index = -1,
      pitch = 0,
      roll = 0,
    ) {
      // Keep the face looking forward while the torso pitches down.
      if (height > 1.5 && loll) {
        const dx = side - 0.04, dy = height - 1.6;
        side = 0.04 + dx * Math.cos(loll) - dy * Math.sin(loll);
        height = 1.6 + dx * Math.sin(loll) + dy * Math.cos(loll);
        roll += loll;
      }
      if (height > 1.5 && !a.delay && !a.flight && !a.carrier) {
        const dy = height - 1.68,
          dz = front - 0.14;
        height = 1.68 + dy * Math.cos(tilt) + dz * Math.sin(tilt);
        front = 0.14 * (1 - a.fall) + dz * Math.cos(tilt) - dy * Math.sin(tilt);
        pitch -= tilt;
      }
      const up = height - 1.12;
      height = size * (up * Math.cos(tilt) - front * Math.sin(tilt));
      front = size * (up * Math.sin(tilt) + front * Math.cos(tilt) + body.thrust);
      side = size * (side + sway);
      pitch += tilt;
      const x = a.x + side * cos + front * sin,
        z = a.z - side * sin + front * cos;
      if (index >= 0) a.centers[index].set(x, y + height, z);
      if (index >= 0 && a.crushed & (1 << index)) return;
      box(x, y + height, z, w * size, h * size, d * size, color, yaw, pitch, roll);
      if (index >= 0 && checkTires && underTire(tires, pose.matrix.elements, scroll)) {
        boxes.count--;
        a.crushed |= 1 << index;
        a.missing |= 1 << index;
        burst(a.centers[index], downward, 8);
        if (index === 1 && !a.delay) kill(a, "RUN OVER");
        else {
          const away = (t: Tire) => Math.hypot(t.x - a.x, t.z - a.z);
          const tire = tires.reduce((near, t) => away(t) < away(near) ? t : near);
          provoke(a.carrier ?? a, tire.x - a.x, tire.z - a.z);
        }
      }
    }
    part(0, 1.12, 0, 0.59, 0.73, 0.36, a.wounded ? blood : a.shirt, 0, 0.16);
    part(0.04, 1.68, 0.14, 0.44, 0.45, 0.42, a.face, 1, 0.12, 0.16);
    if (!(a.crushed & 2)) part(0.04, 1.56, 0.354, 0.26, jaw, 0.04, 0x42151a);
    if (!(a.crushed & 1)) part(-0.13, 1.27, 0.19, 0.16, 0.23, 0.04, blood);
    for (const s of [-1, 1]) {
      if (!(a.crushed & 2))
        part(0.04 + s * 0.105, 1.73, 0.355, 0.075, 0.055, 0.04, 0xffd143);
      const arm = s === 1 ? 2 : 3,
        leg = arm + 2;
      if (!(a.missing & (1 << arm))) {
        const lift = body.arm(s);
        part(
          s * body.spread,
          1.34 - 0.39 * Math.cos(lift),
          0.06 + 0.39 * Math.sin(lift),
          0.19,
          0.84,
          0.2,
          a.face,
          arm,
          -lift,
        );
        if (!(a.crushed & (1 << arm)))
          part(
            s * body.spread,
            1.34 - 0.1 * Math.cos(lift),
            0.06 + 0.1 * Math.sin(lift),
            0.22,
            0.3,
            0.23,
            a.shirt,
            -1,
            -lift,
          );
      } else if (!(a.crushed & (1 << arm)))
        part(s * 0.3, 1.32, 0.04, 0.09, 0.19, 0.22, blood);
      if (!(a.missing & (1 << leg)))
        part(
          s * 0.16,
          0.85 - 0.42 * Math.cos(body.leg(s)),
          0.42 * Math.sin(body.leg(s)),
          0.24,
          0.83,
          0.29,
          0x292833,
          leg,
          -body.leg(s),
        );
    }
    if (a.crushed & 1) box(a.x, a.y + 0.045, a.z, 0.59 * size, 0.14 * size, 0.73 * size, blood, yaw);
    if (!a.flight && !a.carrier && !a.under && !a.haul && a.crushed !== 63)
      box(a.x, a.y + 0.003, a.z, 0.88 * size, 0.01, 0.53 * size, 0x392e30, yaw);
  }

  function burst(
    p: T.Vector3,
    dir: T.Vector3,
    count: number,
    size?: T.Vector3,
    color = blood,
    limb = !!size,
  ) {
    for (let i = 0; i < count; i++) {
      const r = 0.025 + rand() * 0.075;
      debris.push({
        p: p.clone(),
        v: new vector(
          rand() * 6 - 3,
          rand() * 6,
          rand() * 6 - 3,
        ).addScaledVector(dir, rand() * 5),
        size: size?.clone() ?? new vector(r, r, r * 2),
        color: size ? color : i % 3 ? blood : 0xe1242b,
        life: 3 + rand() * 4,
        limb,
        spin: 2 + rand() * 10,
        angle: 0,
      });
    }
    if (debris.length > 1200) debris.splice(0, debris.length - 1200);
  }

  const zombieLimb = (a: Zombie) => new vector(0.2, 0.82, 0.22).multiplyScalar(a.size);
  const missiles: (ReturnType<typeof projectile> & { rock?: boolean })[] = [];
  const dust = strikeDust(scene);
  function groundStrike(event: Strike, distance: number) {
    if (event.target !== "Ground") return;
    // Use the true endpoint, never the bolt renderer's horizon projection.
    const x = event.x/1.8, z = distance-event.y/1.8;
    if (Math.hypot(x,z)>240/1.8) return;
    lightningBlast(x,z);
  }

  function lightningBlast(x:number,z:number,direct?:Zombie) {
    dust.erupt(x,z);
    for (let i=0; i<32 && missiles.length<96; i++) {
      const angle = i*Math.PI/16, speed = 13+rand()*6;
      missiles.push({
        p:new vector(x,roadHeight+.24,z),
        v:new vector(speed*Math.cos(angle),3.8+rand()*2,speed*Math.sin(angle)),
        angle, color:i%2 ? 0x785638 : 0x51453c, rock:true,
      });
    }
    for (const a of crowd) {
      if (a.delay || a.aboard || a.grabbed) continue;
      const dx = a.x-x, dz = a.z-z;
      const r = a===direct ? 0 : Math.hypot(dx,dz,a.y-roadHeight);
      if (r>=6) continue;
      const angle = dx || dz ? Math.atan2(dz,dx) : rand()*Math.PI*2;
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
        const [part] = limbs.splice(Math.floor(rand()*limbs.length),1);
        a.missing |= 1<<part;
        burst(a.centers[part],dir,1,a.skitter ? new vector(.05,.2,.05) : zombieLimb(a),
          a.skitter ? 0x292332 : part>=4 ? 0x292833 : a.face);
      }
    }
  }
  let viewer: PlayerId | undefined;
  let launch = 0, angle = 0;
  function throwDebris(dt: number, scroll: number, storm: Storm, core: ReturnType<typeof touchdown>) {
    if (core && Math.hypot(core.x,core.z) < 110) {
      launch += dt * 16 * core.power;
      while (launch >= 1) {
        launch--;
        angle += 2.399963;
        if (missiles.length < 64) missiles.push(projectile(core, angle, rand()));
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
      else {
        m.angle += dt*9;
        box(p.x,p.y,p.z,.32,.23,m.rock ? .38 : 1.08,m.color,m.angle,m.angle*.7);
      }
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
      const {x,z,driftX,driftZ}=a;
      a.x=m[0]*x+m[8]*z+m[12];
      a.z=m[2]*x+m[10]*z+m[14]-scroll;
      a.yaw+=yaw;
      a.heading+=yaw;
      if (a.sprint) a.sprint.heading+=yaw;
      a.driftX=m[0]*driftX+m[8]*driftZ;
      a.driftZ=m[2]*driftX+m[10]*driftZ;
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
    for (const f of debris) {
      f.p.applyMatrix4(motion);
      f.p.z-=scroll;
      f.v.applyMatrix3(rotation);
      f.angle+=yaw;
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
    visibleDeck = Infinity,
    crew: Position[] = [],
    obstructed?: (x: number, z: number) => boolean,
    terrain?: Pick<Ground, "walled" | "toward" | "rise">,
  ) {
    tires = definitionOf(structure.plan).tires;
    if (motion) moveGround(motion,scroll);
    dust.step(dt,scroll,motion);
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
    // Hunt whoever is closest to reach, with a little loyalty to the current chase.
    // Zombies aboard keep to the cockpit deck and the open level below it.
    const afoot = players.filter(p => p.deck === -2), within = players.filter(p => p.deck !== -2);
    const closest = (a: Zombie, from: readonly Hunted[]) => from.length < 2 ? from[0] : from.reduce((p, q) =>
      Math.hypot(q.x - a.x, q.z - a.z) < Math.hypot(p.x - a.x, p.z - a.z) ? q : p);
    const walks = (p?: { deck?: number }) => (p?.deck ?? 0) === 0 || p?.deck === -1;
    function quarry(a: Zombie): DeckTarget | undefined {
      const old = a.prey, fresh = !a.hunting;
      a.prey = undefined;
      const walkers = a.skitter ? within : within.filter(walks);
      const outside = !a.aboard && !a.climbing;
      if (outside || (!crew.length && walkers.length < 2)) {
        const walker = closest(a, walkers);
        a.mark = walker?.id;
        return walker;
      }
      // Zombies want people first, then animals. The nearest comes first within each,
      // and anyone they cannot walk to comes last.
      const rank = (p: object, reachable: boolean) => a.skitter ? 0 : 1000 * (reachable || a.climbing ? Number(isAnimal(p)) : 2);
      a.hunting = true;
      const route = a.skitter ? nav.ceilingRoute : nav.deckRoute;
      function cost(p: DeckTarget) {
        const at = {deck:p.deck ?? 0,x:p.x,z:p.z};
        const steps = a.climbing ? Infinity : route.steps(a.waypoint,at);
        // Outside, or off the floor graph, fall back on the direct distance.
        return rank(p, Number.isFinite(steps)) + (Number.isFinite(steps) ? steps
          : (a.climbing ? 0 : 40)+Math.hypot(p.x-a.x,p.z-a.z)+6*Math.abs(at.deck-a.deck));
      }
      // Among players, anyone in the open comes before someone out of reach for now.
      let walker: Hunted | undefined, best = Infinity;
      for (const p of walkers) {
        const c = cost(p)-(old || fresh || (walkers.length>1 && a.mark!==p.id) ? 0 : 2);
        const open = Number(!!walker?.guarded)-Number(!!p.guarded);
        if (walker && (open<0 || (!open && c>=best))) continue;
        best = c;
        walker = p;
      }
      a.mark = walker?.id;
      for (const p of crew) {
        if (!a.skitter && !walks(p)) continue;
        const c = cost(p)-(p===old ? 2 : 0);
        if (c<best) {
          best = c;
          a.prey = p;
        }
      }
      return a.prey ?? walker;
    }
    const parked = !scroll && !speedNow && !isVan(structure.plan);
    pile.begin(crowd, parked, dt, factoryBody(structure.plan));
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
    boxes.count = 0;
    owners.length = 0;
    // Keep hit centers up to date even on floors hidden by the cutaway.
    function drawVisible(a: Zombie) {
      const count = boxes.count;
      const lift = terrain && !a.aboard && !a.climbing && !a.haul && !a.flight ? terrain.rise(a.x, a.z) : 0;
      a.y += lift;
      draw(a, scroll);
      a.y -= lift;
      if (a.skitter && a.aboard && a.deck>visibleDeck) boxes.count = count;
      for (let index=count; index<boxes.count; index++) owners[index]=a;
    }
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
          drawVisible(a);
        }
        continue;
      }
      if (!a.skitter && !a.carrier) ease(a, dt);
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
          if (!a.skitter) a.lean += (-1.8-a.lean)*(1-Math.exp(-14*dt));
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
      // Once it has picked someone to leap at, it sees it through.
      let target: DeckTarget | undefined = !a.pounce ? quarry(a) : !a.prey ? within.find(p => p.id === a.mark) : crew.includes(a.prey) ? a.prey : undefined;
      // Take anyone within reach before going after someone further away.
      if (a.skitter && !a.pounce && !a.leap && !(target && !target.guarded && canPounce(a,target,structure.plan,doors))) {
        const other = a.prey ? undefined : within.find(p => p !== target && !p.guarded && canPounce(a,p,structure.plan,doors));
        const easy = other ? undefined : crew.find(p => canPounce(a,p,structure.plan,doors));
        if (other) {
          target = other;
          a.mark = other.id;
        }
        if (easy) target = a.prey = easy;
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
        const via = player && !a.aboard && Math.hypot(player.x - a.x, player.z - a.z) < footRange ? terrain?.toward(a, player) : undefined;
        const far = via && 2 / Math.max(.05, Math.hypot(via.x - a.x, via.z - a.z));
        nav.advance(
        a,
        dt * speed,
        scroll,
        lowered && !a.skitter,
        crawling,
        dt,
        via && player ? { ...player, x: a.x + (via.x - a.x) * far!, z: a.z + (via.z - a.z) * far! } : player,
        range,
        walks(target) ? target : undefined,
        doors,
        );
      }
      // Slide along the walls of buildings.
      if (terrain && !a.aboard && !a.climbing && !a.flight && terrain.walled(a.x, a.z, .25) && !terrain.walled(x, z, .25)) {
        if (!terrain.walled(a.x, z, .25)) a.z = z;
        else if (!terrain.walled(x, a.z, .25)) a.x = x;
        else [a.x, a.z] = [x, z];
      }
      if (a.sprint?.found) a.sprint.heading = a.yaw;
      if (a.club) wield(a, player, target);
      if (a.skitter) {
        if (!attached) a.attacking = false; // Only a pounce can catch anyone.
        // Occasionally bound during a long rush, keeping the ground navigation intact.
        if (a.aboard || a.leap || a.pounce || a.attacking) a.hop = 0;
        else if (a.cycle<dt && speed && Math.hypot(a.x-x,a.z-z)>0 && rand()<.32) a.hop = .38;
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
      a.lean += (Number(!!a.sprint && !a.attacking) - a.lean) * (1 - Math.exp(-8 * dt));
      a.strike += (Number(a.attacking) - a.strike) * (1 - Math.exp(-12 * dt));
      const pace = a.aboard && !a.skitter ? Math.min(1, Math.hypot(a.dx, a.dz) / Math.max(1e-6, dt * speed)) : a.climbing || a.aboard ? 1 : Math.hypot(a.driftX, a.driftZ);
      // Bounds and swings cover more ground than steps.
      const beat = gait === "hound" ? 2.4 : gait === "hop" || gait === "hands" ? 3 : 4;
      const tempo = Math.max(crawling ? 3 : 1, Math.min(24, pace * (crawling ? (a.sprint ? 9 : 3) : beat * speed / a.size)));
      a.phase += a.skitter
        ? Math.hypot(a.dx, a.dz, a.y-oldY) * 12
        : dt * (a.attacking ? 5 : tempo);
    }
    for (const a of crowd) if (a.club) hold(a, a.club, dt);
    // Swing at whoever it has reached, and note each blow that lands.
    function wield(a: Zombie, player?: Hunted, target?: DeckTarget) {
      const before = a.swing;
      if (a.attacking || a.swing) a.swing += dt / 1.25;
      if (before < impact && a.swing >= impact && a.attacking) {
        const on = a.aboard ? target : nearbyTarget(a.x, a.z, player, range) === player ? player : undefined;
        const close = on && (!a.aboard || (on.deck ?? 0) === a.deck) && Math.hypot(on.x - a.x, on.z - a.z) < 1.4;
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
    if (storm) throwDebris(dt, scroll, storm, core);
    for (const a of crowd) if (!a.delay && (!a.grabbed || a.prey || !viewer || a.mark !== viewer)) drawVisible(a);
    for (let i = debris.length - 1; i >= 0; i--) {
      const f = debris[i];
      f.life -= dt;
      f.p.z += scroll;
      if (f.life <= 0 || f.p.z > 85) {
        debris.splice(i, 1);
        continue;
      }
      if (f.spin !== 0) {
        f.v.y -= 14 * dt;
        f.p.addScaledVector(f.v, dt);
        f.angle += dt * f.spin;
        if (f.p.y <= ground + f.size.x / 2) {
          if (!f.limb) f.size.set(f.size.x * 2, 0.012, f.size.z * 2);
          else f.size.set(f.size.y, f.size.x, f.size.z);
          f.p.y = ground + f.size.y / 2;
          f.spin = 0;
        }
      }
      box(
        f.p.x,
        f.p.y,
        f.p.z,
        f.size.x,
        f.size.y,
        f.size.z,
        f.color,
        f.angle,
        f.spin ? f.angle : 0,
      );
      if (scroll && f.limb && underTire(tires, pose.matrix.elements, scroll)) {
        boxes.count--;
        f.limb = false;
        f.spin = 0;
        f.size.set(0.25, 0.015, 0.5);
        f.p.y = ground + 0.01;
        f.color = blood;
      }
    }
    boxes.instanceMatrix.needsUpdate = true;
    if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
  }

  const ray = new T.Ray(),
    sphere = new T.Sphere(),
    point = new vector();
  function trace(ray: T.Ray, nearest: number) {
    let victim: Zombie | undefined,
      part = 0;
    for (const a of crowd) {
      if (a.delay > 0 || ray.distanceSqToPoint(a.centers[0]) > 1.8) continue;
      for (let j = 0; j < a.centers.length; j++) {
        if (a.missing & (1 << j)) continue;
        sphere.center.copy(a.centers[j]);
        sphere.radius = j === 0 ? 0.38 : j === 1 ? 0.28 : 0.235;
        sphere.radius *= a.skitter ? skitterHits : a.size;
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
  function hit(start: T.Vector3, end: T.Vector3) {
    ray.origin.copy(start);
    ray.direction.subVectors(end, start).normalize();
    const {victim, part, nearest} = trace(ray,start.distanceToSquared(end));
    let closest=nearest;
    let crow: Eagles["crows"][number] | undefined;
    let giant:Eagle | undefined;
    if (eagles) {
      for (const b of eagles.crows) {
        sphere.center.copy(b.p);
        sphere.radius=.31;
        if (ray.intersectSphere(sphere,point) && start.distanceToSquared(point)<=closest && clearFlight(start,point)) {
          closest=start.distanceToSquared(point);
          crow=b;
        }
      }
      for (const eagle of eagles.live) {
        sphere.center.copy(eagle.p);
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
    burst(a.centers[part], ray.direction, part === 1 ? 14 : 10);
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
        a.centers[part],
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
  function shove(origin: T.Vector3, direction: T.Vector3, reach: number, clear: (p: T.Vector3) => boolean = () => true) {
    for (const a of crowd) {
      // Those clinging to the hull or in a tornado keep hold. Bodies and clubs stay where they are.
      if (a.delay || a.grabbed || a.carrier || a.flight || a.leap || (a.skitter && a.climbing && !airborne(a))) continue;
      const dx = a.x - origin.x, dz = a.z - origin.z, distance = Math.hypot(dx, dz);
      if (distance > reach + 0.2) continue;
      // Aiming at either the chest or the head will do.
      const facing = a.centers.slice(0, 2).some(c => {
        point.subVectors(c, origin);
        return Math.abs(point.y) < 1.5 && point.dot(direction) >= shoveCone * point.length();
      });
      if (!facing || !clear(a.centers[0])) continue;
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
  step(0, 0);
  return {
    step,
    mesh: boxes,
    setEnemies(enabled: boolean) {
      enemies = enabled;
      refresh();
    },
    // People are drawn larger in first person, and zombies stay level with them.
    setFigureScale(scale: number) { figureScale = scale; },
    spawnGroup,
    spawnKind: (kind: EnemyKind) => spawnKind(kind),
    count: (kind: EnemyKind) => kind === "eagles" ? eagles?.live.length ?? 0
      : crowd.filter((a) => !a.delay && kindOf(a) === kind).length,
    // Eagles, and the Crows they have sent to attack.
    get raiders() { return eagles ? [...eagles.members,...eagles.minions.filter(c=>c.phase==="attack")] : []; },
    groundStrike,
    strikeTarget(picker: T.Raycaster, vehicle: T.Object3D) {
      const ray = picker.ray;
      const floor = ray.intersectPlane(new T.Plane(new vector(0,1,0),-roadHeight),new vector());
      const limit = floor ? floor.distanceTo(ray.origin) : Infinity;
      const meshes: T.Mesh[] = [];
      vehicle.traverseVisible(object=>{
        if (object instanceof T.Mesh) meshes.push(object);
      });
      // The crowd shares one moving instance buffer with debris.
      if (owners.length && boxes.visible) {
        boxes.computeBoundingSphere();
        meshes.push(boxes);
      }
      for (const hit of picker.intersectObjects(meshes,false)) {
        if (hit.distance>limit) break;
        const mesh = hit.object as T.Mesh;
        const material = Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
        if (!material?.visible || (material.transparent && !material.opacity)) continue;
        const {x,y,z}=hit.point;
        if (Math.hypot(x,z)>240/1.8) return;
        if (mesh===boxes) {
          const victim=owners[hit.instanceId!];
          if (!victim || victim.delay) continue;
          return {x,y,z,name:victim.skitter ? "Skitter" : "Zombie",victim};
        }
        let name = Math.abs(y)<.25 && tile(0,Math.round(x),Math.round(z),structure.plan)==="patio" ? "Patio" : "Homeship";
        for (let part:T.Object3D|null=mesh; part; part=part.parent) {
          name=struckPart(part.name,part.userData.sections,hit.instanceId,
            part instanceof T.InstancedMesh ? part.count : 1) ?? name;
        }
        return {x,y,z,name};
      }
      if (floor && Math.hypot(floor.x,floor.z)<=240/1.8)
        return {x:floor.x,y:-4.4,z:floor.z,name:"Ground"};
    },
    strikeVictim(a: Zombie) {
      // Keep the bolt on the picked limb, but center the shockwave under the victim.
      if (!a.aboard && !a.grabbed) return lightningBlast(a.x,a.z,a);
      burst(a.centers[0],downward,10);
      kill(a,"LIGHTNING");
    },
    spawnSkitter() {
      return spawnGroup({x: 0, z: -13, heading: 0, count: 1, skitter: true});
    },
    get voices() { return crowd; },
    // The player at this screen. Whatever has hold of them gets a close-up of
    // its own, so leave it out of the crowd.
    set viewer(id: PlayerId) { viewer = id; },
    // Clubs that landed during the last step.
    get blows(): readonly Blow[] { return blows; },
    // A few drops where the jaws close.
    gnaw(a: Zombie) { burst(a.centers[1],downward,3); },
    bite(a: Zombie, source = "DOG", from: Point = a) {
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
    },
    gunshot(source?: {x:number,z:number}) {
      onShot?.(source);
      shotAge = 0;
    },
    hit,
    shove,
    airburst(path:T.Line3,radius:number) {
      return eagles?.proximity(path,radius) ?? false;
    },
    blast(center: T.Vector3, radius: number) {
      flares?.ignite(center);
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
      for (const a of crowd) {
        if (a.delay > 0 || a.centers[0].distanceToSquared(center) > radius * radius) continue;
        burst(a.centers[0], ray.direction.subVectors(a.centers[0], center).normalize(), 12);
        kill(a, "GRENADE");
      }
      // The blast knocks down anyone else perched nearby.
      for (const a of crowd)
        if (!a.delay && !a.haul && (a.under || a.riders) && a.centers[0].distanceTo(center) < radius + 1.5) topple(a);
    },
    get status() {
      return "KILLS " + kills + (timer > 0 ? " · " + feedback : "");
    },
  };
}
