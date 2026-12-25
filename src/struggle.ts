import type { CabDoors } from "./doors.ts";
import { gaitOf } from "./gait.ts";
import { elevation } from "./model.ts";
import type { PlayerId } from "./player.ts";
import type { Position } from "./ship.ts";
import type { Snatch } from "./snatch.ts";
export const requiredPresses = 8;
export const escapeWindow = 4;
export const deadSeconds = 5; // From losing a struggle to waking up in bed.
const respite = 1.5; // Each pull from someone else leaves at least this long for the next.
const reprieve = 8; // And how long before anything can catch them after that.
const seizeTime = 0.16; // It is already in mid-leap.
const recoilTime = 0.32;
const roadDeck = -2;

// Further apart in height than this, nobody can be reached. It is a step or two of a
// staircase, and well short of a storey.
export const reachUp = 1.2;
type Predator = {
  skitter: boolean; attacking: boolean; surface: number;
  delay: number; grabbed: boolean; grounded: boolean; stun: number;
  deck: number; x: number; y: number; z: number; rise?: number; tuck: number; strike: number;
  prey?: unknown;
  mark?: PlayerId;
  aboard: boolean; climbing: boolean; missing: number; size: number; face: number; maul: number;
  club?: unknown; fetch?: unknown; carrier?: unknown;
};
// An eagle is not one of the horde. It lets go, or carries off whoever could not get loose.
type Raptor = { readonly clutching: boolean; readonly p: { x: number; y: number; z: number }; letGo(): void; carryOff(): void };
// Someone who did not escape in time, and how long ago. An eagle flies away with them.
export type Loss = { readonly by: "eagle" | "skitter" | "zombie"; elapsed: number; readonly raptor?: Raptor; flight?: Snatch };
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
  pried = 0; // Help from others.
  helper?: string;
  lost?: Loss;
  recoil = 0;
  cooldown = 0;
  impact = 0;
  // Where it was when it caught hold.
  from = { x: 0, y: 0, z: 0 };

  get active() { return !!this.attacker; }
  // Held fast, or past fighting back.
  get helpless() { return !!this.attacker || !!this.lost; }
  // Nothing has hold of them, and they have had a moment to recover.
  get ready() { return !this.helpless && !this.cooldown; }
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
    this.remaining = Math.max(this.remaining, respite);
    this.push();
  }

  private begin(a: Predator | Raptor, from: { x: number; y: number; z: number }) {
    this.attacker = a;
    this.from = { x: from.x, y: from.y, z: from.z };
    this.helper = undefined;
    this.elapsed = this.pried = this.presses = this.recoil = this.impact = 0;
    this.remaining = escapeWindow;
  }
  // On a copy of a server's world, carry on until it says what became of them.
  coast(dt: number) {
    this.impact = Math.max(0, this.impact - dt * 7);
    if (this.lost) this.lost.elapsed += dt;
    if (!this.attacker) return;
    this.elapsed += dt;
    if (this.recoil && !(this.recoil = Math.max(0, this.recoil - dt))) this.attacker = undefined;
    else if (this.drop === 1 && !this.recoil) this.remaining = Math.max(0, this.remaining - dt);
  }
  // An eagle has landed on the player. Something else may have got there first.
  seize(a: Raptor) {
    if (!this.ready) a.letGo();
    else this.begin(a, a.p);
  }

  // Out of time.
  private lose(a: Predator | Raptor) {
    this.attacker = undefined;
    this.recoil = this.impact = 0;
    if ("letGo" in a) {
      a.carryOff();
      this.lost = { by: "eagle", elapsed: 0, raptor: a };
      return;
    }
    throwOff(a);
    a.stun = 1; // It lingers over them for a moment, unhurt.
    this.lost = { by: a.skitter ? "skitter" : "zombie", elapsed: 0 };
  }
  // Back on their feet, or at least in their bed.
  revive() {
    this.lost = undefined;
    this.cooldown = reprieve;
  }

  // Skitters have already leapt, and take hold of whoever they landed nearest.
  // A zombie has to be close enough to lay hands on them.
  private caught(a: Predator, player?: Position, doors?: CabDoors, others: readonly Position[] = [], rise = 0) {
    if (!a.attacking || a.prey || a.grabbed || a.delay || a.stun || !canGrip(a)) return false;
    // On another floor of a building.
    if (!a.aboard && Math.abs((a.rise ?? 0) - rise) > reachUp) return false;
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
  // `rise` is how far up a building they are.
  step(dt: number, crowd: readonly Predator[], available: boolean, player?: Position, doors?: CabDoors, others?: readonly Position[], rise = 0) {
    this.cooldown = Math.max(0, this.cooldown-dt);
    this.impact = Math.max(0, this.impact-dt*7);
    if (!this.attacker) {
      if (!available || !this.ready) return;
      const a = crowd.find(a => this.caught(a, player, doors, others, rise));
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
      if (this.remaining <= 1e-8) this.lose(a);
    }
  }
}

// Everyone who could be caught this tick, each with their own struggle.
export type Catchable = { readonly id: PlayerId; readonly struggle: Struggle; readonly at: Position; readonly available: boolean; readonly doors?: CabDoors; readonly rise?: number };
export function stepStruggles(dt: number, crowd: readonly Predator[], people: readonly Catchable[]) {
  const free = people.filter(p => p.available && p.struggle.ready);
  for (const p of people) {
    p.struggle.step(dt, crowd, p.available, p.at, p.doors, free.filter(o => o !== p).map(o => o.at), p.rise);
    const { attacker } = p.struggle;
    if (attacker && !("letGo" in attacker)) attacker.mark = p.id;
  }
}
