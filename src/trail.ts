import { Vector3 } from "three";

const kept = 0.6; // Seconds.
type Creature = { readonly x: number; readonly y: number; readonly z: number };

// Where creatures were a moment ago. A player on a server sees them that much late,
// and aims at where they see them.
export class Trails {
  #time = 0;
  #past = new WeakMap<object, [time: number, x: number, y: number, z: number][]>();
  // Note where everything is, once per tick.
  note(dt: number, creatures: Iterable<[object, Creature]>) {
    this.#time += dt;
    for (const [who, { x, y, z }] of creatures) {
      let past = this.#past.get(who);
      if (!past) this.#past.set(who, past = []);
      past.push([this.#time, x, y, z]);
      while (past[0][0] < this.#time - kept) past.shift();
    }
  }
  // How far from its place now it was this many seconds ago, as far back as anyone knows.
  back(who: object, ago: number, out = new Vector3()) {
    const past = this.#past.get(who);
    out.set(0, 0, 0);
    if (!ago || !past?.length) return out;
    const then = this.#time - ago, now = past.at(-1)!, i = past.findIndex(([t]) => t >= then);
    const b = past[Math.max(0, i)], a = past[Math.max(0, i - 1)], k = b[0] > a[0] ? (then - a[0]) / (b[0] - a[0]) : 1;
    const at = (n: 1 | 2 | 3) => a[n] + (b[n] - a[n]) * Math.max(0, Math.min(1, k)) - now[n];
    return out.set(at(1), at(2), at(3));
  }
}
