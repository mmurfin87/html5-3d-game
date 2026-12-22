import { elevation } from "./model.ts";
export const requiredPresses = 8;
export const escapeWindow = 4;
const dropTime = 0.36, seizeTime = 0.16; // Let go from the ceiling, or already in mid-leap.
const recoilTime = 0.32;

type Predator = {
  skitter: boolean; attacking: boolean; surface: number;
  delay: number; grabbed: boolean; grounded: boolean; stun: number;
  deck: number; x: number; y: number; z: number; tuck: number; strike: number;
  prey?: unknown;
};

// Anything clinging to a crew member can be pulled off or shot. One on the
// player's own face can only be thrown off, and the ceiling is out of reach.
export const vulnerable = (a: Pick<Predator,"grabbed"|"prey"|"skitter"|"grounded">) =>
  a.grabbed ? !!a.prey : !a.skitter || a.grounded;

// Leave a living attacker dazed on the floor.
export function throwOff(a: Predator) {
  a.grabbed = false;
  if (a.delay) return;
  if (a.skitter) {
    a.grounded = true;
    a.surface = 0;
    a.tuck = 0.54;
    a.y = elevation(a.deck)+0.65;
  }
  a.stun = 3;
  a.strike = 0;
  a.attacking = false;
}

export class Struggle {
  attacker?: Predator;
  elapsed = 0;
  remaining = escapeWindow;
  presses = 0;
  pried = 0; // Help from others, which lasts through a missed escape.
  helper?: string;
  retries = 0;
  recoil = 0;
  cooldown = 0;
  impact = 0;
  // Where it was when it caught hold.
  from = { x: 0, y: 0, z: 0 };
  private entry = dropTime;

  get active() { return !!this.attacker; }
  get drop() { return Math.min(1, this.elapsed / this.entry); }
  get thrown() { return this.recoil / recoilTime; }

  get effort() { return Math.min(requiredPresses, this.presses + this.pried); }
  private push() {
    this.impact = 1;
    if (this.effort === requiredPresses) this.recoil = recoilTime;
  }

  press() {
    if (!this.active || this.recoil) return;
    this.presses++;
    this.push();
  }
  // Someone else hauls at it. Three good pulls free even a player who does nothing.
  pry(helper: string) {
    if (!this.active || this.recoil || this.drop < 1) return;
    this.pried += 3;
    this.helper = helper;
    this.push();
  }

  step(dt: number, crowd: readonly Predator[], available: boolean) {
    this.cooldown = Math.max(0, this.cooldown-dt);
    this.impact = Math.max(0, this.impact-dt*7);
    if (!this.attacker) {
      if (!available || this.cooldown) return;
      const a = crowd.find(a => a.skitter && !a.prey && a.attacking && !a.grabbed && !a.delay && !a.stun);
      if (!a) return;
      this.attacker = a;
      a.grabbed = true;
      this.from = { x: a.x, y: a.y, z: a.z };
      this.entry = a.surface === Math.PI ? dropTime : seizeTime;
      this.helper = undefined;
      this.elapsed = this.pried = this.presses = this.retries = this.recoil = this.impact = 0;
      this.remaining = escapeWindow;
    }
    const a = this.attacker;
    this.elapsed += dt;
    if (this.recoil) this.recoil = Math.max(0,this.recoil-dt);
    if (a.delay || !available || (this.effort === requiredPresses && !this.recoil)) {
      throwOff(a);
      this.attacker = undefined;
      this.cooldown = 4;
      return;
    }
    if (this.drop === 1 && !this.recoil) {
      this.remaining -= dt;
      if (this.remaining <= 1e-8) {
        this.presses = 0;
        this.remaining = escapeWindow;
        this.retries++;
      }
    }
  }
}
