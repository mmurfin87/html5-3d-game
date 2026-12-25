import * as T from "three";
import { clearFlight } from "./birds.ts";
import { capacity, type Weapon } from "./weapons.ts";

export type Foe = {
  delay: number;
  aboard: boolean;
  grabbed: boolean;
  centers: T.Vector3[];
  x?: number;
  z?: number;
  riders?: number;
};
export type Raider = { hp: number; phase: string; p: T.Vector3 };
export type Post = { origin: T.Vector3; yaw: number; weapon: Weapon; down?: number };
// Close enough to matter, so a gunner does not wake every zombie on the horizon.
export const engageRange = 30;
const raiderRange = 40;
export const down = -0.75, up = 0.9;

// Express a direction in the station's own yaw and pitch, within its stops.
export function bearing(post: Post, at: T.Vector3) {
  const dx = at.x - post.origin.x, dy = at.y - post.origin.y, dz = at.z - post.origin.z;
  const range = Math.hypot(dx, dy, dz);
  const turn = Math.atan2(-dx, -dz) - post.yaw;
  const yaw = Math.atan2(Math.sin(turn), Math.cos(turn));
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  if (post.weapon.aa) {
    if (pitch < 0.065) return;
  } else if (Math.abs(yaw) > Math.PI / 2 || pitch < (post.down ?? down) || pitch > up) return;
  return { yaw, pitch, range };
}
// Zombies already aboard would put the ship in the line of fire.
export function foes(post: Post, crowd: readonly Foe[], raiders: readonly Raider[] = [], limit = Infinity, reach = engageRange) {
  if (post.weapon.aa) {
    return raiders.flatMap((raider) => {
      const attacking = raider.hp && ["lineup", "dive", "attack"].includes(raider.phase);
      const b = attacking && bearing(post, raider.p);
      return b && b.range < raiderRange && clearFlight(post.origin, raider.p)
        ? [{ foe: raider as object, at: raider.p, range: b.range }] : [];
    }).sort((a, b) => a.range - b.range).slice(0, limit);
  }
  const near = [];
  for (const foe of crowd) {
    if (foe.delay > 0 || foe.aboard || foe.grabbed) continue;
    // Its parts take working out, so leave that until it is about close enough.
    if (Math.hypot((foe.x ?? post.origin.x) - post.origin.x, (foe.z ?? post.origin.z) - post.origin.z) > 1.5 * reach + 2) continue;
    const at = foe.centers[0];
    if (Math.abs(at.x - post.origin.x) > reach || Math.abs(at.z - post.origin.z) > reach) continue;
    const b = bearing(post, at);
    // Take the legs out from under a heap before picking off the top.
    if (b && b.range < reach) near.push({ foe: foe as object, at, range: b.range - (foe.riders ? 2 : 0) });
  }
  near.sort((a, b) => a.range - b.range);
  const clear = [];
  for (const target of near) {
    if (clearFlight(post.origin, target.at)) clear.push(target);
    if (clear.length >= limit) break;
  }
  return clear;
}

// Skill governs reaction time, turning speed, lead, steadiness and heat discipline.
export class Gunner {
  readonly name: string;
  skill: number;
  hits = 0;
  shots = 0;
  hold = false;
  private foe?: object;
  private at?: T.Vector3;
  private last = new T.Vector3();
  private velocity = new T.Vector3();
  private look = 0;
  private ready = 0;
  private time = 0;
  private cooling = false;
  constructor(name: string, skill: number) {
    this.name = name;
    this.skill = skill;
  }
  get engaged() { return !!this.foe; }
  step(dt: number, post: Post, aim: T.Euler, crowd: readonly Foe[], raiders?: readonly Raider[]) {
    this.time += dt;
    const { weapon } = post, { skill } = this;
    if (weapon.cans.some((c) => !c.rounds && !c.reload)) weapon.replaceCan();
    if (weapon.heat > 97 - 25 * skill) this.cooling = true;
    if (weapon.heat < 35) this.cooling = false;
    if ((this.look -= dt) <= 0) {
      this.look = 0.25;
      const options = this.hold ? [] : foes(post, crowd, raiders, 3);
      const same = options.find((o) => o.foe === this.foe);
      // Finish the current target unless another has come much closer.
      const pick = same && same.range < options[0].range + 6 ? same : options[0];
      if (pick?.foe !== this.foe) {
        this.velocity.setScalar(0);
        this.ready = 0.75 - 0.5 * skill;
        if (pick) this.last.copy(pick.at);
      }
      this.foe = pick?.foe;
      this.at = pick?.at;
      // Between waves, change a partly used can while nothing is near.
      if (!pick && weapon.cans.some((c) => c.rounds < capacity / 2 && !c.reload)) weapon.replaceCan();
    }
    const turn = dt * (1.1 + 2.2 * skill);
    const ease = (now: number, goal: number) => now + Math.max(-turn, Math.min(turn, goal - now));
    if (!this.at) {
      aim.x = ease(aim.x, weapon.aa ? 0.45 : -0.08);
      if (!weapon.aa) aim.y = ease(aim.y, 0.5 * Math.sin(this.time * 0.35));
      return false;
    }
    this.ready -= dt;
    // Observed motion includes the road sliding past the moving truck.
    if (dt > 0) this.velocity.lerp(this.last.clone().sub(this.at).divideScalar(-dt), 1 - Math.exp(-8 * dt));
    this.last.copy(this.at);
    const speed = weapon.aa === "flak" ? 54 : 95;
    const lead = post.origin.distanceTo(this.at) / speed * (0.4 + 0.6 * skill);
    const goal = bearing(post, this.at.clone().addScaledVector(this.velocity, lead));
    if (!goal) return false;
    const wander = 0.04 * (1 - skill);
    const yaw = goal.yaw + wander * Math.sin(this.time * 2.3);
    const pitch = goal.pitch + wander * Math.sin(this.time * 3.1 + 1);
    const swing = Math.atan2(Math.sin(yaw - aim.y), Math.cos(yaw - aim.y));
    aim.y += Math.max(-turn, Math.min(turn, swing));
    aim.x = ease(aim.x, pitch);
    return this.ready <= 0 && !this.cooling &&
      Math.abs(swing) < 0.04 && Math.abs(pitch - aim.x) < 0.04;
  }
}
