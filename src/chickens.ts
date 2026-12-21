import { keepSleeping, restScore } from "./rest.ts";
import { tile } from "./ship.ts";

// The run uses six existing solid planters. Custom rooms take priority.
export function penIntact() {
  return [2, 3].every((x) => [2, 3, 4].every((z) => tile(2, x, z) === "crop"));
}
export const names = [
  "Poppy",
  "Pepper",
  "Juniper",
  "Pip",
  "Clover",
  "Sunny",
  "Bean",
  "Mochi",
];
export const nest = { x: 1.94, z: 1.96 };
const actions = [
  "Roaming",
  "Pecking",
  "Socializing",
  "Chasing",
  "Fleeing",
  "Sleeping",
  "Nesting",
  "Brooding",
] as const;
type Action = (typeof actions)[number];
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const range = (x: number, z: number) => ({
  x: 1.83 + 1.34 * clamp(x),
  z: 1.85 + 2.3 * clamp(z),
});
function bird(id: number, social: number, bold: number, mother = -1) {
  const p = mother < 0 ? range(id / 2, 0.65) : { ...nest };
  return {
    id,
    mother,
    ...p,
    goal: { ...p },
    social,
    bold,
    age: mother < 0 ? 120 : 0,
    energy: 1,
    action: "Roaming" as Action,
    timer: 0,
    affinity: names.map(() => 0),
    encounters: 0,
  };
}
type Bird = ReturnType<typeof bird>;
type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export function newFlock() {
  return {
    birds: [bird(0, 0.95, 0.25), bird(1, 0.55, 0.95), bird(2, 0.08, 0.3)],
    seed: 2751,
    untilLay: 24,
    hen: -1,
    brood: 0,
    elapsed: 0,
  };
}
export type Flock = ReturnType<typeof newFlock>;
function random(f: Flock) {
  f.seed = (Math.imul(1664525, f.seed) + 1013904223) >>> 0;
  return f.seed / 4294967296;
}
function start(b: Bird, action: Action, goal: Point, seconds: number) {
  b.action = action;
  b.goal = { x: goal.x, z: goal.z };
  b.timer = seconds;
}
function choose(f: Flock, b: Bird, night: boolean) {
  const needs = {
    energy: b.energy,
    drainPerSecond: 0.009,
    sleepPressure: night ? 1 : 0,
  };
  const pick = () => range(random(f), 0.2 + 0.8 * random(f));
  const perch = range((b.id % 4) / 3, b.id < 4 ? 1 : 0.84);
  if (restScore(needs, 0.15, distance(b, perch) / 0.52) > 1.25) {
    start(b, "Sleeping", perch, 3);
    return;
  }
  const chick = b.age < 120;
  const others = f.birds.filter(
    (a) => a !== b && a.id !== f.hen && a.action !== "Sleeping",
  );
  const appeal = (a: Bird) =>
    b.affinity[a.id] +
    (chick && b.mother === a.id ? 2 : 0) -
    distance(b, a) * 0.25;
  const friend = others.sort((a, c) => appeal(c) - appeal(a))[0];
  if (friend && random(f) < (chick ? 0.8 : b.social)) {
    const close = distance(b, friend) < 0.58;
    if (
      close &&
      !chick &&
      friend.age >= 120 &&
      b.bold > 0.7 &&
      random(f) < 0.22 &&
      friend.action !== "Fleeing"
    ) {
      start(b, "Chasing", friend, 1);
      start(
        friend,
        "Fleeing",
        range(friend.x < 2.5 ? 1 : 0, friend.z < 3 ? 1 : 0.25),
        2,
      );
      friend.affinity[b.id] = Math.max(-1, friend.affinity[b.id] - 0.35);
      return;
    }
    if (close) {
      b.affinity[friend.id] += 0.12 * (1 - b.affinity[friend.id]);
      b.encounters++;
    }
    // Choose a free side so multiple followers can gather around one hen.
    const beside = [
      [0.38, 0],
      [-0.38, 0],
      [0, 0.38],
      [0, -0.38],
    ]
      .map(([x, z]) => ({ x: friend.x + x, z: friend.z + z }))
      .filter(
        (p) =>
          p.x >= 1.83 &&
          p.x <= 3.17 &&
          p.z >= 1.85 &&
          p.z <= 4.15 &&
          !f.birds.some((a) => a !== b && distance(p, a.goal) < 0.32),
      )
      .sort((a, c) => distance(a, b) - distance(c, b))[0];
    if (beside) start(b, "Socializing", beside, 1.5 + random(f) * 2);
    else start(b, "Pecking", b, 1);
  } else if (random(f) < 0.5) start(b, "Pecking", b, 1 + random(f) * 2);
  else start(b, "Roaming", pick(), 4);
}

// All times use the simulation clock. Only time settled on the nest incubates an egg.
export function stepFlock(f: Flock, dt: number, night: boolean) {
  f.elapsed += dt;
  if (f.hen < 0 && f.birds.length < names.length) {
    f.untilLay = Math.max(0, f.untilLay - dt);
    if (!night && !f.untilLay) {
      const hens = f.birds.filter((b) => b.age >= 120);
      const hen = hens[(f.birds.length - 3) % hens.length];
      f.hen = hen.id;
      start(hen, "Nesting", nest, 0);
    }
  }
  for (const b of f.birds) {
    b.age += dt;
    const d = distance(b, b.goal);
    if (d > 0.001) {
      const step = Math.min(
        1,
        (dt *
          (b.action === "Fleeing" || b.action === "Chasing" ? 1.35 : 0.52)) /
          d,
      );
      b.x += (b.goal.x - b.x) * step;
      b.z += (b.goal.z - b.z) * step;
      b.energy = clamp(b.energy - dt * 0.009);
      continue;
    }
    if (b.id === f.hen) {
      b.action = "Brooding";
      b.energy = clamp(b.energy + dt * 0.04);
      f.brood += dt;
      if (f.brood >= 36) {
        const inherit = (n: number) => clamp(n + 0.4 * (random(f) - 0.5));
        f.birds.push(
          bird(f.birds.length, inherit(b.social), inherit(b.bold), b.id),
        );
        f.hen = -1;
        f.brood = 0;
        f.untilLay = 48;
        start(b, "Pecking", b, 1);
      }
      continue;
    }
    b.timer -= dt;
    if (b.action === "Sleeping") {
      b.energy = clamp(b.energy + dt * 0.09);
      if (
        keepSleeping(
          {
            energy: b.energy,
            drainPerSecond: 0.009,
            sleepPressure: night ? 1 : 0,
          },
          3 - b.timer,
          3,
          0.94,
        )
      )
        continue;
    } else {
      b.energy = clamp(b.energy - dt * 0.009);
      if (b.timer > 0 && b.action !== "Roaming" && !night) continue;
    }
    choose(f, b, night);
  }
}
export function validFlock(f: Flock) {
  const between = (v: number, a = 0, b = Number.MAX_SAFE_INTEGER) =>
    Number.isFinite(v) && v >= a && v <= b;
  const point = (p: Point) =>
    between(p?.x, 1.8, 3.2) && between(p?.z, 1.8, 4.2);
  return (
    Array.isArray(f?.birds) &&
    between(f.birds.length, 3, names.length) &&
    Number.isInteger(f.seed) &&
    between(f.seed, 0, 4294967295) &&
    between(f.elapsed) &&
    between(f.untilLay, 0, 48) &&
    between(f.brood, 0, 36) &&
    Number.isInteger(f.hen) &&
    between(f.hen, -1, f.birds.length - 1) &&
    (f.hen < 0 ? f.brood === 0 : f.birds.length < names.length) &&
    f.birds.every(
      (b, i) =>
        b?.id === i &&
        point(b) &&
        point(b.goal) &&
        between(b.energy, 0, 1) &&
        between(b.age, i < 3 ? 120 : 0) &&
        between(b.social, 0, 1) &&
        between(b.bold, 0, 1) &&
        between(b.timer, -Number.MAX_SAFE_INTEGER, 4) &&
        between(b.encounters) &&
        Number.isInteger(b.mother) &&
        (i < 3 ? b.mother === -1 : between(b.mother, 0, i - 1)) &&
        actions.includes(b.action) &&
        (i === f.hen) === (b.action === "Nesting" || b.action === "Brooding") &&
        Array.isArray(b.affinity) &&
        b.affinity.length === names.length &&
        b.affinity.every((v) => between(v, -1, 1)),
    )
  );
}
