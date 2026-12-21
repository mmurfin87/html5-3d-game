import { fitsFloor, type Position } from "./ship.ts";
type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const nearest = (points: Point[], p: Point) =>
  points.reduce((a, b) => (distance(p, a) <= distance(p, b) ? a : b));
const key = (p: Point) => p.x + "," + p.z;
const traits = [
  {
    name: "Willow",
    confidence: 0.8,
    curiosity: 0.45,
    sociability: 0.65,
    sensitivity: 0.3,
    activity: 0.45,
  },
  {
    name: "Biscuit",
    confidence: 0.2,
    curiosity: 0.35,
    sociability: 0.95,
    sensitivity: 0.9,
    activity: 0.3,
  },
  {
    name: "Scout",
    confidence: 0.65,
    curiosity: 0.95,
    sociability: 0.3,
    sensitivity: 0.5,
    activity: 0.9,
  },
];
type Sound = "Thunder" | "Gunfire" | "Call";
type Action =
  "Rest" | "Wander" | "Follow" | "Approach" | "Investigate" | "Retreat";
type Choice = { action: Action; target: string; score: number };
type Place = {
  familiarity: number;
  safety: number;
  comfort: number;
  lastVisited: number;
};
type Bond = { familiarity: number; trust: number; affection: number };
type Value = { reward: number; count: number };
type Entry = { action: string; target: string; before: number; after: number };
function create(i: number, p: Point) {
  return {
    ...p,
    name: traits[i].name,
    confidence: 0,
    sociability: 0,
    fear: 0,
    energy: 0.64 + i * 0.12,
    social: i === 1 ? 0.95 : 0.3,
    explore: i === 2 ? 0.95 : 0.4,
    places: {} as Record<string, Place>,
    bonds: {} as Record<string, Bond>,
    values: {} as Record<string, Value>,
    sounds: {
      Thunder: { danger: 0.85, count: 0 },
      Gunfire: { danger: 0.95, count: 0 },
      Call: { danger: 0, count: 0 },
    },
    evidence: { brave: 0, company: 0 },
    history: [] as Entry[],
  };
}
type Dog = ReturnType<typeof create>;
function task() {
  return {
    action: "Rest" as Action,
    target: "",
    age: 0,
    arrived: 0,
    pet: false,
    peak: 0,
    choices: [] as Choice[],
    moving: false,
    goal: null as Point | null,
    waypoint: null as Point | null,
    shot: null as Point | null,
    signal: "" as Sound | "",
    quiet: { Thunder: 0, Gunfire: 0, Call: 0 },
    noticed: [] as string[],
  };
}

function bond(d: Dog, id: string) {
  return (d.bonds[id] ??= { familiarity: 0, trust: 0.5, affection: 0.5 });
}
function place(d: Dog, id: string) {
  return (d.places[id] ??= {
    familiarity: 0,
    safety: 0.5,
    comfort: 0.5,
    lastVisited: -100,
  });
}
function remember(
  d: Dog,
  action: string,
  target: string,
  before: number,
  after: number,
) {
  d.history.unshift({ action, target, before, after });
  d.history.length = Math.min(20, d.history.length);
}
function reinforce(d: Dog, action: Action, target: string, outcome: number) {
  const v = (d.values[action + " " + target] ??= { reward: 0.5, count: 0 });
  const before = v.reward;
  v.reward += 0.25 * (outcome - before);
  v.count++;
  remember(d, action, target, before, v.reward);
}
// Build the largest connected Engineering floor region only on layout changes.
// Precompute one next hop per pair so chasing moving actors needs no path search.
function floor() {
  const cells: Point[] = [];
  for (let z = -6; z <= 6; z++)
    for (let x = -3; x <= 3; x++)
      if (fitsFloor({ deck: 0, x, z })) cells.push({ x, z });
  const next = new Map<Point, Map<Point, Point>>();
  let nodes: Point[] = [];
  for (const end of cells) {
    const hops = new Map([[end, end]]);
    for (const p of hops.keys())
      for (const q of cells) {
        if (hops.has(q) || distance(p, q) !== 1) continue;
        if (!fitsFloor({ deck: 0, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }))
          continue;
        hops.set(q, p);
      }
    next.set(end, hops);
    if (hops.size > nodes.length) nodes = [...hops.keys()];
  }
  const spots: Point[] = [];
  for (const [x, z] of [
    [-2, -6],
    [2, -6],
    [0, -3],
    [-2, 0],
    [2, 0],
    [0, 3],
    [-2, 6],
    [2, 6],
  ]) {
    if (nodes.length) {
      const n = nearest(nodes, { x, z });
      if (!spots.includes(n)) spots.push(n);
    }
  }
  return { nodes, spots, next };
}
export class Pack {
  map!: ReturnType<typeof floor>;
  dogs: Dog[] = [];
  tasks: ReturnType<typeof task>[] = [];
  time = 0;
  day = 1;
  tick = 0;
  previous: Point[] = [];
  constructor() {
    this.reset();
  }
  reset(save?: { dogs: Dog[]; day: number; time: number }) {
    this.map = floor();
    this.day = save?.day ?? 1;
    this.time = save?.time ?? 0;
    this.tick = 0;
    this.previous = [];
    this.tasks = traits.map(task);
    const { spots, nodes } = this.map;
    this.dogs = nodes.length
      ? traits.map((t, i) => {
          const d = save?.dogs?.[i];
          if (!d || d.name !== t.name)
            return create(i, spots[i % spots.length]);
          const copy = structuredClone(d);
          if (
            !fitsFloor({ ...copy, deck: 0 }) ||
            distance(copy, nearest(nodes, copy)) > 0.51
          )
            Object.assign(copy, nearest(nodes, copy));
          return copy;
        })
      : [];
  }
  save() {
    return structuredClone({ dogs: this.dogs, time: this.time, day: this.day });
  }
  personality(i: number) {
    const t = traits[i],
      d = this.dogs[i];
    return {
      ...t,
      confidence: clamp(t.confidence + d.confidence),
      sociability: clamp(t.sociability + d.sociability),
    };
  }
  sound(s: Sound, intensity = 1, source?: Point) {
    this.dogs.forEach((d, i) => {
      const t = this.tasks[i],
        p = this.personality(i);
      if (t.quiet[s] <= 0) {
        if (s !== "Call")
          d.fear = clamp(
            d.fear +
              clamp(intensity) *
                p.sensitivity *
                (1.2 - p.confidence * 0.5) *
                d.sounds[s].danger,
          );
        if (s === "Gunfire")
          t.shot = source ? nearest(this.map.spots, source) : null;
        t.signal = s;
        t.peak = Math.max(t.peak, d.fear);
      }
      t.quiet[s] = s === "Call" ? 1 : 4;
    });
  }
  pet(player: Position) {
    if (!this.dogs.length || player.deck !== 0) return;
    const i = this.dogs.indexOf(nearest(this.dogs, player) as Dog),
      d = this.dogs[i],
      t = this.tasks[i];
    if (distance(d, player) > 1.25 || t.pet) return;
    t.pet = true;
    const b = bond(d, "Player"),
      before = b.affection;
    b.affection += 0.2 * (1 - b.affection);
    b.trust += 0.15 * (1 - b.trust);
    d.social *= 0.5;
    d.fear *= 0.6;
    remember(d, "Pet", "Player", before, b.affection);
    if (t.target === "Player" || t.target === "Call")
      reinforce(d, t.action, t.target, 1);
    return d.name;
  }
  finish(i: number, interrupted = false) {
    const d = this.dogs[i],
      t = this.tasks[i];
    if (!t.target || !t.arrived) return;
    const loc = place(d, key(nearest(this.map.spots, d)));
    if (t.action === "Rest") {
      const before = loc.comfort;
      loc.comfort +=
        0.2 *
        (clamp(
          0.65 +
            0.25 * Number(t.pet) +
            0.1 * Number(t.noticed.length > 0) -
            t.peak,
        ) -
          before);
      remember(d, "Rest", t.target, before, loc.comfort);
    } else if (!interrupted) {
      if (t.action === "Wander" || t.action === "Investigate") {
        d.explore *= 0.35;
        if (t.peak < 0.35) d.evidence.brave += 1 - loc.familiarity;
      }
      if (
        ["Approach", "Follow", "Investigate"].includes(t.action) &&
        !(t.pet && (t.target === "Player" || t.target === "Call"))
      )
        reinforce(d, t.action, t.target, clamp(0.65 - t.peak));
    }
  }
  step(dt: number, player: Position, day: number) {
    this.time += dt;
    this.tick += dt;
    const sample = this.tick >= 0.25 - 1e-8;
    if (sample) this.tick -= 0.25;
    const actors = [{ ...player, name: "Player" }, ...this.dogs];
    this.dogs.forEach((d, i) => {
      if (day !== this.day) {
        const e = d.evidence;
        d.confidence = Math.min(
          0.3,
          d.confidence + 0.005 * Math.tanh(e.brave / 4),
        );
        d.sociability = Math.min(
          0.3,
          d.sociability + 0.005 * Math.tanh(e.company / 10),
        );
        e.brave = e.company = 0;
      }
      const t = this.tasks[i];
      t.age += dt;
      if (sample) this.observe(i, actors, player.deck === 0);
      if (!t.waypoint) return;
      const n = distance(t.waypoint, d);
      const step = Math.min(
        n,
        dt * (t.action === "Retreat" ? 2.7 : 1 + traits[i].activity),
      );
      t.moving = n > 0.001;
      if (n > 0) {
        d.x += ((t.waypoint.x - d.x) * step) / n;
        d.z += ((t.waypoint.z - d.z) * step) / n;
      }
    });
    if (sample) this.previous = actors.map(({ x, z }) => ({ x, z }));
    this.day = day;
  }
  observe(i: number, actors: (Point & { name: string })[], onDeck: boolean) {
    const d = this.dogs[i],
      p = this.personality(i),
      t = this.tasks[i],
      { nodes, spots, next } = this.map;
    const here = nearest(nodes, d),
      home = nearest(spots, d),
      loc = place(d, key(home));
    const playerInside =
      onDeck && distance(actors[0], nearest(nodes, actors[0])) < 1.1;
    const busy = (n: Point) =>
      this.tasks.some((other, j) => i !== j && other.goal === n);
    const near = actors.filter(
      (a, j) => a !== d && (j !== 0 || playerInside) && distance(a, d) < 7,
    );
    t.noticed = near.map((a) => a.name);
    const friends = near.filter((a) => distance(a, d) < 1.5);
    const resting = t.action === "Rest" && t.arrived > 0;
    d.energy = clamp(
      d.energy + (resting ? 0.016 : -0.004 * (1.3 - p.activity)),
    );
    d.social = clamp(
      d.social + (friends.length ? -0.017 : 0.007 * p.sociability),
    );
    d.explore = clamp(d.explore + 0.009 * p.curiosity);
    d.fear = Math.max(0, d.fear - 0.013 * (1 + p.confidence));
    loc.familiarity += 0.005 * (1 - loc.familiarity);
    loc.lastVisited = this.time;
    loc.safety += 0.004 * (1 - d.fear - loc.safety);
    for (const a of friends) {
      const b = bond(d, a.name);
      b.familiarity += 0.006 * (1 - b.familiarity);
      if (d.fear < 0.2) {
        b.trust += 0.002 * (1 - b.trust);
        b.affection += 0.002 * (1 - b.affection);
        d.evidence.company += 0.025 * (1 - b.familiarity);
      }
    }
    for (const s of Object.keys(t.quiet) as Sound[]) {
      if (t.quiet[s] > 0 && (t.quiet[s] -= 0.25) <= 0) {
        const sound = d.sounds[s],
          before = sound.danger;
        sound.count++;
        sound.danger *= 0.88;
        if (s !== "Call") remember(d, "Habituate", s, before, sound.danger);
      }
    }
    const targets = new Map<string, Point>(spots.map((n) => [key(n), n]));
    for (const a of near) targets.set(a.name, a);
    if (onDeck)
      targets.set(
        "Call",
        playerInside ? actors[0] : nearest(nodes, { x: 0, z: -6 }),
      );
    if (t.shot) targets.set("Gunfire", t.shot);
    const old = targets.get(t.target);
    if (
      old &&
      (distance(d, old) < (spots.includes(old) ? 0.14 : 1.05) ||
        (t.goal && distance(d, t.goal) < 0.02 && distance(t.goal, old) < 1.55))
    )
      t.arrived += 0.25;
    const interrupted = !!t.signal || !old;
    if (
      interrupted ||
      t.age > 14 ||
      t.arrived > (resting ? 8 : t.action === "Follow" ? 6 : 2.5)
    ) {
      this.finish(i, interrupted);
      const choices: Choice[] = [];
      function offer(action: Action, target: string, score: number) {
        const learned = d.values[action + " " + target]?.reward ?? 0.5;
        choices.push({
          action,
          target,
          score:
            score +
            0.6 * (learned - 0.5) -
            (action === t.action && target === t.target ? 0.18 : 0),
        });
      }
      for (const n of spots) {
        const id = key(n),
          l = place(d, id),
          cost = 0.018 * distance(d, n) + (busy(n) ? 1 : 0);
        offer("Rest", id, 1.4 * (1 - d.energy) + 0.45 * l.comfort - cost);
        offer(
          "Wander",
          id,
          0.5 * d.explore +
            0.35 * p.curiosity +
            0.25 * d.energy +
            0.3 * (1 - l.familiarity) -
            cost -
            0.4 * Number(this.time - l.lastVisited < 15),
        );
        const separation =
          t.shot && t.quiet.Gunfire
            ? Math.min(6, distance(n, t.shot)) * 0.04
            : 0;
        offer(
          "Retreat",
          id,
          2 * d.fear + 0.4 * l.safety - cost - 0.3 + separation,
        );
      }
      for (const a of near) {
        const b = bond(d, a.name),
          prev = this.previous[actors.indexOf(a)];
        const appeal =
          d.social * 0.65 +
          0.38 * p.sociability +
          0.45 * b.affection -
          0.025 * distance(d, a);
        offer("Approach", a.name, appeal);
        if (prev && distance(prev, a) > 0.05)
          offer("Follow", a.name, appeal + 0.16);
        if (b.trust > 0.55)
          offer("Retreat", a.name, 2 * d.fear + 0.4 * b.trust - 0.22);
      }
      if (t.signal === "Call" && onDeck)
        offer("Investigate", "Call", 1.1 + p.sociability * 0.6);
      if (t.signal === "Gunfire" && t.shot) {
        offer(
          "Investigate",
          "Gunfire",
          0.6 + p.curiosity + p.confidence * 0.3 - d.fear,
        );
      }
      choices.sort((a, b) => b.score - a.score);
      Object.assign(t, choices[0], {
        goal: null,
        age: 0,
        arrived: 0,
        peak: d.fear,
        pet: false,
        signal: "",
        choices,
      });
    }
    const goal = targets.get(t.target);
    if (!goal) {
      t.waypoint = null;
      t.moving = false;
      return;
    }
    let end = nearest(nodes, goal);
    if (!spots.includes(goal)) {
      // Reserve a separate cell beside a shared companion, leaving room for other dogs.
      const options = nodes.filter(
        (n) =>
          !busy(n) && distance(n, goal) <= 1.45 && distance(n, goal) > 0.48,
      );
      if (options.length)
        end = t.goal && options.includes(t.goal) ? t.goal : nearest(options, d);
    }
    t.goal = end;
    const stop = distance(end, d) < 0.01;
    if (stop) t.waypoint = null;
    else if (!t.waypoint || distance(d, t.waypoint) < 0.001)
      t.waypoint = next.get(end)!.get(here)!;
    if (!t.waypoint) t.moving = false;
  }
}

// Validate serialized knowledge before handing it to the simulation.
export function validPack(save: ReturnType<Pack["save"]>) {
  const unit = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1;
  const count = (x: number) => Number.isFinite(x) && x >= 0;
  return (
    save &&
    count(save.time) &&
    Number.isInteger(save.day) &&
    save.day >= 1 &&
    Array.isArray(save.dogs) &&
    [0, 3].includes(save.dogs.length) &&
    save.dogs.every(
      (d, i) =>
        d?.name === traits[i].name &&
        Number.isFinite(d.x) &&
        Number.isFinite(d.z) &&
        [
          d.confidence,
          d.sociability,
          d.fear,
          d.energy,
          d.social,
          d.explore,
        ].every(unit) &&
        count(d.evidence?.brave) &&
        count(d.evidence?.company) &&
        (["Call", "Thunder", "Gunfire"] as Sound[]).every(
          (s) => unit(d.sounds?.[s]?.danger) && count(d.sounds[s].count),
        ) &&
        d.places &&
        Object.values(d.places).every(
          (l) =>
            unit(l?.safety) &&
            unit(l.comfort) &&
            unit(l.familiarity) &&
            Number.isFinite(l.lastVisited),
        ) &&
        d.bonds &&
        Object.values(d.bonds).every(
          (b) => unit(b?.affection) && unit(b.trust) && unit(b.familiarity),
        ) &&
        d.values &&
        Object.values(d.values).every(
          (v) => unit(v?.reward) && count(v.count),
        ) &&
        Array.isArray(d.history) &&
        d.history.length <= 20 &&
        d.history.every(
          (h) =>
            typeof h?.action === "string" &&
            typeof h.target === "string" &&
            unit(h.before) &&
            unit(h.after),
        ),
    )
  );
}
