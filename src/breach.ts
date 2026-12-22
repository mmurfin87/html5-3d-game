import type { Crew } from "./crew.ts";
import type { Defense } from "./dogs.ts";
import { flat, nearest } from "./dogRoutes.ts";
import type { CabDoors } from "./doors.ts";
import { record } from "./experiences.ts";
import type { Position } from "./ship.ts";

type Leaf = CabDoors["leaves"][number];
type Raider = Defense["voices"][number];
type Grip = { attacker: object; victim: Position & { name: string }; meal?: number };
// How badly it turned out, and what that costs in trust and in affection.
const costs = { close: [0.2, 0.04], boarded: [0.4, 0.08], hurt: [0.6, 0.12] } as const;
export type Outcome = keyof typeof costs;
export const sight = 9; // As far as anyone notices what happens on their deck.
const patience = 90; // Seconds before people make up their minds regardless.

type Breach = {
  who: string; victim: string; since: number;
  doors: Set<Leaf>;
  witnesses: Set<string>;
  aboard: Set<Raider>; // Already inside, so not this person's doing.
  entered: Set<Raider>;
  hurt: boolean;
  died: boolean;
};

// A door left open during a lockdown, everything that came through it, and what
// the others think of whoever did it.
export class Breaches {
  open: Breach[] = [];
  private crew: Crew;
  constructor(crew: Crew) { this.crew = crew; }
  reset() { this.open = []; }

  private inside(voices: readonly Raider[]) {
    const { map, lockdown } = this.crew;
    return voices.filter((a) => a.aboard && !a.climbing && !a.delay && !lockdown.outside(nearest(map.nodes, a)));
  }
  begin(who: string, victim: string, door: Leaf, voices: readonly Raider[]) {
    const old = this.open.find((b) => b.who === who && b.victim === victim);
    if (old) { old.doors.add(door); return; }
    this.open.push({
      who, victim, since: this.crew.time, doors: new Set([door]), witnesses: new Set(),
      aboard: new Set(this.inside(voices)), entered: new Set(), hurt: false, died: false,
    });
    return true;
  }
  step(voices: readonly Raider[], grips: readonly Grip[]) {
    if (!this.open.length) return;
    const { crew } = this, inside = this.inside(voices);
    this.open = this.open.filter((b) => {
      const doors = [...b.doors], ajar = doors.some((d) => d.ajar);
      crew.members.forEach((m, i) => {
        if (ajar && m.name !== b.who && !crew.asleep(i) && doors.some((d) => d.deck === m.deck && flat(d, m) < sight)) b.witnesses.add(m.name);
      });
      if (ajar) for (const a of inside) if (!b.aboard.has(a)) b.entered.add(a);
      for (const g of grips) {
        if (g.victim.name === b.victim) b.died ||= !!g.meal;
        else if (g.victim.name !== b.who && b.entered.has(g.attacker as Raider)) b.hurt = true;
      }
      const loose = inside.some((a) => b.entered.has(a));
      if (crew.time - b.since < patience && (ajar || loose || grips.some((g) => g.victim.name === b.victim))) return true;
      const outcome: Outcome = b.hurt ? "hurt" : b.entered.size ? "boarded" : "close";
      for (const m of crew.members) {
        if (!b.witnesses.has(m.name)) continue;
        this.judge(m.name, b.who, b.victim, outcome, !b.died);
        (m.facts ??= {})[["breach", b.who, b.victim, outcome, b.died ? "died" : "saved"].join(":")] = crew.time;
      }
      return false;
    });
  }
  // People forgive more when it saved someone they love. Nobody blames their own rescuer.
  judge(name: string, who: string, victim: string, outcome: Outcome, saved: boolean, share = 1) {
    const { crew } = this, i = crew.members.findIndex((m) => m.name === name);
    if (i < 0 || name === who || name === victim) return;
    const love = crew.members[i].bonds[victim]?.affection ?? 0.5;
    const anger = share * (saved ? 1 - 0.7 * love : 1), [trust, affection] = costs[outcome];
    crew.experience(i, who, "Let down by", -affection * anger, -trust * anger);
  }
  note(i: number, victim: string, door: Leaf) {
    const m = this.crew.members[i];
    record(m.journal, { time: this.crew.time, actor: m.name, kind: "Broke lockdown", other: "Left the " + door.name + " door open for " + (victim === "Player" ? "you" : victim), at: m.anchor, changes: {} });
  }
}
