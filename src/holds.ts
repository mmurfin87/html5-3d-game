import { Matrix4, Object3D, Quaternion, Vector3 } from "three";
import type { Defense } from "./dogs.ts";
import { elevation } from "./model.ts";
import type { Position } from "./ship.ts";
import { throwOff } from "./struggle.ts";

type Boarder = Defense["voices"][number];
// How a skitter clings to someone, in the frame of the person it is holding.
export type Clasp = { frame: Matrix4; wrap: number; snap: number; time: number };

const coil = 0.4, leap = 0.42, embrace = 0.16;
const landing = coil + leap;
// The middle of the skitter's body once it is on someone's back.
const chest = new Vector3(0, 0.6, 0.36);
// Belly to the ceiling and head toward the victim, from upright on their back.
const inverted = new Quaternion().setFromAxisAngle(new Vector3(0, 1, -1).normalize(), Math.PI);
const clamp = (n: number) => Math.max(0, Math.min(1, n));

// One attacker holding one crew member, who cannot walk until it lets go.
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
  private from: Vector3;
  private wounds: number;

  constructor(attacker: Boarder, victim: V) {
    this.attacker = attacker;
    this.victim = victim;
    attacker.grabbed = true;
    attacker.prey = victim;
    const { x, y, z, skitter } = attacker;
    const dx = victim.x - x, dz = victim.z - z;
    if (Math.hypot(dx, dz) > 0.05) attacker.yaw = Math.atan2(dx, dz);
    // Skitters take people from behind. Zombies meet them face to face.
    this.yaw = attacker.yaw + (skitter ? Math.PI : 0);
    this.from = new Vector3(x, y - 0.1, z);
    this.wounds = this.injuries;
    this.pose();
  }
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
    if (!a.skitter) a.strike = 1;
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
    const body = new Object3D();
    this.stance(body);
    body.updateMatrix();
    const end = chest.clone().applyMatrix4(body.matrix), turn = body.quaternion;
    const t = clamp((this.elapsed - coil) / leap), arc = 4 * t * (1 - t);
    const at = this.from.clone().lerp(end, t);
    // Shudder and sink on bent legs, then spring.
    const ready = t ? 0 : clamp(this.elapsed / coil);
    at.y += 0.1 * arc - 0.09 * ready + 0.012 * ready * Math.sin(this.elapsed * 70);
    const start = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), this.yaw).multiply(inverted);
    const spin = start.slerp(turn, t * t * (3 - 2 * t));
    const size = body.scale;
    const frame = new Matrix4().compose(at, spin, size)
      .multiply(new Matrix4().makeTranslation(-chest.x, -chest.y, -chest.z));
    a.clasp = {
      frame, time: this.elapsed, snap: this.snap,
      wrap: this.latched ? clamp((this.elapsed - landing) / embrace) : 0.55 * (1 - t) * (1 - ready),
    };
  }
  release() {
    const a = this.attacker;
    a.clasp = undefined;
    if (a.skitter && !a.delay) {
      // Rejoin the ship's floor graph from the cell where it fell.
      a.waypoint = { deck: this.victim.deck, x: Math.round(this.victim.x), z: Math.round(this.victim.z) };
      a.transit = [];
    }
    if (a.skitter && a.delay) {
      a.surface = 0;
      a.y = elevation(a.deck) + 0.5;
    }
    throwOff(a);
  }
}
