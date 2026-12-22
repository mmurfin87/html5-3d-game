import { gaitOf } from "./gait.ts";

// A zombie with all its limbs picks up one with none and swings it as a club.
export type Bearer<A> = {
  x: number; z: number; missing: number;
  skitter: boolean; aboard: boolean; climbing: boolean; grabbed: boolean;
  delay: number; stun: number; flight?: unknown; riders?: number;
  club?: A; carrier?: A; fetch?: A; patience: number; swing: number; hoist: number;
};
export const sight = 9;
export const reach = 1;
const patience = 12, sulk = 10; // Seconds spent trying, and then not trying.

const free = <A>(a: Bearer<A>) => !a.skitter && !a.delay && !a.stun && !a.flight && !a.grabbed && !a.climbing;
const whole = <A>(a: Bearer<A>) => free(a) && !(a.missing & 63);
const helpless = <A>(a: Bearer<A>) => !a.skitter && !a.delay && !a.flight && gaitOf(a.missing) === "stump";

export function drop<A extends Bearer<A>>(a: A) {
  if (a.club) a.club.carrier = undefined;
  a.club = undefined;
  a.swing = a.hoist = 0;
}
export function pickUp<A extends Bearer<A>>(a: A, b: A) {
  a.fetch = undefined;
  a.club = b;
  a.hoist = a.swing = a.patience = 0;
  b.carrier = a;
}
// Let go of anything that can no longer be held, or by anyone who cannot hold it.
export function settle<A extends Bearer<A>>(crowd: readonly A[]) {
  for (const a of crowd) {
    if (a.club && !(whole(a) && helpless(a.club) && crowd.includes(a.club))) drop(a);
    if (a.carrier && !crowd.includes(a.carrier)) a.carrier = undefined;
  }
}
export const loose = <A extends Bearer<A>>(crowd: readonly A[]) => crowd.filter((b) => helpless(b) && !b.carrier && !b.riders && !b.stun && !b.grabbed && !b.climbing);

// Choose the nearest one in sight that nobody else is already going for.
export function seek<A extends Bearer<A>>(a: A, crowd: readonly A[], lying: readonly A[], dt: number, open: (b: A) => boolean) {
  if (a.patience < 0) a.patience = Math.min(0, a.patience + dt);
  const old = a.fetch;
  a.fetch = undefined;
  if (!lying.length || a.club || a.patience < 0 || !whole(a)) return;
  let best = sight;
  for (const b of lying) {
    const d = Math.hypot(a.x - b.x, a.z - b.z) - (b === old ? 1 : 0);
    if (d >= best || a.aboard !== b.aboard || crowd.some((c) => c !== a && c.fetch === b) || !open(b)) continue;
    best = d;
    a.fetch = b;
  }
  a.patience = a.fetch ? a.patience + dt : 0;
  if (a.patience > patience) {
    a.patience = -sulk;
    a.fetch = undefined;
  }
}
