import type { Defense } from "./dogs.ts";
import type { CabDoors } from "./doors.ts";
import { Hold, seizable, type Mount } from "./holds.ts";
import type { Position } from "./ship.ts";

// Anything small enough to eat. The pack and the flock describe their own.
export type Animal = Position & Mount & {
  name: string;
  damage: number; // Health lost with each bite.
  effort: number; // Grip shaken off per second.
  health: number;
  exposed: () => boolean; // Out in the open and alive.
  seized: (hold: Hold<Animal>) => void;
  freed: (helper?: string) => void;
  killed: () => void;
  finished: () => void; // Nothing left to show.
};
const mealSeconds = 5;

// Unlike the crew, animals can be killed.
export class Hunt {
  holds: Hold<Animal>[] = [];
  time = 0;
  onSeize?: (a: Animal, by: string) => void;
  onBite?: (a: Animal) => void;
  onFree?: (a: Animal, by: string, helper?: string) => void;
  onKill?: (a: Animal, by: string) => void;
  private spared = new Map<string, number>();
  private animals: () => Animal[];
  constructor(animals: () => Animal[]) { this.animals = animals; }

  get prey() {
    return this.animals().filter((a) => a.exposed() && !this.holds.some((h) => h.victim === a) &&
      !(this.spared.get(a.name)! > this.time));
  }
  // Let go of everything, as when the ship is rebuilt or another save loads.
  clear() {
    for (const h of this.holds) {
      h.release();
      if (h.meal) h.victim.finished();
      else h.victim.freed();
    }
    this.holds = [];
    this.spared.clear();
  }
  step(dt: number, doors: CabDoors, defense?: Defense) {
    this.time += dt;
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
