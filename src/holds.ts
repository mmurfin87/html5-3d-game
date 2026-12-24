import { Matrix4, Object3D, Quaternion, Vector3 } from "three";
import type { Defense } from "./dogs.ts";
import type { CabDoors } from "./doors.ts";
import { elevation } from "./model.ts";
import type { Position } from "./ship.ts";
import { crawlPose, underside } from "./skitter.ts";
import { exposed } from "./exposure.ts";
import { canGrip, throwOff } from "./struggle.ts";

type Boarder = Defense["voices"][number];
// How a skitter clings to someone, in the frame of the person it is holding.
export type Clasp = { frame: Matrix4; wrap: number; snap: number; time: number };

// It has already leapt and touched them. All that is left is to clamp on.
const landing = 0.2, embrace = 0.16;
const reach = 0.55;
// The middle of the skitter's body once it is on someone's back.
const chest = new Vector3(0, 0.6, 0.36);
// A skitter lies along an animal's spine with its head toward theirs.
const astride = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 1).normalize(), Math.PI);
// Pets and birds, as opposed to people.
export const isAnimal = (p: object) => "spine" in p;
export type Mount = { size: number; spine: number }; // Skitter scale, and height of the back.
const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function seizable(a: Boarder, victim: Position, doors: CabDoors) {
  if (!a.attacking || a.grabbed || a.delay || a.stun || !canGrip(a)) return false;
  // A skitter only attacks once its leap has met them.
  return a.skitter || a.aboard && !a.climbing && a.deck === victim.deck &&
    Math.hypot(a.x - victim.x, a.z - victim.z) <= 1 && !doors.blocksSkitter(a, victim, 0.14, a.deck);
}

// One attacker holding one victim, who cannot walk until it lets go.
export class Hold<V extends Position = Position> {
  attacker: Boarder;
  victim: V;
  elapsed = 0;
  grip = 1;
  bites = 0;
  yaw: number;
  // First-person view draws the crew a little larger.
  scale = 1;
  helper?: string;
  // Seconds spent eating, once the victim is dead.
  meal = 0;
  private mount?: Mount;
  private from: Vector3;
  private wounds: number;
  private start: Quaternion;

  constructor(attacker: Boarder, victim: V, mount?: Mount) {
    this.mount = mount;
    this.attacker = attacker;
    this.victim = victim;
    attacker.grabbed = true;
    attacker.prey = victim;
    const { x, y, z, skitter } = attacker;
    const crawl = crawlPose(attacker);
    this.from = new Vector3(x, y, z).add(new Vector3(0, 0.1, 0).applyQuaternion(crawl));
    this.start = crawl.multiply(astride);
    if (skitter) Object.assign(attacker, { deck: victim.deck, aboard: true, climbing: false, search: undefined, pose: undefined });
    const dx = victim.x - x, dz = victim.z - z;
    if (Math.hypot(dx, dz) > 0.05) attacker.yaw = Math.atan2(dx, dz);
    // Skitters take people from behind. Zombies meet them face to face.
    this.yaw = attacker.yaw + (skitter ? Math.PI : 0);
    this.wounds = this.injuries;
    this.pose();
  }
  // For a copy of this somewhere else, along with who holds whom.
  record() {
    const { grip, yaw, helper, meal, from, start } = this;
    return { grip, yaw, helper, meal, from: from.toArray(), start: start.toArray() };
  }
  follow({ grip, yaw, helper, meal, from, start }: ReturnType<Hold["record"]>) {
    Object.assign(this, { grip, yaw, helper, meal });
    this.from.fromArray(from);
    this.start.fromArray(start);
  }
  // Show it as it is this long after it began.
  show(elapsed: number) {
    this.elapsed = elapsed;
    this.pose();
  }
  get kind(): "skitter" | "zombie" { return this.attacker.skitter ? "skitter" : "zombie"; }
  private get injuries() {
    let n = Number(this.attacker.wounded);
    for (let bits = this.attacker.missing; bits; bits &= bits - 1) n++;
    return n;
  }
  get latched() { return !this.attacker.skitter || this.elapsed >= landing; }
  private get rhythm() { return this.attacker.skitter ? 1.15 : 1.5; }
  // Seconds since the first bite. Negative until the jaws reach the head.
  private get chewing() { return this.elapsed - (this.attacker.skitter ? landing : 0) - 0.65; }
  get snap() {
    if (this.chewing < -0.5 * this.rhythm) return 0;
    return Math.max(0, Math.cos(2 * Math.PI * this.chewing / this.rhythm)) ** 4;
  }
  // The victim staggers, and whatever is on their back goes with them.
  stance(body: Object3D) {
    const { victim: v, elapsed: t } = this;
    const fight = this.latched ? Math.min(1, (t - (this.attacker.skitter ? landing : 0)) / 0.2) : 0;
    const jolt = this.latched && this.attacker.skitter ? Math.exp(-(t - landing) * 7) : 0;
    body.position.set(v.x, elevation(v.deck) + 0.045, v.z);
    body.rotation.set(-0.3 * jolt - 0.09 * fight * (1 + Math.sin(t * 3.1)) , this.yaw + 0.16 * fight * Math.sin(t * 2.3),
      0.13 * fight * Math.sin(t * 5.2), "YXZ");
    body.scale.setScalar(this.scale);
  }
  // Animals thrash on the floor under a skitter, or dangle from a zombie's hands.
  brace(body: Object3D) {
    const { victim: v, attacker: a, elapsed: t } = this;
    const heading = this.yaw + (a.skitter ? Math.PI : 0);
    const fight = this.latched && !this.meal ? 1 : 0;
    body.position.set(v.x, elevation(v.deck) + 0.025, v.z);
    if (!a.skitter) {
      body.position.x = a.x + 0.42 * a.size * Math.sin(a.yaw);
      body.position.z = a.z + 0.42 * a.size * Math.cos(a.yaw);
      body.position.y += 1.05 * a.size;
    }
    body.rotation.set(0, heading + 0.22 * fight * Math.sin(t * 11), 0.2 * fight * Math.sin(t * 17), "YXZ");
  }
  // Where the skitter's body ends up, and which way round.
  private get perch() {
    const body = new Object3D();
    if (!this.mount) {
      this.stance(body);
      body.updateMatrix();
      return { at: chest.clone().applyMatrix4(body.matrix), turn: body.quaternion, size: this.scale };
    }
    const { size, spine } = this.mount;
    this.brace(body);
    body.rotation.x = -0.32;
    const turn = body.quaternion.clone().multiply(astride);
    const at = body.position.clone().add(new Vector3(0, spine, 0))
      .add(new Vector3(0, 0, chest.z * size).applyQuaternion(turn));
    return { at, turn, size };
  }
  // How much of the meal is left to draw.
  get remains() { return 1 - 0.85 * Math.min(1, this.meal / 5); }
  loosen(amount: number, helper?: string) {
    if (!this.latched) return;
    this.grip -= amount;
    if (helper) this.helper = helper;
  }
  // Returns true each time the jaws close.
  step(dt: number, effort: number) {
    const a = this.attacker, before = this.chewing;
    this.elapsed += dt;
    a.phase += dt * 5;
    if (!a.skitter) {
      a.strike = 0;
      a.maul = this.snap;
      // Step in until the victim is within arm's reach.
      const dx = this.victim.x - a.x, dz = this.victim.z - a.z, distance = Math.hypot(dx, dz);
      const stride = Math.min(2 * dt, distance - reach);
      if (stride > 0) {
        a.x += dx * stride / distance;
        a.z += dz * stride / distance;
      }
    }
    if (this.latched) {
      this.grip -= dt * effort;
      // Shots and blows shake it loose.
      this.grip -= 0.18 * Math.max(0, this.injuries - this.wounds);
      this.wounds = this.injuries;
      if (a.skitter) {
        a.x = this.victim.x + 0.3 * Math.sin(this.yaw);
        a.z = this.victim.z + 0.3 * Math.cos(this.yaw);
      }
    }
    this.pose();
    const beats = (t: number) => Math.floor(t / this.rhythm);
    const bit = this.chewing >= 0 && beats(this.chewing) !== beats(before);
    if (bit) this.bites++;
    return bit;
  }
  private pose() {
    const a = this.attacker;
    if (!a.skitter || a.delay) return;
    const { at: end, turn, size: full } = this.perch;
    const t = clamp(this.elapsed / landing);
    const at = this.from.clone().lerp(end, t);
    const spin = this.start.clone().slerp(turn, t * t * (3 - 2 * t));
    const size = this.mount ? 0.85 + (full - 0.85) * t : full;
    const frame = new Matrix4().compose(at, spin, new Vector3(size, size, size))
      .multiply(new Matrix4().makeTranslation(-chest.x, -chest.y, -chest.z));
    a.clasp = {
      frame, time: this.elapsed, snap: this.snap,
      wrap: this.latched ? clamp((this.elapsed - landing) / embrace) : 0.55 * (1 - t),
    };
  }
  // A skitter that has eaten its fill springs back to the ceiling.
  release(fed = false) {
    const a = this.attacker;
    a.clasp = undefined;
    if (a.skitter && !a.delay) {
      a.x = this.victim.x;
      a.z = this.victim.z;
      a.wallTurn = 0;
      // Rejoin the ship's floor graph from the cell where it fell.
      a.waypoint = { deck: this.victim.deck, x: Math.round(this.victim.x), z: Math.round(this.victim.z) };
      a.transit = [];
    }
    if (a.skitter && a.delay) {
      a.surface = 0;
      a.y = elevation(a.deck) + 0.5;
    }
    throwOff(a);
    if (fed && a.skitter && !a.delay && exposed(a)) a.stun = 0;
    else if (fed && a.skitter && !a.delay) {
      a.grounded = false;
      a.stun = 0;
      a.tuck = 1;
      a.transit = [{ x: a.waypoint.x, z: a.waypoint.z, y: underside(a.waypoint.deck, a.waypoint.x), yaw: a.yaw, tilt: Math.PI, turn: 0 }];
    }
  }
}
