// A human throat yelling until it cracks. Each scream is synthesized once as a
// recording. Steady tones that slide together sound like machinery, so every
// cycle of the vocal cords differs and each scream has its own shape and throat.
type Shape = { length: number; points: readonly (readonly [number, number])[]; loudness: readonly (readonly [number, number])[] };
// Pitch and loudness over the scream, as fractions of its length and level.
const shapes: readonly Shape[] = [
  // A long yell that breaks upward and falls away.
  { length: 1.5, points: [[0, 0.6], [0.1, 1.05], [0.45, 1.15], [0.6, 0.98], [1, 0.5]], loudness: [[0, 0], [0.06, 1], [0.6, 0.85], [1, 0]] },
  // A short bark.
  { length: 0.75, points: [[0, 0.8], [0.2, 1.2], [0.5, 1], [1, 0.55]], loudness: [[0, 0], [0.08, 1], [0.4, 0.8], [1, 0]] },
  // Two yells on one breath.
  { length: 1.35, points: [[0, 0.7], [0.12, 1.1], [0.36, 0.75], [0.5, 1.25], [0.7, 1.05], [1, 0.55]],
    loudness: [[0, 0], [0.06, 0.9], [0.32, 0.5], [0.4, 0.12], [0.48, 1], [0.72, 0.8], [1, 0]] },
  // A hoarse groan that climbs into a scream and gives out.
  { length: 1.8, points: [[0, 0.45], [0.3, 0.6], [0.5, 1.12], [0.72, 1.02], [1, 0.42]], loudness: [[0, 0], [0.12, 0.45], [0.45, 1], [0.7, 0.75], [1, 0]] },
];
export const screamShapes = shapes.length;

function follow(points: readonly (readonly [number, number])[], t: number) {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < t) i++;
  const [t0, a] = points[i - 1], [t1, b] = points[i];
  const k = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  return a + (b - a) * k * k * (3 - 2 * k);
}

export function scream(rate: number, shape: number, random = Math.random) {
  const between = (a: number, b: number) => a + (b - a) * random();
  const { length, points, loudness } = shapes[shape % shapes.length];
  const count = Math.round(rate * length * between(0.85, 1.2));
  const out = new Float32Array(count);
  const pitch = between(340, 460), throat = between(0.9, 1.1), hoarse = between(0.55, 0.95);
  // Resonances of an open mouth: frequency, width and level.
  const formants = [[850, 220, 1], [1350, 260, 1], [2750, 380, 0.8], [3700, 520, 0.5]].map(([hz, width, level]) => {
    const r = Math.exp(-Math.PI * width / rate);
    return { hz: hz * throat, r, level, y1: 0, y2: 0 };
  });
  let phase = 1, strength = 1, drift = 0, wander = 0, rough = 0, last = 0, breath = 0;
  for (let i = 0; i < count; i++) {
    const t = i / count;
    if (phase >= 1) {
      // A new cycle. Its length and strength never quite repeat, and in rough
      // patches the cords skip and rasp.
      phase -= 1;
      wander += between(-0.02, 0.02) - 0.04 * wander;
      rough = Math.max(0, Math.min(1, rough + between(-0.14, 0.14)));
      drift = wander + between(-1, 1) * (0.012 + 0.07 * hoarse * rough);
      strength = 1 - (0.15 + 0.6 * rough * hoarse) * random();
    }
    phase += pitch * follow(points, t) * (1 + drift) / rate;
    // The cords open slowly and snap shut, with air rushing through while open.
    const open = phase < 0.5 ? (phase / 0.5) ** 2 * (3 - phase / 0.25) : phase < 0.6 ? 1 - ((phase - 0.5) / 0.1) ** 2 : 0;
    breath += 0.6 * (random() * 2 - 1 - breath);
    const flow = strength * open + breath * hoarse * (0.06 + 0.22 * open);
    const push = flow - last;
    last = flow;
    // The mouth opens into the yell and closes as it dies.
    const mouth = 0.72 + 0.28 * Math.min(1, t * 7) - 0.16 * Math.max(0, t - 0.7) / 0.3;
    let sum = 0;
    for (const f of formants) {
      const y = push + 2 * f.r * Math.cos(2 * Math.PI * f.hz * mouth / rate) * f.y1 - f.r * f.r * f.y2;
      f.y2 = f.y1;
      f.y1 = y;
      sum += y * f.level * (1 - f.r);
    }
    out[i] = sum * follow(loudness, t);
  }
  // Drive it a little, as a voice at its limit.
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  for (let i = 0; i < count; i++) out[i] = Math.tanh(2 * out[i] / peak) / Math.tanh(2);
  return out;
}

// Decides when each zombie may scream. Two voices with gaps between them read
// as a crowd. Unbroken overlapping ones blur into a siren.
export const loudest = 2;
export class Chorus<A extends object> {
  private last = new WeakMap<A, number>();
  private ends: number[] = [];
  private next = 0;
  private random: () => number;
  constructor(random = Math.random) { this.random = random; }
  waiting(a: A, now: number) { return (this.last.get(a) ?? 0) > now; }
  room(now: number) {
    this.ends = this.ends.filter((t) => t > now);
    return now >= this.next && this.ends.length < loudest;
  }
  start(a: A, now: number, length: number) {
    this.ends.push(now + length);
    // Draw breath before the next one.
    this.last.set(a, now + length + 1.2 + 2.8 * this.random());
    this.next = now + 0.35 + 0.9 * this.random() ** 2;
  }
  // How far to hold back a scream that joins others.
  get level() { return 1 / Math.sqrt(1 + this.ends.length); }
}
