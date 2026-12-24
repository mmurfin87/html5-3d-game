import type { Defense } from "./dogs.ts";
import type { CabDoors } from "./doors.ts";
import { Hold, seizable, type Mount } from "./holds.ts";
import type { Position } from "./ship.ts";
import type { Eagle } from "./birds.ts";
import { Snatch } from "./snatch.ts";

// Anything small enough to eat. The pack and the flock describe their own.
export type Animal = Position & Mount & {
  name: string;
  damage: number; // Health lost with each bite.
  effort: number; // Grip shaken off per second.
  health: number;
  exposed: () => boolean; // Out in the open and alive.
  seized: (hold: Hold<Animal> | Snatch<Animal>) => void;
  freed: (helper?: string) => void;
  killed: () => void;
  taken?: () => void; // Carried off by an eagle. Wait at home, unseen, until freed.
  finished: () => void; // Nothing left to show.
};
const mealSeconds = 5;

// Unlike the crew, animals can be killed.
export class Hunt {
  holds: Hold<Animal>[] = [];
  // Animals in an eagle's talons, or already carried off.
  snatches: Snatch<Animal>[] = [];
  time = 0;
  onSeize?: (a: Animal, by: string) => void;
  onBite?: (a: Animal) => void;
  onFree?: (a: Animal, by: string, helper?: string) => void;
  onKill?: (a: Animal, by: string) => void;
  onTaken?: (a: Animal) => void;
  onHome?: (a: Animal) => void;
  private spared = new Map<string, number>();
  private animals: () => Animal[];
  constructor(animals: () => Animal[]) { this.animals = animals; }

  get prey() {
    return this.animals().filter((a) => a.exposed() && !this.holds.some((h) => h.victim === a) && !this.snatches.some((h) => h.victim === a) &&
      !(this.spared.get(a.name)! > this.time));
  }
  // The struggles someone standing here can lend a hand with.
  within(p: Position, doors: CabDoors) {
    return [...this.holds, ...this.snatches].filter((h) => h.latched && !h.meal && h.victim.deck === p.deck &&
      Math.hypot(p.x - h.victim.x, p.z - h.victim.z) < 1.8 && !doors.blocksSkitter(p, h.victim, 0.15, p.deck));
  }
  // Let go of everything, as when the ship is rebuilt or another save loads.
  clear() {
    for (const h of this.holds) {
      h.release();
      if (h.meal) h.victim.finished();
      else h.victim.freed();
    }
    for (const h of this.snatches) {
      h.release();
      h.victim.freed();
    }
    this.holds = [];
    this.snatches = [];
    this.spared.clear();
  }
  private raid(dt: number, eagles: readonly Eagle[]) {
    for (const e of eagles) {
      if (!e.clutching || e.catch!.kind !== "animal" || this.snatches.some((h) => h.attacker === e && h.phase !== "gone")) continue;
      const victim = this.prey.find((p) => p === e.catch!.victim);
      if (!victim) { e.letGo(); continue; }
      const hold = new Snatch(e, victim, 2 * victim.effort);
      this.snatches.push(hold);
      victim.seized(hold);
      this.onSeize?.(victim, "eagle");
    }
    this.snatches = this.snatches.filter((h) => {
      const { victim: v } = h, turn = h.step(dt);
      if (!turn) return true;
      if (turn === "taken") {
        v.taken?.();
        this.onTaken?.(v);
        return true;
      }
      if (turn === "fell") v.health = Math.max(0.1, v.health - 0.3);
      this.spared.set(v.name, this.time + 5);
      v.freed(h.helper);
      if (turn === "home") this.onHome?.(v);
      else this.onFree?.(v, "eagle", h.helper);
      return false;
    });
  }
  step(dt: number, doors: CabDoors, defense?: Defense, eagles: readonly Eagle[] = []) {
    this.time += dt;
    this.raid(dt, eagles);
    const voices = defense?.voices ?? [];
    const kind = (a: { skitter: boolean }) => a.skitter ? "skitter" : "zombie";
    for (const a of voices) {
      if (!a.prey || !a.attacking) continue;
      const victim = this.prey.find((p) => p === a.prey);
      if (!victim || !seizable(a, victim, doors)) continue;
      const hold = new Hold(a, victim, victim);
      this.holds.push(hold);
      victim.seized(hold);
      this.onSeize?.(victim, kind(a));
    }
    for (const { attacker, victim } of defense?.blows ?? []) {
      const v = this.animals().find((p) => p === victim);
      if (!v?.exposed() || this.holds.some((h) => h.victim === v)) continue;
      v.health = Math.max(0, v.health - 1.6 * v.damage);
      this.onBite?.(v);
      if (v.health) continue;
      v.killed();
      this.onKill?.(v, kind(attacker));
      v.finished();
    }
    this.holds = this.holds.filter((h) => {
      const { victim: v, attacker: a } = h;
      const alive = voices.includes(a) && !a.delay;
      if (alive) {
        if (h.meal) h.meal += dt;
        if (h.step(dt, h.meal ? 0 : v.effort * (a.skitter ? 1 : 1.6))) {
          defense!.gnaw(a);
          this.onBite?.(v);
          if (!h.meal) v.health = Math.max(0, v.health - v.damage * (a.skitter ? 1 : 0.7));
          if (!v.health && !h.meal) {
            h.meal = dt;
            v.killed();
            this.onKill?.(v, kind(a));
          }
        }
        if (h.meal ? h.meal < mealSeconds && h.grip > 0 : h.grip > 0) return true;
      }
      if (h.meal) {
        h.release(h.meal >= mealSeconds);
        v.finished();
        return false;
      }
      h.release();
      this.spared.set(v.name, this.time + 5);
      v.freed(h.helper);
      this.onFree?.(v, kind(a), h.helper);
      return false;
    });
  }
}
