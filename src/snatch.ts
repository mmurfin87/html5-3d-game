import { Object3D, Vector3 } from "three";
import type { Eagle } from "./birds.ts";
import { elevation } from "./model.ts";
import type { Position } from "./ship.ts";

export const awaySeconds = 60;
// What each step of a snatch can lead to.
export type Turn = "free" | "taken" | "fell" | "home" | undefined;

// An eagle's hold on one of the crew or an animal, until they get loose or are
// carried off. Drawn and pulled at in the same way as a boarder's Hold.
export class Snatch<V extends Position = Position> {
  readonly kind = "eagle";
  readonly attacker: Eagle;
  readonly victim: V;
  // Falling only happens if the eagle is lost on its way up.
  phase: "grip" | "lift" | "fall" | "gone" = "grip";
  elapsed = 0;
  grip = 1;
  helper?: string;
  scale = 1;
  readonly meal = 0;
  readonly remains = 1;
  // How far the victim has been carried from where they stood.
  readonly offset = new Vector3();
  private yaw: number;
  private readonly slip: number; // Grip lost each second to struggling alone.
  private drop = { height: 1, speed: 0 };
  private away = awaySeconds;

  // Chance is how likely the victim is to get loose without any help.
  constructor(attacker: Eagle, victim: V, chance: number, random = Math.random) {
    this.attacker = attacker;
    this.victim = victim;
    this.yaw = Math.atan2(attacker.v.x, attacker.v.z);
    this.slip = (random() < chance ? 1 / (0.4 + 0.5 * random()) : 0.5) / attacker.liftDelay;
  }
  // For a copy of this somewhere else, along with who holds whom.
  record() {
    const { phase, grip, helper, yaw } = this;
    return { phase, grip, helper, yaw };
  }
  follow({ phase, grip, helper, yaw }: ReturnType<Snatch["record"]>) { Object.assign(this, { phase, grip, helper, yaw }); }
  // Out of reach once off the ground.
  get latched() { return this.phase === "grip"; }
  // There is little time, so each pull counts for more than on a boarder.
  loosen(amount: number, helper?: string) {
    if (!this.latched) return;
    this.grip -= amount * (this.attacker.catch?.kind === "animal" ? 2.5 : 1.7);
    if (helper) this.helper = helper;
  }
  release() {
    if (this.attacker.catch?.victim === this.victim) this.attacker.letGo();
  }
  step(dt: number): Turn {
    const { attacker: a, offset } = this, holding = a.catch?.victim === this.victim;
    this.elapsed += dt;
    if (this.phase === "grip") {
      this.grip -= dt * this.slip;
      if (holding && a.phase === "carry") this.phase = "lift";
      else if (!holding || this.grip <= 0) {
        this.release();
        return "free";
      }
    }
    if (this.phase === "lift") {
      if (holding && a.phase === "nest") {
        this.phase = "gone";
        a.catch = undefined;
        return "taken";
      }
      if (holding) offset.subVectors(a.p, a.goal);
      else {
        this.phase = "fall";
        this.drop.height = Math.max(0.01, offset.y);
      }
    } else if (this.phase === "fall") {
      const before = Math.max(0.01, offset.y);
      this.drop.speed += 14 * dt;
      offset.y = Math.max(0, offset.y - this.drop.speed * dt);
      // Come down where they were taken from, rather than over the side.
      offset.x *= offset.y / before;
      offset.z *= offset.y / before;
      if (!offset.y) return "fell";
    } else if (this.phase === "gone" && (this.away -= dt) <= 0) return "home";
  }
  private place(body: Object3D, lift: number) {
    const { victim: v, offset: o } = this;
    body.position.set(v.x + o.x, elevation(v.deck) + lift + o.y, v.z + o.z);
  }
  // People stagger under the talons, then dangle from them.
  stance(body: Object3D) {
    const t = this.elapsed, up = this.latched ? 0 : 1;
    this.place(body, 0.045);
    body.rotation.set((0.1 + 0.15 * up) * Math.sin(t * 3.1), this.yaw + Math.PI + 0.16 * Math.sin(t * 2.3),
      0.12 * Math.sin(t * 5.2), "YXZ");
    body.scale.setScalar(this.scale);
  }
  brace(body: Object3D) {
    const t = this.elapsed;
    this.place(body, 0.025);
    body.rotation.set(this.latched ? 0 : 0.25, this.yaw + 0.22 * Math.sin(t * 11), 0.2 * Math.sin(t * 17), "YXZ");
  }
}
