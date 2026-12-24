// Everything enemies leave to chance. Given the same seed, and the same things
// happening around them, they always do the same.
export type Chance = () => number;

// A stream of numbers from 0 up to 1 (mulberry32).
export function stream(seed: number): Chance {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6d2b79f5 >>> 0;
    let t = Math.imul(a ^ a >>> 15, a | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
let current: Chance | undefined;
export const chance: Chance = () => (current ?? Math.random)();
// Take whatever `act` leaves to chance from here.
export function by<T>(source: Chance | undefined, act: () => T): T {
  const before = current;
  current = source ?? before;
  try { return act(); } finally { current = before; }
}
