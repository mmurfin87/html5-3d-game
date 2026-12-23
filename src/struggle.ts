import type { CabDoors } from "./doors.ts";
import { gaitOf } from "./gait.ts";
import { elevation } from "./model.ts";
import type { PlayerId } from "./player.ts";
import type { Position } from "./ship.ts";
export const requiredPresses = 8;
export const escapeWindow = 4;
const seizeTime = 0.16; // It is already in mid-leap.
const recoilTime = 0.32;
const roadDeck = -2;

type Predator = {
  skitter: boolean; attacking: boolean; surface: number;
  delay: number; grabbed: boolean; grounded: boolean; stun: number;
  deck: number; x: number; y: number; z: number; tuck: number; strike: number;
  prey?: unknown;
  mark?: PlayerId;
  aboard: boolean; climbing: boolean; missing: number; size: number; face: number; maul: number;
  club?: unknown; fetch?: unknown; carrier?: unknown;
};
// An eagle is not one of the horde, and simply lets go.
type Raptor = { readonly clutching: boolean; readonly p: { x: number; y: number; z: number }; letGo(): void };
export const captor = (a: { skitter: boolean } | Raptor) => "letGo" in a ? "eagle" : a.skitter ? "skitter" : "zombie";
export const article = (name: string) => (/^[aeiou]/.test(name) ? "an " : "a ") + name;
// A zombie with its hands full swings what it is holding, and one with no limbs cannot hang on.
export const canGrip = (a: Pick<Predator, "skitter" | "missing" | "club" | "fetch" | "carrier">) =>
  a.skitter || (!a.club && !a.fetch && !a.carrier && gaitOf(a.missing) !== "stump");

// Anything clinging to a crew member can be pulled off or shot. One on the
// player's own face can only be thrown off, and the ceiling is out of reach.
export const vulnerable = (a: Pick<Predator,"grabbed"|"prey"|"skitter"|"grounded">) =>
  a.grabbed ? !!a.prey : !a.skitter || a.grounded;

// Leave a living attacker dazed on the floor.
export function throwOff(a: Predator) {
  a.grabbed = false;
  a.maul = 0;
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
  attacker?: Predator | Raptor;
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

  get active() { return !!this.attacker; }
  // Nothing has hold of them, and they have had a moment to recover.
  get ready() { return !this.attacker && !this.cooldown; }
  get drop() { return Math.min(1, this.elapsed / seizeTime); }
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
  // Someone else hauls at it. Three good pulls by the crew free even a player who
  // does nothing. Another player's presses count the same as the victim's own.
  pry(helper: string, pull = 3) {
    if (!this.active || this.recoil || this.drop < 1) return;
    this.pried += pull;
    this.helper = helper;
    this.push();
  }

  private begin(a: Predator | Raptor, from: { x: number; y: number; z: number }) {
    this.attacker = a;
    this.from = { x: from.x, y: from.y, z: from.z };
    this.helper = undefined;
    this.elapsed = this.pried = this.presses = this.retries = this.recoil = this.impact = 0;
    this.remaining = escapeWindow;
  }
  // An eagle has landed on the player. Something else may have got there first.
  seize(a: Raptor) {
    if (this.attacker || this.cooldown) a.letGo();
    else this.begin(a, a.p);
  }

  // Skitters have already leapt, and take hold of whoever they landed nearest.
  // A zombie has to be close enough to lay hands on them.
  private caught(a: Predator, player?: Position, doors?: CabDoors, others: readonly Position[] = []) {
    if (!a.attacking || a.prey || a.grabbed || a.delay || a.stun || !canGrip(a)) return false;
    if (a.skitter) {
      const deck = a.aboard ? a.deck : roadDeck;
      const apart = (p: Position) => p.deck === deck ? Math.hypot(a.x - p.x, a.z - p.z) : Infinity;
      return !player || !others.some(p => apart(p) < apart(player));
    }
    const deck = a.aboard ? a.deck : roadDeck;
    if (a.y - elevation(deck) > 0.6) return false; // Up on a heap of others.
    return !!player && !a.climbing && deck === player.deck && Math.hypot(a.x - player.x, a.z - player.z) <= 1 &&
      !(a.aboard && doors?.blocksSkitter(a, player, 0.14, deck));
  }

  // `others` are the other players it could have caught instead.
  step(dt: number, crowd: readonly Predator[], available: boolean, player?: Position, doors?: CabDoors, others?: readonly Position[]) {
    this.cooldown = Math.max(0, this.cooldown-dt);
    this.impact = Math.max(0, this.impact-dt*7);
    if (!this.attacker) {
      if (!available || this.cooldown) return;
      const a = crowd.find(a => this.caught(a, player, doors, others));
      if (!a) return;
      a.grabbed = true;
      this.begin(a, { x: a.x, y: a.y + (a.skitter ? 0 : 1.6 * a.size), z: a.z });
    }
    const a = this.attacker!, gone = "letGo" in a ? !a.clutching : a.delay;
    this.elapsed += dt;
    if (this.recoil) this.recoil = Math.max(0,this.recoil-dt);
    if (gone || !available || (this.effort === requiredPresses && !this.recoil)) {
      if ("letGo" in a) a.letGo(); else throwOff(a);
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

// Everyone who could be caught this tick, each with their own struggle.
export type Catchable = { readonly id: PlayerId; readonly struggle: Struggle; readonly at: Position; readonly available: boolean; readonly doors?: CabDoors };
export function stepStruggles(dt: number, crowd: readonly Predator[], people: readonly Catchable[]) {
  const free = people.filter(p => p.available && p.struggle.ready);
  for (const p of people) {
    p.struggle.step(dt, crowd, p.available, p.at, p.doors, free.filter(o => o !== p).map(o => o.at));
    const { attacker } = p.struggle;
    if (attacker && !("letGo" in attacker)) attacker.mark = p.id;
  }
}
