import { fightSeconds, exchange } from "./animalDisplay.ts";
import { response } from "./affection.ts";
import { adjust, journal, record, validJournal } from "./experiences.ts";
import { keepSleeping, restScore } from "./rest.ts";
import { pens, type Run } from "./pen.ts";
import type { Layout } from "./ship.ts";
import { isPlayer } from "./player.ts";

export function penIntact(plan: Layout) {
  return pens(plan).length > 0;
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
export type FlockSound = "crow" | "squawk" | "crack" | "tweet" | "cluck";
type Sound = (kind: FlockSound, point: Point) => void;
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
function bird(id: number, social: number, bold: number, mother = -1) {
  const p = mother < 0 ? { x: 1.85 + id * 0.65, z: 3.35 } : { x: 0, z: 0 };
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
    innate: { social, bold },
    nextBond: names.map(() => 0),
    truce: 0,
    fightUntil: 0,
    opponent: -1,
    activities: {} as Record<string, number>,
    health: 1,
    dead: false,
  };
}
type Bird = ReturnType<typeof bird>;
type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export function settle(f: Flock, run: Run) {
  for (const b of f.birds) {
    if (b.dead) continue;
    if (!run.inside(b)) {
      const cell = run.cells[b.id % run.cells.length];
      b.x = cell.x + (b.id % 2 ? 0.21 : -0.21);
      b.z = cell.z + ((b.id % 3) - 1) * 0.23;
    }
    if (b.id === f.hen) {
      b.goal = { ...run.nest };
      if (f.brood > 0) Object.assign(b, run.nest);
    } else if (!run.inside(b.goal)) start(b, "Roaming", b, 0);
  }
}
export function newFlock() {
  return {
    birds: [bird(0, 0.95, 0.25), bird(1, 0.55, 0.95), bird(2, 0.08, 0.3)],
    journal: journal(),
    sounds: {} as Record<string, number>,
    recentSounds: [] as {
      time: number;
      kind: FlockSound;
      deck: number;
      x: number;
      z: number;
    }[],
    seed: 2751,
    untilLay: 24,
    hen: -1,
    brood: 0,
    elapsed: 0,
    rooster: { health: 1, dead: false },
  };
}
export const living = (f: Flock) => f.birds.filter((b) => !b.dead);
// A bird taken from the pen leaves its nest, its quarrels and its place behind.
export function loseBird(f: Flock, id: number, by: string) {
  const b = f.birds[id];
  breakUp(f, b);
  b.dead = true;
  b.health = 0;
  if (f.hen === id) {
    f.hen = -1;
    f.brood = 0;
    f.untilLay = 48;
  }
  b.action = "Roaming";
  b.goal = { x: b.x, z: b.z };
  record(f.journal, { actor: names[id], kind: "Eaten", other: by, time: f.elapsed,
    at: Math.round(b.x) + "," + Math.round(b.z), changes: {} }, 48);
}
export function breakUp(f: Flock, b: Bird) {
  const rival = f.birds[b.opponent];
  if (b.fightUntil > f.elapsed && rival) rival.fightUntil = 0;
  b.fightUntil = 0;
}
export type Flock = ReturnType<typeof newFlock>;
// Older saves have only the two innate traits and directional affinities.
export function upgradeFlock(f: Flock) {
  f.journal ??= journal();
  f.sounds ??= {};
  f.recentSounds ??= [];
  f.rooster ??= { health: 1, dead: false };
  for (const b of f.birds) {
    b.innate ??= { social: b.social, bold: b.bold };
    b.nextBond ??= names.map(() => 0);
    b.truce ??= 0;
    b.fightUntil ??= 0;
    b.opponent ??= -1;
    b.activities ??= {};
    b.health ??= 1;
    b.dead ??= false;
  }
}
function experience(
  f: Flock,
  b: Bird,
  other: Bird | undefined,
  kind: string,
  quality: number,
  courage: number,
  who = "",
) {
  const social = b.social,
    bold = b.bold;
  const changes: Record<string, [number, number]> = {};
  if (other) {
    const before = b.affinity[other.id];
    b.affinity[other.id] = adjust(before, quality, -1, 1);
    changes.affinity = [before, b.affinity[other.id]];
    b.nextBond[other.id] = f.elapsed + 15;
  }
  b.social = clamp(
    adjust(
      social,
      quality * 0.4,
      clamp(b.innate.social - 0.24),
      clamp(b.innate.social + 0.24),
    ),
  );
  b.bold = clamp(
    adjust(
      bold,
      courage,
      clamp(b.innate.bold - 0.24),
      clamp(b.innate.bold + 0.24),
    ),
  );
  changes.social = [social, b.social];
  changes.bold = [bold, b.bold];
  record(
    f.journal,
    {
      actor: names[b.id],
      kind,
      other: other ? names[other.id] : who,
      time: f.elapsed,
      at: Math.round(b.x) + "," + Math.round(b.z),
      changes,
    },
    48,
  );
}
// Journal totals survive saves, including pets from before clucking was added.
export function birdResponse(f: Flock, id: number) {
  const b = f.birds[id];
  // Petting from any player counts. Birds do not tell players apart.
  const petted = (id === -1 ? "Rooster" : names[id]) + " / Pet / ";
  let count = 0;
  for (const [key, n] of Object.entries(f.journal.counts))
    if (key.startsWith(petted) && isPlayer(key.slice(petted.length))) count += n;
  const trust = 1 - 0.65 * Math.pow(0.8, count);
  return response(b?.social ?? 0.55, b?.bold ?? 0.9, trust);
}
export function petBird(f: Flock, id: number, who: string) {
  if (id === -1) {
    record(
      f.journal,
      {
        actor: "Rooster",
        kind: "Pet",
        other: who,
        time: f.elapsed,
        at: "Pen",
        changes: {},
      },
      48,
    );
    return "Rooster";
  }
  const bird = f.birds[id];
  if (!bird || bird.fightUntil > f.elapsed) return;
  experience(f, bird, undefined, "Pet", 0.05, 0.012, who);
  return names[id];
}
function random(f: Flock) {
  f.seed = (Math.imul(1664525, f.seed) + 1013904223) >>> 0;
  return f.seed / 4294967296;
}
function start(b: Bird, action: Action, goal: Point, seconds: number) {
  b.action = action;
  b.goal = { x: goal.x, z: goal.z };
  b.timer = seconds;
}
export function startle(f: Flock, run: Run, source: Point, sound: Sound) {
  const nearest = f.birds
    .filter((b) => !b.dead && b.id !== f.hen && b.action !== "Fleeing")
    .sort((a, b) => distance(a, source) - distance(b, source))[0];
  if (!nearest || distance(nearest, source) > 5) return;
  const refuge = run.cells.reduce((a, b) =>
    distance(a, source) > distance(b, source) ? a : b,
  );
  if (nearest.fightUntil > f.elapsed) return;
  experience(f, nearest, undefined, "Startled", 0, -0.04);
  start(nearest, "Fleeing", refuge, 1.5);
  sound("squawk", nearest);
}
function choose(f: Flock, b: Bird, night: boolean, run: Run, sound?: Sound) {
  const needs = {
    energy: b.energy,
    drainPerSecond: 0.009,
    sleepPressure: night ? 1 : 0,
  };
  const pick = () => {
    const cell = run.cells[Math.floor(random(f) * run.cells.length)];
    return {
      x: cell.x + random(f) * 0.5 - 0.25,
      z: cell.z + random(f) * 0.5 - 0.25,
    };
  };
  const bed =
    run.cells[run.cells.length - 1 - ((b.id >> 1) % run.cells.length)];
  const perch = {
    x: bed.x + (b.id % 2 ? 0.22 : -0.22),
    z: bed.z + (b.id >= run.cells.length * 2 ? -0.23 : 0.23),
  };
  if (restScore(needs, 0.15, distance(b, perch) / 0.52) > 1.25) {
    start(b, "Sleeping", perch, 3);
    return;
  }
  const chick = b.age < 120;
  const others = f.birds.filter(
    (a) => a !== b && !a.dead && a.id !== f.hen && a.action !== "Sleeping",
  );
  const appeal = (a: Bird) =>
    1.3 * b.affinity[a.id] -
    (b.nextBond[a.id] > f.elapsed ? 0.28 : 0) +
    (chick && b.mother === a.id ? 2 : 0) -
    distance(b, a) * 0.25;
  const rival = others.find(
    (a) => b.affinity[a.id] < -0.15 && distance(b, a) < 0.8,
  );
  if (rival && !chick && b.bold < 0.6) {
    const safe = [pick(), pick(), pick()].sort(
      (a, c) => distance(c, rival) - distance(a, rival),
    )[0];
    if (distance(safe, rival) > distance(b, rival) + 0.3) {
      record(
        f.journal,
        {
          actor: names[b.id],
          kind: "Kept distance",
          other: names[rival.id],
          time: f.elapsed,
          at: [Math.round(b.x), Math.round(b.z)].join(),
          changes: {},
        },
        48,
      );
      start(b, "Roaming", safe, 3);
      return;
    }
  }
  const friend = others
    .filter((a) => b.affinity[a.id] > -0.15 || b.bold > 0.65)
    .sort((a, c) => appeal(c) - appeal(a))[0];
  if (
    friend &&
    random(f) < (chick ? 0.8 : b.social + 0.35 * b.affinity[friend.id])
  ) {
    const close = distance(b, friend) < 0.58;
    if (
      close &&
      !chick &&
      friend.age >= 120 &&
      f.elapsed >= b.truce &&
      f.elapsed >= friend.truce &&
      b.bold > 0.65 &&
      random(f) < 0.36 - 0.22 * b.affinity[friend.id] &&
      friend.action !== "Fleeing"
    ) {
      b.truce = friend.truce = f.elapsed + 22;
      b.opponent = friend.id;
      friend.opponent = b.id;
      b.fightUntil = friend.fightUntil = f.elapsed + fightSeconds;
      experience(f, b, friend, "Scuffle", -0.075, 0.045);
      experience(f, friend, b, "Driven away", -0.22, -0.12);
      start(b, "Chasing", friend, 1);
      start(
        friend,
        "Fleeing",
        run.cells.reduce(
          (best, c) => (distance(c, b) > distance(best, b) ? c : best),
          pick(),
        ),
        2,
      );
      sound?.("squawk", friend);

      return;
    }
    if (
      close &&
      f.elapsed >= b.nextBond[friend.id] &&
      friend.action !== "Fleeing" &&
      friend.action !== "Chasing"
    ) {
      const family = chick && b.mother === friend.id;
      const welcome =
        friend.social > 0.3 || friend.affinity[b.id] > 0.1 || family;
      experience(
        f,
        b,
        friend,
        family ? "Mother nearby" : welcome ? "Shared forage" : "Rebuffed",
        welcome ? 0.075 : -0.045,
        welcome ? 0.006 : -0.02,
      );
      b.encounters++;
      if (f.elapsed >= friend.nextBond[b.id]) {
        experience(
          f,
          friend,
          b,
          family ? "Tended chick" : welcome ? "Shared forage" : "Crowded",
          welcome ? 0.05 : -0.045,
          welcome ? 0.004 : 0,
        );
      }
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
          run.inside(p) &&
          !f.birds.some((a) => a !== b && !a.dead && distance(p, a.goal) < 0.32),
      )
      .sort((a, c) => distance(a, b) - distance(c, b))[0];
    if (beside) start(b, "Socializing", beside, 1.5 + random(f) * 2);
    else start(b, "Pecking", b, 1);
  } else if (random(f) < 0.5) start(b, "Pecking", b, 1 + random(f) * 2);
  else start(b, "Roaming", pick(), 4);
}

// All times use the simulation clock. Only time settled on the nest incubates an egg.
export function stepFlock(
  f: Flock,
  dt: number,
  night: boolean,
  run: Run,
  sound?: Sound,
  held?: { has(id: number): boolean },
) {
  if (!f.journal || !f.rooster) upgradeFlock(f);
  const nest = run.nest;
  f.elapsed += dt;
  if (f.hen < 0 && living(f).length < names.length) {
    f.untilLay = Math.max(0, f.untilLay - dt);
    if (
      !night &&
      !f.untilLay &&
      !f.birds.some((b) => b.fightUntil > f.elapsed)
    ) {
      const hens = f.birds.filter((b) => b.age >= 120 && !b.dead && !held?.has(b.id));
      const hen = hens[Math.max(0, f.birds.length - 3) % hens.length];
      if (hen) {
        f.hen = hen.id;
        start(hen, "Nesting", nest, 0);
      }
    }
  }
  for (const b of f.birds) {
    if (b.dead || held?.has(b.id)) continue;
    b.age += dt;
    b.health = clamp(b.health + 0.004 * dt);
    const activity = b.fightUntil > f.elapsed ? "Scuffle" : b.action;
    b.activities[activity] = (b.activities[activity] ?? 0) + dt;
    if (b.fightUntil > f.elapsed) {
      if (b.id < b.opponent && exchange(b.fightUntil - f.elapsed, dt))
        sound?.("squawk", b);
      continue;
    }
    const waypoint = run.waypoint(b, b.goal);
    const d = distance(b, waypoint);
    if (d > 0.001) {
      const step = Math.min(
        1,
        (dt *
          (b.action === "Fleeing" || b.action === "Chasing" ? 1.35 : 0.52)) /
          d,
      );
      b.x += (waypoint.x - b.x) * step;
      b.z += (waypoint.z - b.z) * step;
      b.energy = clamp(b.energy - dt * 0.009);
      continue;
    }
    if (b.id === f.hen) {
      if (!f.brood) experience(f, b, undefined, "Laid egg", 0, 0);
      b.action = "Brooding";
      b.energy = clamp(b.energy + dt * 0.04);
      f.brood += dt;
      if (f.brood >= 36) {
        const inherit = (n: number) => clamp(n + 0.4 * (random(f) - 0.5));
        // A hatchling takes over the name and roost of a bird that was lost.
        const gone = f.birds.find((a) => a.dead && !held?.has(a.id));
        const id = gone?.id ?? f.birds.length;
        const chick = bird(
          id,
          inherit(b.innate.social),
          inherit(b.innate.bold),
          b.id,
        );
        Object.assign(chick, nest, { goal: { ...nest } });
        f.birds[id] = chick;
        for (const a of f.birds) {
          a.affinity[id] = a.nextBond[id] = 0;
          if (a.mother === id && a !== chick) a.mother = -1;
        }
        experience(f, b, chick, "Hatched chick", 0.09, 0.055);
        experience(f, chick, b, "Hatched", 0.12, 0.02);
        sound?.("crack", nest);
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
    choose(f, b, night, run, sound);
    if (!night && b.age < 120 && b.action === "Pecking") sound?.("tweet", b);
  }
}
export function validFlock(f: Flock) {
  const between = (v: number, a = 0, b = Number.MAX_SAFE_INTEGER) =>
    Number.isFinite(v) && v >= a && v <= b;
  const validTotals = (v: Record<string, number>) =>
    v !== null &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.values(v).every((n) => between(n));
  const point = (p: Point) =>
    between(p?.x, -4.5, 4.5) && between(p?.z, -7.5, 7.5);
  return (
    Array.isArray(f?.birds) &&
    (f.journal === undefined || validJournal(f.journal, 48)) &&
    (f.sounds === undefined || validTotals(f.sounds)) &&
    (f.recentSounds === undefined ||
      (Array.isArray(f.recentSounds) &&
        f.recentSounds.length <= 20 &&
        f.recentSounds.every(
          (s) =>
            between(s?.time) &&
            between(s.deck, 0, 2) &&
            Number.isFinite(s.x) &&
            Number.isFinite(s.z) &&
            ["crow", "tweet", "crack", "squawk", "cluck"].includes(s.kind),
        ))) &&
    between(f.birds.length, 3, names.length) &&
    Number.isInteger(f.seed) &&
    between(f.seed, 0, 4294967295) &&
    between(f.elapsed) &&
    between(f.untilLay, 0, 48) &&
    between(f.brood, 0, 36) &&
    Number.isInteger(f.hen) &&
    between(f.hen, -1, f.birds.length - 1) &&
    (f.hen < 0 ? f.brood === 0 : living(f).length < names.length && !f.birds[f.hen].dead) &&
    (f.rooster === undefined || (between(f.rooster?.health, 0, 1) && typeof f.rooster.dead === "boolean")) &&
    f.birds.every(
      (b, i) =>
        b?.id === i &&
        point(b) &&
        point(b.goal) &&
        between(b.energy, 0, 1) &&
        between(b.age, i < 3 && b.mother === -1 ? 120 : 0) &&
        (b.health === undefined || between(b.health, 0, 1)) &&
        (b.dead === undefined || typeof b.dead === "boolean") &&
        between(b.social, 0, 1) &&
        between(b.bold, 0, 1) &&
        between(b.timer, -Number.MAX_SAFE_INTEGER, 4) &&
        between(b.encounters) &&
        (b.innate === undefined ||
          (between(b.innate?.social, 0, 1) && between(b.innate?.bold, 0, 1))) &&
        (b.activities === undefined || validTotals(b.activities)) &&
        (b.nextBond === undefined ||
          (Array.isArray(b.nextBond) &&
            b.nextBond.length === names.length &&
            b.nextBond.every((n) => between(n)))) &&
        (b.fightUntil === undefined || between(b.fightUntil)) &&
        (b.truce === undefined || between(b.truce)) &&
        (b.opponent === undefined ||
          (Number.isInteger(b.opponent) &&
            between(b.opponent, -1, f.birds.length - 1))) &&
        (!(b.fightUntil > f.elapsed) ||
          (b.opponent >= 0 &&
            b.opponent !== i &&
            f.birds[b.opponent]?.opponent === i &&
            f.birds[b.opponent].fightUntil === b.fightUntil)) &&
        Number.isInteger(b.mother) &&
        between(b.mother, -1, f.birds.length - 1) && b.mother !== i &&
        actions.includes(b.action) &&
        (i === f.hen) === (b.action === "Nesting" || b.action === "Brooding") &&
        Array.isArray(b.affinity) &&
        b.affinity.length === names.length &&
        b.affinity.every((v) => between(v, -1, 1)),
    )
  );
}
