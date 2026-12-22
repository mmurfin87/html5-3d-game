import { midpoint, roadHeight } from "./exterior.ts";
import { gaitOf, prone } from "./gait.ts";
import { elevation } from "./model.ts";

// Zombies that cannot get at a parked homeship heap up in front of the steps'
// middle landing, which stays put when the lower flight is raised. Each one up
// there stands on one other body, so taking a body away brings down whoever is on it.
export type Stacker<A> = {
  x: number; y: number; z: number; yaw: number; speed: number; missing: number; size: number;
  skitter: boolean; aboard: boolean; climbing: boolean; grabbed: boolean; attacking: boolean;
  delay: number; stun: number; fall: number; flight?: unknown;
  club?: unknown; carrier?: unknown; fetch?: unknown;
  gather: boolean; // Making for the heap instead of the nearest side of the truck.
  idle: number; eager: number;
  under?: A; riders: number;
  offX: number; offZ: number;
  mount?: Move; haul?: Move;
  sprawl: number; // Seconds left on the ground after a fall.
  vx: number; vy: number; vz: number;
};
type Move = { t: number; x: number; y: number; z: number };
type Steps = { claim(a: object): boolean; land(a: object): void };

export const breach = { x: midpoint.x, z: midpoint.z - 0.95 };
export const layer = 0.55;
const spot = elevation(midpoint.deck), reach = 1.05; // How far above its feet it can grab the ledge.
const enough = spot - reach;
const zone = 2.6, arm = 1.15, rung = 0.85;
export const span = (a: { x: number; z: number }) => Math.hypot(a.x - breach.x, a.z - breach.z);
const thick = (a: { delay: number; missing: number }) => a.delay ? 0.3 : prone(gaitOf(a.missing)) ? 0.35 : layer;
const top = (a: { y: number; delay: number; missing: number }) => a.y + thick(a);
// It takes at least one arm, and the use of the rest of it, to climb a body.
const climbs = (missing: number) => !prone(gaitOf(missing)) && (missing & 12) !== 12;
// Everyone's own patience, from 0 to 1.
const quirk = (a: { speed: number }, salt: number) => a.speed * salt % 1;
const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// Where to head from here to reach the heap without walking through the truck.
export function gatherPoint(a: { x: number; z: number }) {
  if (a.z < -11.6) return breach;
  const side = Math.sign(a.x) || 1;
  if (a.z > 7.9 && Math.abs(a.x) < 6.7) return { x: side * 7.6, z: 8.8 };
  if (Math.abs(a.x) < 6) return { x: a.x, z: -12.8 };
  return { x: side * 7.4, z: -12.8 };
}

export function topple<A extends Stacker<A>>(a: A) {
  a.under = a.mount = undefined;
  a.eager = 0;
  a.sprawl = 0.9 + Math.random();
  a.vx = (Math.random() - 0.5) * 2.4;
  a.vy = 0.6;
  a.vz = -0.8 - Math.random() * 1.6;
}

export function heap<A extends Stacker<A>>(nav: Steps) {
  let crowd: readonly A[] = [], parked = false, rest = 0;
  const loose = (a: A) => a.skitter || a.aboard || a.climbing || a.grabbed || !!a.flight || !!a.carrier;

  // Find out who has lost their footing before anyone moves.
  function begin(all: readonly A[], still: boolean, dt: number) {
    crowd = all;
    parked = still;
    rest = Math.max(0, rest - dt);
    const here = new Set(all);
    for (const a of all) {
      a.riders = 0;
      if (!still && !a.delay) a.gather = false;
      if (a.haul && !a.climbing) a.haul = undefined;
      if (a.under && loose(a)) a.under = a.mount = undefined;
      if (a.under && a.delay) {
        // The dead roll off and add to the slope.
        topple(a);
        a.sprawl = 0;
      }
    }
    // Each fall can bring down the next one up.
    for (let falling = true; falling;) {
      falling = false;
      for (const a of all) {
        const b = a.under;
        if (!b) continue;
        const gone = !here.has(b);
        if (!gone && still && !b.sprawl && !b.stun && !loose(b) && !(b.delay && b.fall < 0.9)) continue;
        // A body rotting away only lets them down gently.
        if (gone && b.delay) a.under = a.mount = undefined;
        else topple(a);
        falling = true;
      }
    }
    for (const a of all) if (a.under) a.under.riders++;
  }

  // What a falling corpse comes to rest on.
  function settle(a: A, floor: number, dt: number) {
    if (!a.gather) return floor;
    for (const b of crowd)
      if (b !== a && b.gather && !b.mount && b.y < a.y - 0.05 && top(b) <= a.y + 0.05 && Math.hypot(a.x - b.x, a.z - b.z) < 0.45)
        floor = Math.max(floor, top(b));
    if (a.y > floor + 0.02) {
      a.x += a.vx * dt;
      a.z += a.vz * dt;
    }
    return floor;
  }

  // Climb the best body within reach that is nearer the ledge.
  function mount(a: A, dt: number) {
    a.eager += dt;
    if (a.eager < (a.under ? 0.4 : 0.9) + 1.2 * quirk(a, 433) || !climbs(a.missing)) return false;
    let best = Infinity, onto: A | undefined;
    const from = span(a);
    for (const b of crowd) {
      if (b === a || b === a.under || !b.gather || b.riders || loose(b) || b.mount || b.sprawl || b.stun || b.club) continue;
      if (b.delay ? b.delay < 2 || b.fall < 0.9 : b.fall && !prone(gaitOf(b.missing))) continue;
      const d = span(b), rise = top(b) - a.y;
      // Whoever can already reach the ledge is next, and nobody gets on top of them.
      // After a while, up will do even if it is no closer.
      if (d > zone || d > from + (a.eager > 4 && rise > 0.3 ? 0.35 : -0.08) || rise < -0.1 || rise > rung || b.y >= enough) continue;
      if (Math.hypot(a.x - b.x, a.z - b.z) > arm) continue;
      const score = d - 0.5 * rise;
      if (score < best) {
        best = score;
        onto = b;
      }
    }
    if (!onto) return false;
    if (a.under) a.under.riders--;
    a.under = onto;
    onto.riders++;
    a.eager = 0;
    a.offX = (Math.random() - 0.5) * 0.24;
    a.offZ = (Math.random() - 0.5) * 0.24;
    a.mount = { t: 0, x: a.x, y: a.y, z: a.z };
    return true;
  }

  function face(a: A, x: number, z: number, dt: number) {
    const turn = Math.atan2(x - a.x, z - a.z) - a.yaw;
    a.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-8 * dt));
  }

  // Returns true while the heap decides where a zombie goes. Hungry means it is after the truck.
  function step(a: A, dt: number, scroll: number, hungry: boolean, raised: boolean) {
    if (a.skitter || a.aboard) return false;
    if (a.haul) {
      const m = a.haul;
      m.t += dt / 1.7;
      const over = smooth((m.t - 0.45) / 0.55);
      a.x = m.x + (midpoint.x - m.x) * over;
      a.z = m.z + (midpoint.z - m.z) * over;
      // Up, over the rail and down onto the landing.
      a.y = m.y + (spot - m.y) * smooth(m.t / 0.65) + 0.45 * Math.sin(Math.PI * over);
      a.attacking = false;
      face(a, midpoint.x, midpoint.z + 1, dt);
      if (m.t >= 1) {
        a.haul = undefined;
        a.gather = false;
        nav.land(a);
        rest = 1.5 + 2.5 * Math.random();
      }
      return true;
    }
    if (a.climbing) return false;
    if (a.sprawl) {
      a.z += scroll;
      a.attacking = false;
      a.fall = Math.min(1, a.fall + 4 * dt);
      if (a.y > roadHeight || a.vy > 0) {
        a.vy -= 12 * dt;
        a.x += a.vx * dt;
        a.z += a.vz * dt;
        a.y = Math.max(roadHeight, a.y + a.vy * dt);
        if (a.y === roadHeight) a.vy = 0;
      } else a.sprawl = Math.max(0, a.sprawl - dt);
      return true;
    }
    const crawler = prone(gaitOf(a.missing));
    if (a.fall && !crawler) {
      // Back on its feet.
      a.z += scroll;
      a.fall = Math.max(0, a.fall - 2.2 * dt);
      return true;
    }
    const joins = parked && hungry && !a.club && !a.fetch;
    if (a.under) {
      const b = a.under, m = a.mount;
      const x = b.x + a.offX, z = b.z + a.offZ, y = top(b);
      a.attacking = false;
      face(a, breach.x, breach.z + 1.2, dt);
      if (m) {
        m.t += dt / 0.95;
        const over = smooth((m.t - 0.3) / 0.7);
        a.x = m.x + (x - m.x) * over;
        a.z = m.z + (z - m.z) * over;
        a.y = m.y + (y - m.y) * smooth(m.t / 0.75);
        if (m.t >= 1) a.mount = undefined;
        return true;
      }
      if (!joins && !a.riders) {
        // Someone better to chase. Hop down and go after them.
        a.under = undefined;
        a.gather = false;
        return false;
      }
      a.x = x;
      a.z = z;
      a.y += Math.max(-3 * dt, Math.min(3 * dt, y - a.y));
      if (a.riders) return true;
      if (a.y >= enough && span(a) < 0.8) {
        a.attacking = true;
        if (!rest && climbs(a.missing) && nav.claim(a)) {
          a.under = undefined;
          a.haul = { t: 0, x: a.x, y: a.y, z: a.z };
        }
        return true;
      }
      if (!mount(a, dt)) a.attacking = span(a) < 1;
      return true;
    }
    // Hold still for whoever is on its back.
    if (a.riders) {
      a.attacking = false;
      return true;
    }
    if (!joins) {
      a.gather = false;
      a.idle = a.eager = 0;
      return false;
    }
    if (!a.gather) {
      // From the front they see the way up at once. Elsewhere they claw at the hull first.
      if (raised && a.z < -12 && Math.abs(a.x) < 7) a.gather = true;
      else if (a.attacking) a.idle += dt;
      if (a.idle > 5 + 9 * quirk(a, 977)) a.gather = true;
    }
    if (a.gather && a.y === roadHeight && span(a) < zone + 0.8) return mount(a, dt);
    a.eager = 0;
    return false;
  }
  return { begin, step, settle };
}
