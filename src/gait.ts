// How a zombie gets about with whatever limbs it has left. Bits in `missing`
// follow the body parts: torso, head, two arms, two legs.
export type Gait = "walk" | "lopsided" | "headlong" | "hound" | "hop" | "hands" | "drag" | "stump" | "crawl";
const count = (bits: number) => (bits & 1) + (bits >> 1 & 1);

export function gaitOf(missing: number): Gait {
  if (missing & 1) return "crawl"; // A crushed torso cannot stand on anything.
  const arms = 2 - count(missing >> 2), legs = 2 - count(missing >> 4);
  if (legs === 2) return arms === 2 ? "walk" : arms ? "lopsided" : "headlong";
  if (legs) return arms ? "hound" : "hop";
  return arms === 2 ? "hands" : arms ? "drag" : "stump";
}
// Fractions of the speed it had on two legs, walking or sprinting.
export const pace: Record<Gait, number> = {
  walk: 1, lopsided: 1, headlong: 1.05, hound: 1.15, hop: 0.75, hands: 0.85, drag: 0.42, stump: 0.14, crawl: 0.32,
};
// Too low to climb the steps or hold anything up.
export const prone = (gait: Gait) => gait === "drag" || gait === "stump" || gait === "crawl";

// Height of the middle of the torso, and how far it pitches forward. The body
// is modelled 1.93 units tall and scaled when drawn.
const stances: Record<Gait, [number, number]> = {
  walk: [1.12, 0], lopsided: [1.05, 0.3], headlong: [1.03, 0.8], hound: [0.84, 1.22], hop: [1.1, 0.42], hands: [0.62, 0.4],
  drag: [0.33, 1.4], stump: [0.33, 1.4], crawl: [0.33, 1.4],
};
export type Body = {
  missing: number; phase: number; fall: number; strike: number; lean: number; scream: number;
  pivot: number; hunch: number; // The stance it is easing toward.
  grabbed: boolean; maul: number; // How far the jaws are into someone.
  club?: unknown; swing: number;
  // On all fours under someone, and clambering up over others.
  riders?: number; mount?: { leap?: number }; haul?: { leap?: number }; brace?: number; scramble?: number;
};
export function ease(a: Body, dt: number) {
  const gait = gaitOf(a.missing);
  let [pivot, hunch] = stances[gait];
  if (a.grabbed && !prone(gait)) {
    // Rear up and hang on to them.
    hunch = 0.12;
    if (gait === "hound") pivot = 1.02;
  }
  if (a.riders && !prone(gait)) [pivot, hunch] = [0.8, 1.45];
  else if (a.mount || a.haul) hunch = 0.35;
  // Flung headfirst, arms out.
  const flung = a.mount?.leap !== undefined;
  if (flung) hunch = 1.15;
  const rate = 1 - Math.exp(-(flung ? 18 : 9) * dt);
  a.brace = (a.brace ?? 0) + (Number(!!a.riders) - (a.brace ?? 0)) * rate;
  a.scramble = (a.scramble ?? 0) + (Number(!!(a.mount || a.haul)) - (a.scramble ?? 0)) * rate;
  a.pivot += (pivot - a.pivot) * rate;
  a.hunch += (hunch - a.hunch) * rate;
}

// Drawn back over the shoulder, slammed down and heaved up again.
export const impact = 0.62;
export function slam(t: number) {
  const mix = (from: number, to: number, k: number) => from + (to - from) * k * k;
  if (t < 0.42) return -0.22 * Math.sin(t / 0.42 * Math.PI / 2);
  if (t < impact) return mix(-0.22, 1, (t - 0.42) / (impact - 0.42));
  return t < 0.74 ? 1 : 1 - (t - 0.74) / 0.26;
}
const between = (from: number, to: number, k: number) => from + (to - from) * k;
const raised = (a: Body) => between(2.6, 1.05, slam(a.swing));
// Where a club sits in its carrier's frame: the middle of its torso and its tilt.
export function clubPose(a: Body) {
  const arm = raised(a), tilt = between(-0.5, 1.85, slam(a.swing));
  return {
    height: 1.34 - 0.78 * Math.cos(arm) + 0.45 * Math.cos(tilt),
    front: 0.06 + 0.78 * Math.sin(arm) + 0.45 * Math.sin(tilt),
    tilt,
  };
}

// Limb angles are measured from the torso: zero hangs toward the feet, and
// positive swings forward. Adding the tilt makes a limb hang straight down.
export function posture(a: Body) {
  const gait = gaitOf(a.missing), p = a.phase, stride = Math.sin(p), up = 1 - a.fall;
  const lunge = a.strike * Math.max(0, stride) ** 3, lean = a.lean * up;
  const twitch = Math.sin(p * 1.9) * Math.max(0, Math.sin(p * 0.43)) ** 12;
  let lift = a.pivot, tilt = a.hunch + 0.24 * (gait === "walk" ? lean : 0.5 * lean);
  let side = 0, roll = 0, thrust = lunge * 0.24, spread = 0.405, jaw = a.scream ? 0.2 : 0.09;
  let arm = (s: number) => 1.04 + s * stride * (0.35 + 0.3 * lean) + 0.5 * lean + lunge * 0.72;
  let leg = (s: number) => s * stride * (0.4 + 0.45 * lean);
  if (gait === "walk") lift += 0.045 * Math.abs(stride);
  if (gait === "lopsided") {
    // The arm that is left windmills while the head lolls the other way.
    lift += 0.1 * stride;
    side = 0.09 * Math.sin(p / 2);
    roll = (a.missing & 4 ? 1 : -1) * (0.55 + 0.2 * stride) + twitch;
    arm = () => tilt + 0.4 + 1.15 * Math.sin(p * 0.7) + lunge;
    leg = (s) => tilt + s * stride * (0.45 + 0.4 * lean) - (s > 0 ? 0.12 : 0);
  }
  if (gait === "headlong") {
    // Nothing to reach with, so it goes face first.
    lift += 0.06 * Math.abs(stride);
    tilt += 0.1 * Math.sin(2 * p);
    roll = 0.3 * Math.sin(p / 2) + 1.2 * twitch;
    thrust += 0.12 * a.strike;
    leg = (s) => tilt + 0.12 + s * stride * (0.55 + 0.35 * lean);
  }
  if (gait === "hound") {
    // Hands reach out together, then the back leg drives through under them.
    lift += 0.09 * Math.sin(p + 0.9) + 0.12 * lunge;
    tilt += 0.16 * Math.sin(p) - 0.45 * lunge;
    roll = 0.3 * Math.sin(p / 2) + 1.3 * twitch;
    arm = (s) => tilt + 0.12 + 0.8 * Math.sin(p + s * 0.35) + lunge;
    leg = () => tilt - 0.3 + 0.75 * Math.sin(p + 2.7);
  }
  if (gait === "hop") {
    lift += 0.3 * Math.max(0, stride);
    tilt += 0.3 * Math.cos(p);
    roll = 0.5 * Math.sin(p - 0.6) + twitch;
    leg = () => tilt + 0.4 * Math.cos(p);
  }
  if (gait === "hands") {
    // The torso swings between its arms, and the head hangs back to look ahead.
    lift += 0.06 * Math.abs(Math.cos(p));
    side = 0.1 * stride;
    tilt += 0.2 * Math.sin(2 * p) + 0.3 * lunge;
    roll = 0.35 * stride + 1.2 * twitch;
    arm = (s) => tilt + s * stride * (0.5 + 0.25 * lean);
  }
  if (a.club) {
    spread = 0.24;
    arm = () => raised(a);
    thrust = 0;
    tilt += 0.3 * Math.max(0, slam(a.swing));
  } else if (a.grabbed) {
    // Arms lock around them and the jaws worry at the neck.
    const shake = a.maul * Math.sin(p * 5);
    spread = 0.25;
    side = 0.04 * Math.sin(p * 1.7);
    tilt += 0.22 * a.maul;
    thrust = 0.1 + 0.2 * a.maul;
    roll = 0.5 + 0.35 * shake;
    jaw = 0.1 + 0.24 * (1 - a.maul);
    arm = (s) => tilt + 1.5 + 0.12 * s * Math.sin(p * 1.3);
    // Feet braced.
    leg = (s) => tilt + (gait === "walk" || gait === "lopsided" || gait === "headlong" ? 0.24 * s : 0);
  }
  const { brace = 0, scramble = 0 } = a;
  if (brace > 0.01 || scramble > 0.01) {
    const free = arm, stand = leg, shake = 0.05 * Math.sin(p * 9);
    roll *= 1 - brace;
    side *= 1 - brace;
    // Hands and feet planted, or clawing hand over hand.
    arm = (s) => between(between(free(s), tilt + 2.3 + 0.7 * s * Math.sin(p), scramble), tilt + 0.12 * s + shake, brace);
    leg = (s) => between(between(stand(s), tilt + 0.65 - 0.65 * s * Math.sin(p), scramble), tilt - 0.1 * s + shake, brace);
  }
  if (a.fall) {
    // Lying down, whether dead or dragging itself along.
    const reach = gait === "drag" ? 0.75 : 0.35;
    const worm = gait === "stump" ? 0.3 * Math.sin(p) : 0;
    const standing = arm, planted = leg, before = tilt;
    lift = up * lift + a.fall * (0.33 + Math.max(0, worm) * 0.4);
    tilt = up * before + a.fall * (Math.PI / 2 - Math.max(0, worm));
    roll *= up;
    side *= up;
    arm = (s) => up * standing(s) + a.fall * (2.72 + s * stride * reach);
    leg = (s) => up * planted(s) + a.fall * s * stride * 0.4;
  }
  return { lift, tilt, side, roll, thrust, spread, jaw, arm, leg };
}
