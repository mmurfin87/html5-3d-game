import { clubPose, ease, gaitOf, prone } from "./gait.ts";
import type { Zombie } from "./horde.ts";

// How zombies carry on by themselves. A server and the browsers on it follow the same
// rules, so the server only has to tell of a zombie when it does something else: its
// movements here, and what it senses in `menace.ts`.

// Its strides, blows and falls all follow from what it is doing.
export function express(a: Zombie, dt: number) {
  a.lean += (Number(!!a.sprint && !a.attacking) - a.lean) * (1 - Math.exp(-8 * dt));
  a.strike += (Number(a.attacking) - a.strike) * (1 - Math.exp(-12 * dt));
}
export const reel = (a: Zombie, dt: number) => { a.lean += (-1.8 - a.lean) * (1 - Math.exp(-14 * dt)); };
export const swingSeconds = 1.25;

// Carry a limbless zombie overhead, wherever the swing has got to.
export function hold(a: Zombie, b: Zombie, dt: number) {
  a.hoist = Math.min(1, a.hoist + dt / 0.6);
  const { height, front, tilt } = clubPose(a);
  const k = 1 - Math.exp(-(a.swing ? 40 : 4 + 10 * a.hoist) * dt);
  b.fall = Math.max(0, b.fall - 4 * dt);
  b.pivot += (height - b.pivot) * k;
  b.hunch += (tilt - b.hunch) * k;
  const x = a.x + front * a.size * Math.sin(a.yaw), z = a.z + front * a.size * Math.cos(a.yaw);
  const near = a.hoist < 1 ? 1 - Math.exp(-12 * dt) : 1;
  b.x += (x - b.x) * near;
  b.z += (z - b.z) * near;
  b.y = a.y;
  b.yaw = a.yaw;
  b.aboard = a.aboard;
  b.deck = a.deck;
  b.waypoint = a.waypoint;
  b.heading = a.heading;
  b.stray = true;
  b.swing = a.swing;
}

// What a browser does in place of the whole simulation. `down` is lying on the ground
// after a tumble, and `reeling` is from a shotgun blast.
export function carryOn(a: Zombie, dt: number, { down, reeling }: { down: boolean; reeling: boolean }) {
  if (a.flight) a.flight.age += dt;
  if (a.carrier) return;
  if (a.delay) {
    a.fall = Math.min(1, a.fall + 3 * dt);
    a.strike = 0;
    return;
  }
  ease(a, dt);
  if (reeling) reel(a, dt);
  else if (a.grabbed) a.strike = 0;
  else express(a, dt);
  if (down) a.fall = Math.min(1, a.fall + 4 * dt);
  else if (prone(gaitOf(a.missing))) a.fall = Math.min(1, a.fall + 3 * dt);
  else a.fall = Math.max(0, a.fall - 2.2 * dt);
  if (!a.club) a.swing = 0;
  else {
    if (a.attacking || a.swing) a.swing += dt / swingSeconds;
    if (a.swing >= 1) a.swing = a.attacking ? a.swing - 1 : 0;
    hold(a, a.club, dt);
  }
}

// A movement: where it was at some moment, and how it goes on from there until
// something else is said. On the road that is over the ground, whatever the vehicle does.
export type Place = { x: number; y: number; z: number; yaw: number; phase: number };
// The ground under a vehicle: `out` takes a place beside the vehicle to where that is
// on the ground, and `in` brings it back. `turn` is how far round the ground lies.
export type Lie = { out(x: number, z: number): [number, number]; in(x: number, z: number): [number, number]; turn: number };
// The highway only ever goes by.
export const highway = (distance: number): Lie => ({ out: (x, z) => [x, z - distance], in: (x, z) => [x, z + distance], turn: 0 });
const units = [1000, 100, 100, 100, 50, 20, 100, 100, 100, 20] as const; // t, x, y, z, yaw, phase, then speeds.
export function write(t: number, at: Place, speed: Omit<Place, "yaw">) {
  const numbers = [t, at.x, at.y, at.z, at.yaw, at.phase, speed.x, speed.y, speed.z, speed.phase];
  return numbers.map((n, i) => (Math.round(n * units[i]) || "").toString(36)).join().replace(/,+$/, "");
}
export function read(movement: string) {
  const parts = movement.split(",");
  return units.map((unit, i) => parts[i] ? parseInt(parts[i], 36) / unit : 0);
}
// Where that puts it at time `t`. For one on the road, give the ground as it lies by then.
export function follow([began, x, y, z, yaw, phase, dx, dy, dz, beat]: readonly number[], t: number, ground?: Lie): Place {
  const dt = t - began, at = { x: x + dx * dt, y: y + dy * dt, z: z + dz * dt, yaw, phase: phase + beat * dt };
  if (ground) {
    [at.x, at.z] = ground.in(at.x, at.z);
    at.yaw -= ground.turn;
  }
  return at;
}
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// Decides when there is a movement worth telling of: when a browser that heard only
// the last one would put the zombie in the wrong place. Further away, less shows.
type Told = { text: string; numbers: number[]; road: boolean; at: Place; t: number; speed: Omit<Place, "yaw"> };
// A zombie, or anything that walks as one does.
export type Walking = Pick<Zombie, "x" | "y" | "z" | "rise" | "yaw" | "phase" | "aboard" | "climbing">;
export class Crier {
  #told = new WeakMap<Walking, Told>();
  tell(a: Walking, t: number, ground: Lie) {
    const road = onRoad(a), [x, z] = road ? ground.out(a.x, a.z) : [a.x, a.z];
    const at = { x, y: a.y + a.rise, z, yaw: a.yaw + (road ? ground.turn : 0), phase: a.phase };
    let told = this.#told.get(a);
    const dt = told ? t - told.t : 0;
    if (told && !dt && told.road === road) return told.text;
    const fresh = !told || told.road !== road || dt < 0 || dt > .5 || Math.hypot(at.x - told.at.x, at.y - told.at.y, at.z - told.at.z) > 25 * dt;
    if (!told || fresh) told = { text: "", numbers: [], road, at, t, speed: { x: 0, y: 0, z: 0, phase: 0 } };
    else {
      const k = 1 - Math.exp(-6 * dt), { speed } = told;
      const now = { x: (at.x - told.at.x) / dt, y: (at.y - told.at.y) / dt, z: (at.z - told.at.z) / dt, phase: (at.phase - told.at.phase) / dt };
      // Steady out small wobbles, but go along with a leap or a sharp turn at once.
      const sudden = Math.hypot(now.x - speed.x, now.y - speed.y, now.z - speed.z) > 1.2;
      for (const i of ["x", "y", "z", "phase"] as const) speed[i] += (now[i] - speed[i]) * (sudden ? 1 : k);
      Object.assign(told, { at, t });
    }
    this.#told.set(a, told);
    if (!fresh) {
      const p = follow(told.numbers, t), close = Math.min(.15, .04 + .0025 * Math.hypot(a.x, a.z));
      if (Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) < close && Math.abs(turn(p.yaw, at.yaw)) < 2 * close + .05 && Math.abs(p.phase - at.phase) < .5) return told.text;
    }
    told.text = write(t, at, told.speed);
    told.numbers = read(told.text);
    return told.text;
  }
}
export const onRoad = (a: { aboard: boolean; climbing: boolean }) => !a.aboard && !a.climbing;

// Follows those movements, easing from each into the next instead of jumping.
export class Follower {
  #known = new Map<string, { text: string; numbers: number[]; road: boolean; off: Place }>();
  // Once per message, in order.
  place(name: string, text: string, road: boolean, t: number, ground: Lie): number[] {
    let known = this.#known.get(name);
    if (!known) this.#known.set(name, known = { text, numbers: read(text), road, off: { x: 0, y: 0, z: 0, yaw: 0, phase: 0 } });
    const { off } = known;
    for (const k of ["x", "y", "z", "yaw", "phase"] as const) off[k] *= .65;
    if (known.text !== text || known.road !== road) {
      const before = follow(known.numbers, t, known.road ? ground : undefined);
      Object.assign(known, { text, numbers: read(text), road });
      const now = follow(known.numbers, t, road ? ground : undefined);
      for (const k of ["x", "y", "z", "phase"] as const) off[k] += before[k] - now[k];
      off.yaw += turn(now.yaw, before.yaw);
      if (Math.hypot(off.x, off.y, off.z) > 1.5) off.x = off.y = off.z = 0;
      if (Math.abs(off.phase) > 2) off.phase = 0;
    }
    const p = follow(known.numbers, t, road ? ground : undefined);
    const [, , , , , , dx, , dz] = known.numbers;
    return [p.x + off.x, p.y + off.y, p.z + off.z, p.yaw + off.yaw, p.phase + off.phase, Math.hypot(dx, dz)];
  }
  // Forget whoever is gone.
  keep(names: ReadonlySet<string>) { for (const name of this.#known.keys()) if (!names.has(name)) this.#known.delete(name); }
}
