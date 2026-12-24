import {dryCoat,soak,shakeOff,shakeSeconds,stride,pawStep} from "./petCoat.ts";
import {conditionsAt,encounter,weatherState,type Sky,type Reaction} from "./animalWeather.ts";
import { fightSeconds, warningSeconds, rubSeconds } from "./animalDisplay.ts";
import { response } from "./affection.ts";
import { inReach } from "./petting.ts";
import {
  refugeSeconds,
  refuges,
  trail,
  escapeRoute,
  type Refuge,
} from "./refuges.ts";
import { pens } from "./pen.ts";
import { names as birdNames } from "./chickens.ts";
import { adjust, journal, record, validJournal } from "./experiences.ts";
import { footing, type Deposit } from "./snow.ts";
import { beside, flightHeight, settleTraveler, travel as walk } from "./travel.ts";
import { tile, fitsFloor, type Position } from "./ship.ts";
import { isPlayer, type PlayerId, type Presence } from "./player.ts";
import { keepSleeping, restScore } from "./rest.ts";
import { CabDoors } from "./doors.ts";
import { distance, flat, key, nearest, floor } from "./dogRoutes.ts";
import type { horde } from "./horde.ts";
import type { Animal } from "./hunt.ts";
import type { Hold } from "./holds.ts";
import type { Snatch } from "./snatch.ts";
import { exposed } from "./exposure.ts";
import { vulnerable } from "./struggle.ts";
type Horde = ReturnType<typeof horde>;
export type Defense = Pick<Horde, "voices" | "bite" | "gnaw"> & Partial<Pick<Horde, "blows">>;
type Boarder = Defense["voices"][number];
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const walkingSpeed = (activity: number) => 1 + activity;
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
  {
    name: "Miso",
    confidence: 0.62,
    curiosity: 0.56,
    sociability: 0.84,
    sensitivity: 0.46,
    activity: 0.38,
  },
  {
    name: "Soot",
    confidence: 0.48,
    curiosity: 0.98,
    sociability: 0.21,
    sensitivity: 0.74,
    activity: 0.77,
  },
];
const dogCount = 3;
export const isCat = (i: number) => i >= dogCount;
type Sound = "Thunder" | "Gunfire" | "Call";
type Action =
  | "Chase"
  | "Escape"
  | "Perch"
  | "Hide"
  | "Rest"
  | "Sniff"
  | "Survey"
  | "Lookout"
  | "Watch"
  | "Wander"
  | "Follow"
  | "Approach"
  | "Investigate"
  | "Retreat"
  | "Attack";
type Choice = {
  action: Action;
  target: string;
  score: number;
  reason?: string;
  influence?: number;
};
type Place = {
  familiarity: number;
  safety: number;
  comfort: number;
  lastVisited: number;
  naps?: number;
  lastNap?: number;
};
type Bond = {
  nextVisit?: number;
  familiarity: number;
  trust: number;
  affection: number;
};
type Value = { reward: number; count: number };
type Entry = { action: string; target: string; before: number; after: number };
function create(i: number, p: Position) {
  return {
    ...p,
    anchor: key(p),
    transit: "",
    name: traits[i].name,
    confidence: 0,
    sociability: 0,
    fear: 0,
    health: 1,
    dead: false,
    energy: isCat(i) ? 0.72 : 0.64 + i * 0.12,
    social: i === 3 ? 0.85 : i === 1 ? 0.95 : 0.3,
    explore: i === 4 ? 0.95 : i === 2 ? 0.95 : 0.4,
    places: {} as Record<string, Place>,
    bonds: {} as Record<string, Bond>,
    values: {} as Record<string, Value>,
    sounds: {
      Thunder: { danger: 0.85, count: 0 },
      Gunfire: { danger: 0.95, count: 0 },
      Call: { danger: 0, count: 0 },
    },
    coat: dryCoat(),
    journal: journal(),
    evidence: { brave: 0, company: 0 },
    history: [] as Entry[],
  };
}
type Dog = ReturnType<typeof create>;
function observations() {
  return {
    activitySeconds: {} as Record<string, number>,
    deckSeconds: {} as Record<string, number>,
    sleepSecondsByTile: {} as Record<string, number>,
    closeSeconds: {} as Record<string, number>,
    barks: 0,
    bites: 0,
    pets: 0,
    switches: 0,
    decisions: 0,
    rankingChanges: 0,
    socialChoices: {} as Record<string, number>,
    recentDecisions: [] as {
      time: number;
      tile: string;
      action: Action;
      target: string;
      energy: number;
      fear: number;
      why: string;
      topScores: Choice[];
    }[],
  };
}
function countSample(times: Record<string, number>, id: string) {
  times[id] = (times[id] ?? 0) + 0.25;
}
function task() {
  return {
    shakeStart:-Infinity, shakeSnow:0, shakeWater:0, stride:stride(),
    action: "Rest" as Action,
    target: "",
    age: 0,
    arrived: 0,
    pet: false,
    peak: 0,
    choices: [] as Choice[],
    moving: false,
    waiting: false,
    defending: false,
    weather:weatherState(),
    lastPause: -100,
    lastClimb: -100,
    climbedAt: 0,
    sniffNext: true,
    shelter: null as Refuge | null,
    lastWatch: -100,
    lastBite: -Infinity,
    lastBark: -Infinity,
    lastPet: -Infinity,
    lastPlay: -Infinity,
    delight: 0,
    facing: 0,
    goal: null as Position | null,
    waypoint: null as Position | null,
    held: undefined as Hold<Animal> | Snatch<Animal> | undefined,
    shot: null as Position | null,
    signal: "" as Sound | "",
    caller: undefined as PlayerId | undefined, // Who last called them.
    quiet: { Thunder: 0, Gunfire: 0, Call: 0 },
    contact: {} as Record<string, number>,
    truce: 0,
    display: "",
    displayUntil: 0,
    rival: -1,
    challenger: false,
    withdrawalPending: false,
    avoid: "",
    avoidUntil: 0,
    scares: { Thunder: 0, Gunfire: 0, Call: 0 },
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
export class Pack {
  readonly watch = new Map<Position, Position>();
  refuges = new Map<Position, Refuge>();
  catSpots: Position[] = [];
  map!: ReturnType<typeof floor>;
  dogs: Dog[] = [];
  tasks: ReturnType<typeof task>[] = [];
  time = 0;
  day = 1;
  tick = 0;
  recordingStart = 0;
  stats = traits.map(observations);
  previous = new Map<string, Position>(); // Where everyone was, by name.
  doors: CabDoors;
  boarders: Boarder[] = [];
  // Crew the pets can notice, befriend and follow, like the players.
  people: (Position & { name: string })[] = [];
  heard?: (s: Sound, intensity: number) => void;
  lastAlert = -Infinity;
  onPrint?:(p:Position,yaw:number,wet:number,cat:boolean)=>void;
  onShake?:(i:number,flakes:boolean)=>void;
  weatherNotice?:(i:number,r:Reaction)=>void;
  dispute?: (i: number, j: number, kind: string) => void;
  meow?: (i: number) => void;
  alert?: (i: number, deck: number, x: number) => void;
  constructor(doors: CabDoors) {
    this.doors = doors;
    this.reset();
  }
  reset(save?: { dogs: Dog[]; day: number; time: number }) {
    this.map = floor(this.doors);
    this.day = save?.day ?? 1;
    this.time = save?.time ?? 0;
    this.tick = 0;
    this.recordingStart = this.time;
    this.stats = traits.map(observations);
    this.boarders = [];
    this.lastAlert = -Infinity;
    this.previous.clear();
    this.tasks = traits.map(task);
    const { spots, nodes } = this.map;
    this.chase = undefined;
    this.chaseAfter = this.time + 10;
    this.refuges = refuges(this.map);
    this.watch.clear();
    const pen = pens(this.map.plan)[0];
    if (pen) {
      for (const n of nodes) {
        if (n.deck !== pen.deck) continue;
        const cell = pen.cells.find(
          (c) => Math.abs(n.x - c.x) + Math.abs(n.z - c.z) === 1,
        );
        if (cell) this.watch.set(n, { ...cell, deck: pen.deck });
      }
    }
    this.catSpots = [
      ...new Set([
        ...spots,
        ...this.watch.keys(),
        ...[...this.refuges]
          .filter(([, site]) => site.kind === "tree")
          .map(([entry]) => entry),
      ]),
    ];
    this.dogs = nodes.length
      ? traits.map((t, i) => {
          const d = save?.dogs?.[i];
          if (!d || d.name !== t.name)
            return create(
              i,
              isCat(i)
                ? nearest(
                    spots,
                    i === 3
                      ? { deck: 1, x: -3, z: 5 }
                      : { deck: 2, x: 3, z: 5 },
                  )
                : spots[i % spots.length],
            );
          const copy = structuredClone(d);
          copy.coat ??= dryCoat();
          copy.journal ??= journal();
          copy.deck ??= 0;
          copy.health ??= 1;
          copy.dead ??= false;
          this.tasks[i].waypoint = settleTraveler(this.map, copy, nearest(nodes, copy));
          return copy;
        })
      : [];
  }
  // Alive, and not in something's jaws.
  able(i: number) { return !!this.dogs[i] && !this.dogs[i].dead && !this.tasks[i].held; }
  // Cats up a tree or under a table are out of reach.
  private quarry = traits.map((_, i): Animal => {
    const pack = this, cat = isCat(i);
    return {
      name: traits[i].name, size: cat ? 0.68 : 0.8, spine: cat ? 0.2 : 0.27,
      damage: cat ? 0.15 : 0.13,
      get x() { return pack.dogs[i].x; },
      get z() { return pack.dogs[i].z; },
      get deck() { return pack.dogs[i].deck; },
      get health() { return pack.dogs[i].health; },
      set health(n) { pack.dogs[i].health = n; },
      get effort() { return (cat ? 0.09 : 0.06) + 0.08 * pack.personality(i).confidence; },
      exposed: () => {
        const t = pack.tasks[i];
        return pack.able(i) && !t.shelter && Number.isInteger(pack.dogs[i].deck) && (t.waypoint?.deck ?? pack.dogs[i].deck) === pack.dogs[i].deck;
      },
      seized: (hold) => {
        const t = pack.tasks[i];
        if (pack.chase && [pack.chase.dog, pack.chase.cat].includes(i)) pack.endChase();
        pack.finish(i, true);
        Object.assign(t, { held: hold, action: "Rest", target: "", goal: null, arrived: 0, moving: false,
          defending: false, displayUntil: 0, signal: "", choices: [] });
        pack.dogs[i].fear = 1;
      },
      freed: (helper) => {
        pack.tasks[i].held = undefined;
        if (helper) pack.experience(i, helper, "Rescued by", 0.3, 0.5);
      },
      taken: () => {
        const { spots } = pack.map, inside = spots.filter((p) => !exposed(p)), choices = inside.length ? inside : spots;
        const at = cat ? nearest(choices, i === 3 ? { deck: 1, x: -3, z: 5 } : { deck: 2, x: 3, z: 5 }) : choices[i % choices.length];
        Object.assign(pack.dogs[i], { x: at.x, z: at.z, deck: at.deck, anchor: key(at), transit: "" });
        pack.tasks[i].waypoint = null;
      },
      killed: () => {
        const d = pack.dogs[i];
        d.dead = true;
        // Friends notice.
        pack.dogs.forEach((o, j) => {
          if (j === i || o.dead) return;
          const love = o.bonds[d.name]?.affection ?? 0.5;
          o.fear = clamp(o.fear + 0.5 * love);
          record(o.journal, { time: pack.time, actor: o.name, kind: "Lost", other: d.name, at: o.anchor, changes: {} });
        });
      },
      finished: () => { Object.assign(pack.tasks[i], { held: undefined, waypoint: null }); },
    };
  });
  get prey() { return this.dogs.length ? this.quarry : []; }
  chaseNotice?: (dog: string, cat: string, site: Refuge) => void;
  private chase?: {
    dog: number;
    cat: number;
    site: Refuge;
    path: Position[];
    until: number;
  };
  private chaseAfter = 0;
  private endChase() {
    if (!this.chase) return;
    const { dog, cat } = this.chase;
    for (const i of [dog, cat]) {
      const t = this.tasks[i];
      if (["Chase", "Escape", "Perch", "Hide"].includes(t.action)) {
        t.target = "";
        t.shelter = null;
        t.arrived = 0;
      }
    }
    this.chase = undefined;
    this.chaseAfter = this.time + 35;
  }

  private reservedTrees() {
    const reserved = new Set<string>();
    if (this.chase) reserved.add(key(this.chase.site.furniture));
    for (const t of this.tasks) {
      if (t.action !== "Lookout") continue;
      const site = this.refuges.get(this.map.cells.get(t.target)!);
      if (site) reserved.add(key(site.furniture));
    }
    return reserved;
  }
  private pursuit() {
    if (this.chase) {
      const { dog, cat, site, path, until } = this.chase;
      const runner = this.tasks[cat],
        hunter = this.tasks[dog];
      if (
        this.time >= until ||
        !this.able(dog) || !this.able(cat) ||
        this.boarders.length ||
        hunter.signal ||
        runner.signal
      ) {
        this.endChase();
        return;
      }
      if (runner.shelter) return;
      if (!runner.waypoint) {
        const next = path.shift();
        if (!next) {
          runner.shelter = site;
          runner.action = site.kind === "tree" ? "Perch" : "Hide";
          runner.age = 0;
          runner.target = key(site.furniture);
          runner.goal = site.entry;
          hunter.target = "";
          this.chase.until = this.time + refugeSeconds;
          runner.choices = [];
          this.experience(
            cat,
            this.dogs[dog].name,
            site.kind === "tree" ? "Climbed to safety" : "Hid under table",
            0,
            0.3,
            key(site.furniture),
          );
          this.dogs[cat].fear *= 0.4;
          return;
        }
        runner.waypoint = next;
        this.dogs[cat].transit = key(next);
      }
      if (!hunter.waypoint) {
        const from = this.map.cells.get(this.dogs[dog].anchor)!;
        const to = this.map.cells.get(this.dogs[cat].anchor)!;
        const steps = trail(this.map, from, undefined, 6).get(to);
        if (steps && steps.length > 1) {
          hunter.waypoint = steps[0];
          this.dogs[dog].transit = key(steps[0]);
        }
      }
      return;
    }
    if (
      this.time < this.chaseAfter ||
      this.boarders.length ||
      !this.refuges.size
    )
      return;
    for (let i = 0; i < dogCount && i < this.dogs.length; i++) {
      const dog = this.dogs[i],
        t = this.tasks[i],
        p = this.personality(i);
      if (
        !this.able(i) ||
        !["Wander", "Approach", "Follow"].includes(t.action) ||
        isPlayer(t.target) ||
        t.signal ||
        t.defending ||
        t.truce > this.time ||
        dog.energy < 0.36 ||
        dog.fear > 0.2 ||
        t.waypoint
      )
        continue;
      for (let j = dogCount; j < this.dogs.length; j++) {
        const cat = this.dogs[j],
          u = this.tasks[j];
        if (
          !this.able(j) ||
          cat.deck !== dog.deck ||
          distance(cat, dog) > 3.2 ||
          u.truce > this.time ||
          u.signal ||
          u.waypoint ||
          u.defending ||
          cat.energy < 0.22 ||
          cat.fear > 0.3 ||
          !["Wander", "Watch", "Approach"].includes(u.action) ||
          u.arrived
        )
          continue;
        const interest =
          0.45 * p.activity +
          0.35 * p.curiosity +
          0.2 * dog.energy -
          0.35 * bond(dog, cat.name).trust;
        if (interest < 0.32) continue;
        const from = this.map.cells.get(dog.anchor)!,
          start = this.map.cells.get(cat.anchor)!;
        if (!trail(this.map, from, undefined, 3).has(start)) continue;
        const route = escapeRoute(this.map, this.refuges, start, from);
        if (!route || this.reservedTrees().has(key(route.site.furniture)))
          continue;
        this.chase = {
          dog: i,
          cat: j,
          site: route.site,
          path: route.path,
          until: this.time + 10,
        };
        for (const k of [i, j]) {
          const action = k === i ? "Chase" : "Escape",
            target = k === i ? cat.name : dog.name;
          Object.assign(this.tasks[k], {
            action,
            target,
            age: 0,
            pet: false,
            goal: k === i ? start : route.site.entry,
            arrived: 0,
            choices: [{ action, target, score: interest }],
            truce: this.time + 18,
          });
        }
        this.experience(
          i,
          cat.name,
          "Chased cat",
          -0.025,
          0,
          "Movement nearby",
        );
        this.experience(j, dog.name, "Chased by dog", -0.075, -0.5);
        cat.fear = Math.max(cat.fear, 0.3);
        this.chaseNotice?.(dog.name, cat.name, route.site);
        return;
      }
    }
  }
  territory(i: number) {
    const d = this.dogs[i];
    if (d.dead) return;
    let best = "",
      strength = 0;
    for (const [id, l] of Object.entries(d.places)) {
      if (!l.naps || l.naps < 2 || !this.map.cells.has(id)) continue;
      const score =
        l.comfort *
        Math.min(1, l.naps / 4) *
        Math.exp(-(this.time - (l.lastNap ?? 0)) / 480);
      if (score > strength) {
        best = id;
        strength = score;
      }
    }
    return strength >= 0.25 ? { tile: best, strength } : undefined;
  }
  experience(
    i: number,
    other: string,
    kind: string,
    quality: number,
    courage: number,
    reason = "",
  ) {
    const d = this.dogs[i],
      b = bond(d, other);
    const affection = b.affection,
      trust = b.trust;
    b.affection = adjust(affection, quality);
    b.trust = adjust(trust, quality * 0.75);
    d.evidence.company += quality * 16;
    d.evidence.brave += courage;
    remember(d, kind, other, affection, b.affection);
    record(d.journal, {
      time: this.time,
      actor: d.name,
      kind,
      other,
      reason,
      at: d.anchor,
      changes: { affection: [affection, b.affection], trust: [trust, b.trust] },
    });
  }
  // Evaluate both perspectives before the dogs move. A dispute locks both participants.
  interactions(players: readonly Presence[]) {
    const companions = [...this.dogs, ...players, ...this.people];
    this.dogs.forEach((d, i) => {
      const t = this.tasks[i];
      if (!this.able(i)) return;
      const nap = t.action === "Rest" && t.arrived > 0;
      for (const [j, a] of companions.entries()) {
        if (i === j || t.shelter || this.tasks[j]?.shelter || (j < this.dogs.length && !this.able(j))) continue;
        const u = this.tasks[j];
        const close =
          d.deck === a.deck &&
          distance(d, a) < 1.35 &&
          !this.doors.blocksSkitter(d, a, 0.15, d.deck);
        if (!close) {
          t.contact[a.name] = 0;
          continue;
        }
        t.contact[a.name] = (t.contact[a.name] ?? 0) + 0.25;
        if (
          t.defending ||
          u?.defending ||
          this.boarders.length ||
          d.transit ||
          !Number.isInteger(d.deck)
        )
          continue;
        const b = bond(d, a.name);
        const duration = t.contact[a.name];
        const together = u?.action === "Rest" && u.arrived > 0;
        const visiting =
          u?.target === d.name ||
          (u?.action === "Rest" && u.goal === this.map.cells.get(d.anchor));
        if (
          u &&
          nap &&
          !together &&
          duration >= 0.75 &&
          this.time >= t.truce &&
          this.time >= u.truce &&
          (visiting || distance(d, a) < 0.7) &&
          u.target !== "Call" &&
          !isPlayer(u.target) &&
          !u.waypoint
        ) {
          const home = this.territory(i);
          const guarding = home?.tile === d.anchor;
          const trusted = b.trust > 0.72;
          if (
            !trusted &&
            (guarding || d.social < 0.22) &&
            !t.signal &&
            !u.signal
          ) {
            const clash =
              (guarding || b.affection < 0.455) &&
              this.personality(i).confidence > 0.45 &&
              (b.affection < 0.49 || (home?.strength ?? 0) > 0.57);
            const kind = clash ? "Scuffle" : "Warning";
            const reason = guarding ? "Guarding home turf" : "Interrupted rest";
            this.experience(
              i,
              a.name,
              clash ? "Scuffle" : "Disturbed nap",
              clash ? -0.18 : -0.06,
              -0.2,
              reason,
            );
            this.experience(
              j,
              d.name,
              clash ? "Yielded" : "Warned away",
              clash ? -0.21 : -0.045,
              clash ? -2 : -0.4,
              reason,
            );
            t.truce = u.truce = this.time + (clash ? 65 : 28);
            t.display = u.display = kind;
            t.rival = j;
            u.rival = i;
            t.challenger = true;
            u.challenger = false;
            t.displayUntil = u.displayUntil =
              this.time + (clash ? fightSeconds : warningSeconds);
            t.facing = Math.atan2(a.x - d.x, a.z - d.z);
            u.facing = t.facing + Math.PI;
            u.withdrawalPending = true;
            u.avoid = d.name;
            u.avoidUntil = u.displayUntil + 8;
            this.dogs[j].fear = Math.max(
              this.dogs[j].fear,
              clash ? 0.48 : 0.24,
            );
            t.peak = Math.max(t.peak, 0.24);
            this.dispute?.(i, j, kind);
            continue;
          }
        }
        if (
          duration < 1.5 ||
          this.time < (b.nextVisit ?? 0) ||
          d.fear > 0.22 ||
          this.time < t.truce
        )
          continue;
        const outing = t.action === "Wander" && u?.action === "Wander";
        const welcome =
          (t.target === a.name || u?.target === d.name) && !nap && !together;
        if ((nap && together) || outing || welcome) {
          const crowding =
            welcome &&
            duration >= 10 &&
            d.social < 0.1 &&
            this.personality(i).sociability < 0.55;
          const kind = crowding
            ? "Crowded"
            : b.affection < 0.45
              ? "Made peace"
              : nap
                ? "Shared nap"
                : outing
                  ? "Explored together"
                  : "Good company";
          this.experience(
            i,
            a.name,
            kind,
            crowding
              ? -0.055
              : b.affection < 0.45
                ? 0.09
                : nap
                  ? 0.085
                  : outing
                    ? 0.06
                    : 0.035,
            outing ? 0.35 : 0,
          );
          b.nextVisit = this.time + 22;
        }
      }
    });
  }
  behaviorReport(flock?: import("./chickens.ts").Flock) {
    const companions = this.dogs.map((d, i) => ({
      innate: traits[i],
      personality: this.personality(i),
      territory: this.territory(i),
      state: {
        name: d.name,
        anchor: d.anchor,
        energy: d.energy,
        fear: d.fear,
        social: d.social,
        explore: d.explore,
        bonds: d.bonds,
        sounds: d.sounds,
        evidence: d.evidence,
        coat: d.coat,
        journal: d.journal,
        values: d.values,
        history: d.history.slice(0, 5),
        places: Object.fromEntries(
          Object.entries(d.places)
            .filter(([, l]) => l.naps || l.comfort !== 0.5)
            .sort((a, b) => b[1].comfort - a[1].comfort)
            .slice(0, 5),
        ),
      },
      task: {
        action: this.tasks[i].action,
        target: this.tasks[i].target,
        age: this.tasks[i].age,
        arrived: this.tasks[i].arrived,
        waiting: this.tasks[i].waiting,
      },
      session: this.stats[i],
    }));
    return JSON.stringify(
      {
        format: "homeship-animals-v3",
        birdNames,
        notes:
          "switches counts same-action target changes within 1s. rankingChanges counts decisions where removing influence changes the winner. influence is the relationship adjustment to the score. places shows up to five learned comforts.",

        limits: {
          dogExperiences: 24,
          catExperiences: 24,
          flockExperiences: 48,
          decisionsPerDog: 12,
          decisionsPerCat: 12,
        },
        journalTime:
          "seconds on pack or flock clock, oldest first; changes are [before, after]",
        flock: flock && {
          elapsed: flock.elapsed,
          recentSounds: flock.recentSounds,
          sounds: flock.sounds,
          journal: flock.journal,
          birds: flock.birds.map(
            ({
              id,
              mother,
              age,
              action,
              innate,
              social,
              bold,
              affinity,
              activities,
              encounters,
            }) => ({
              id,
              mother,
              age,
              action,
              innate,
              social,
              bold,
              affinity,
              activities,
              encounters,
            }),
          ),
        },
        day: this.day,
        timeSeconds: this.time,
        recordingStartSeconds: this.recordingStart,
        tileKey: "[deck:]x,z (omitted deck is 0)",
        pillows: [...this.map.beds].map(key),
        boarders: this.boarders.length,
        dogs: companions.slice(0, dogCount),
        cats: companions.slice(dogCount),
      },
      (_, v) => (typeof v === "number" ? Math.round(v * 10000) / 10000 : v),
    );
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
  sound(
    s: Sound,
    intensity = 1,
    source?: { x: number; z: number; deck?: number },
    caller?: PlayerId, // Without one, they come to the nearest player.
  ) {
    this.heard?.(s, intensity);
    this.dogs.forEach((d, i) => {
      if (!this.able(i)) return;
      const t = this.tasks[i],
        p = this.personality(i);
      if (s === "Call") t.caller = caller;
      if (t.quiet[s] <= 0) {
        if (s !== "Call")
          d.fear = clamp(
            d.fear +
              clamp(intensity) *
                p.sensitivity *
                (1.2 - p.confidence * 0.5) *
                d.sounds[s].danger,
          );
        t.scares[s] = d.fear;
        if (s === "Gunfire")
          t.shot = source
            ? nearest(this.map.spots, { ...source, deck: source.deck ?? 0 })
            : null;
        t.signal = s;
        t.peak = Math.max(t.peak, d.fear);
      }
      t.quiet[s] = s === "Call" ? 1 : 4;
    });
  }
  canPet(player: Position, i: number) {
    const t = this.tasks[i];
    return (
      this.able(i) &&
      !t.shelter &&
      !t.pet &&
      this.time >= t.displayUntil &&
      this.time - t.lastPet > 5 &&
      inReach(player, this.dogs[i], this.doors)
    );
  }
  // The closest pet, if it can be petted now.
  pettable(player: Position) {
    const candidates = this.dogs.filter((_, j) => this.able(j) && !this.tasks[j].shelter);
    if (!candidates.length) return;
    const i = this.dogs.indexOf(nearest(candidates, player) as Dog);
    return this.canPet(player, i) ? i : undefined;
  }
  pet(player: Presence, i = this.pettable(player)) {
    if (i === undefined || !this.canPet(player, i)) return;
    const d = this.dogs[i],
      t = this.tasks[i];
    t.pet = true;
    const personality = this.personality(i);
    t.lastPet = this.time;
    t.delight = response(
      personality.sociability,
      personality.confidence,
      bond(d, player.name).trust,
      d.fear,
    );
    const scared = d.fear > 0.25;
    this.experience(
      i,
      player.name,
      scared ? "Comforted" : "Pet",
      scared ? 0.26 : 0.2,
      scared ? 2 : 0.15,
    );
    d.social *= 0.5;
    d.fear *= 0.6;

    if (isPlayer(t.target) || t.target === "Call")
      reinforce(d, t.action, t.target, 1);
    this.stats[i].pets++;
    return d.name;
  }
  // Pets decline while asleep, hiding, quarrelling, chasing or facing a boarder.
  canPlay(i: number, rest = 0) {
    const t = this.tasks[i];
    return (
      this.able(i) &&
      !t.shelter &&
      !t.defending &&
      !t.signal &&
      t.target !== "Call" &&
      !(isPlayer(t.target) && t.action === "Follow") &&
      !["Chase", "Escape", "Retreat"].includes(t.action) &&
      !(t.action === "Rest" && t.arrived > 0) &&
      this.time >= t.displayUntil &&
      this.time - Math.max(t.lastPlay, t.lastPet) > rest
    );
  }
  // Turn a pet's attention to someone who has come over to it.
  invite(i: number, name: string) {
    if (!this.canPlay(i)) return false;
    this.finish(i, true);
    Object.assign(this.tasks[i], {
      action: "Approach", target: name, goal: null, age: 0, arrived: 0,
      pet: false, choices: [],
    });
    return true;
  }
  // The same evidence as petting, credited to a crew member's bond.
  playWith(i: number, person: Position & { name: string }, skill: number) {
    const d = this.dogs[i], t = this.tasks[i];
    if (!this.able(i) || t.shelter || !inReach(person, d, this.doors)) return;
    const { sociability, confidence } = this.personality(i);
    const scared = d.fear > 0.25;
    t.delight = response(sociability, confidence, bond(d, person.name).trust, d.fear);
    t.lastPet = t.lastPlay = this.time;
    this.experience(i, person.name, scared ? "Comforted" : isCat(i) ? "Stroked" : "Played together",
      (scared ? 0.16 : 0.1) + 0.12 * skill, scared ? 1 + skill : 0.15);
    d.social *= 0.5;
    d.fear *= 0.75 - 0.35 * skill;
    if (!scared && !isCat(i)) {
      d.explore *= 0.6;
      d.energy = clamp(d.energy - 0.03);
    }
    return { delight: t.delight, scared };
  }
  finish(i: number, interrupted = false) {
    const d = this.dogs[i],
      t = this.tasks[i];
    if (!t.target || !t.arrived) return;
    const spot = nearest(isCat(i) ? this.catSpots : this.map.spots, d);
    const loc = place(d, key(spot));
    if (
      t.action === "Sniff" ||
      t.action === "Survey" ||
      t.action === "Lookout"
    ) {
      if (!interrupted) {
        d.explore *= 0.25;
        reinforce(d, t.action, t.target, clamp(0.7 - t.peak));
      }
    } else if (t.action === "Watch") {
      t.lastWatch = this.time;
      if (!interrupted) {
        d.explore *= 0.35;
        reinforce(d, "Watch", t.target, clamp(0.75 - t.peak));
      }
    } else if (t.action === "Rest") {
      const before = loc.comfort;
      loc.comfort +=
        0.2 *
        (clamp(
          0.65 +
            (this.map.beds.has(spot) ? 0.2 : 0) +
            0.25 * Number(t.pet) +
            0.1 *
              Number(
                t.noticed.some(
                  (n) =>
                    (d.bonds[n]?.trust ?? 0) > 0.65 && (t.contact[n] ?? 0) > 1,
                ),
              ) -
            t.peak,
        ) -
          before);
      if (t.arrived >= 3 && t.peak < 0.35) {
        loc.naps = (loc.naps ?? 0) + 1;
        loc.lastNap = this.time;
      }
      remember(d, "Rest", t.target, before, loc.comfort);
    } else if (!interrupted) {
      if (t.action === "Wander" || t.action === "Investigate") {
        d.explore *= 0.35;
        // A safe first visit is weak evidence. Routine travel teaches no courage.
        if (t.peak < 0.35 && loc.familiarity < 0.15)
          d.evidence.brave += Math.min(
            0.08,
            Math.max(0, 0.6 - d.evidence.brave),
          );
      }
      if (
        ["Approach", "Follow", "Investigate"].includes(t.action) &&
        !(t.pet && (isPlayer(t.target) || t.target === "Call"))
      )
        reinforce(d, t.action, t.target, clamp(0.65 - t.peak));
    }
  }
  height(i: number) {
    return flightHeight(this.map, this.dogs[i], this.tasks[i].waypoint);
  }
  step(dt: number, players: readonly Presence[], day: number, defense?: Defense, snow?: Deposit[],sky?:Sky) {
    this.time += dt;
    this.tick += dt;
    const sample = this.tick >= 0.25 - 1e-8;
    if (sample) {
      this.tick -= 0.25;
      const aboard =
        defense?.voices.filter((a) => a.aboard && !a.delay && !a.climbing) ??
        [];
      // Alert on a boarding edge, combining a rush of enemies into one warning.
      const newcomer = aboard.find((a) => !this.boarders.includes(a));
      const guards = this.dogs.slice(0, dogCount).filter((_, i) => this.able(i));
      if (newcomer && this.time - this.lastAlert >= 5 && guards.length) {
        const i = this.dogs.indexOf(
          nearest(guards, newcomer) as Dog,
        );
        this.tasks[i].lastBark = this.lastAlert = this.time;
        this.stats[i].barks++;
        this.alert?.(i, newcomer.deck, newcomer.x);
      }
      this.boarders = aboard;
    }
    if (sample) {
      this.pursuit();
      this.interactions(players);
    }
    const actors = [...players, ...this.dogs, ...this.people];
    this.dogs.forEach((d, i) => {
      if (d.dead) return;
      if (day !== this.day) {
        const e = d.evidence;
        const before = this.personality(i);
        d.confidence = Math.max(
          -0.3,
          Math.min(0.3, d.confidence * 0.92 + 0.012 * Math.tanh(e.brave / 4)),
        );
        d.sociability = Math.max(
          -0.3,
          Math.min(
            0.3,
            d.sociability * 0.92 + 0.012 * Math.tanh(e.company / 4),
          ),
        );
        const after = this.personality(i);
        record(d.journal, {
          time: this.time,
          actor: d.name,
          kind: "Daily learning",
          other: "",
          at: d.anchor,
          changes: {
            confidence: [before.confidence, after.confidence],
            sociability: [before.sociability, after.sociability],
            courageEvidence: [e.brave, 0],
            socialEvidence: [e.company, 0],
          },
        });
        e.brave = e.company = 0;
      }
      const t = this.tasks[i];
      if (t.held) return;
      t.age += dt;
      if (sample) {
        const previous = t.action;
        const entering = soak(d.coat,d,t.moving,.25,snow,sky);
        this.observe(i, actors, players, defense,snow,sky);
        if (entering && Number.isInteger(d.deck) && (!t.waypoint || t.waypoint.deck===d.deck)
            && !t.defending && !t.shelter && this.time>=t.displayUntil
            && !["Chase","Escape","Retreat"].includes(t.action)
            && ["floor","room","cab"].includes(tile(d.deck,Math.round(d.x),Math.round(d.z),this.map.plan))) {
          t.shakeStart=this.time;
          t.shakeSnow=d.coat.snow;
          t.shakeWater=d.coat.water;
          const flakes=shakeOff(d.coat);
          this.onShake?.(i,flakes);
          record(d.journal,{actor:d.name,kind:flakes?"Shook off snow":"Shook off water",other:"",at:d.anchor,time:this.time,
            changes:{snow:[t.shakeSnow,0],water:[t.shakeWater,d.coat.water]}});
        }
        if (
          t.target &&
          (t.age === 0 ||
            (t.age === dt &&
              (t.shelter || t.action === "Escape" || t.action === "Chase")) ||
            previous !== t.action)
        ) {
          const stats = this.stats[i],
            log = stats.recentDecisions;
          const last = log.at(-1);
          stats.decisions++;
          if (
            last &&
            this.time - last.time <= 1 &&
            last.action === t.action &&
            last.target !== t.target
          )
            stats.switches++;
          const winner = t.choices.find(
            (c) => c.action === t.action && c.target === t.target,
          );
          const scored = winner !== undefined;
          const why = t.defending
            ? "Boarder nearby"
            : t.target === "Call"
              ? "Player called"
              : (scored && winner.reason) ||
                (
                  {
                    Chase: "Nearby cat with escape route",
                    Escape: "Dog in pursuit",
                    Perch: "Reached cat tree",
                    Hide: "Reached table",
                    Watch: "Watch chickens",
                    Investigate: "Heard a sound",
                    Follow: "Keep up with player",
                    Retreat: "Seek safety",
                  } as Partial<Record<Action, string>>
                )[t.action] ||
                t.action;
          if (scored && !t.defending) {
            if (winner.influence)
              stats.socialChoices[why] = (stats.socialChoices[why] ?? 0) + 1;
            // Compare the same eligible choices without explicit bond bonuses.
            if (
              t.choices.some(
                (c) =>
                  c.score - (c.influence ?? 0) >
                  winner.score - (winner.influence ?? 0),
              )
            )
              stats.rankingChanges++;
          }
          log.push({
            time: this.time,
            tile: d.anchor,
            action: t.action,
            target: t.target,
            energy: d.energy,
            fear: d.fear,
            why,
            topScores: scored
              ? t.choices
                  .slice(0, 3)
                  .map(({ action, target, score, influence }) => ({
                    action,
                    target,
                    score,
                    influence,
                  }))
              : [],
          });
          if (log.length > 12) log.shift();
        }
      }
      if (this.time-t.shakeStart<shakeSeconds && t.action==="Wander" && !t.defending) {
        t.moving=false;
        return;
      }
      if (!t.waypoint) return;
      // A short nuzzle can pause a walk, but never a flight or urgent response.
      if (
        isCat(i) &&
        t.delight > 0.5 &&
        this.time - t.lastPet < rubSeconds &&
        !t.defending &&
        !t.signal &&
        ["Approach", "Wander", "Follow", "Rest", "Watch", "Lookout"].includes(
          t.action,
        ) &&
        players.some((p) => p.deck === d.deck && distance(d, p) < 1.35)
      ) {
        t.moving = false;
        return;
      }
      const speed =
        t.action === "Escape"
          ? 2.6
          : t.action === "Chase"
            ? 2.15
            : t.target === "Call" ||
                t.action === "Follow" ||
                t.action === "Attack"
              ? 4.1
              : t.action === "Retreat"
                ? 2.7
                : walkingSpeed(traits[i].activity);
      const step = walk(this.map, this.doors, d, t, speed * (0.6 + 0.4 * d.health), dt, snow);
      if (!step) return;
      const { dx, dz, flight } = step;
      if (d.coat.paws>.05 && !flight && Number.isInteger(d.deck)) {
        const mark=pawStep(t.stride,dx,dz,isCat(i)?.76:1);
        if (mark && footing(snow,d)<.01 &&
            ["floor","room","cab","walk","patio","door","platform"].includes(tile(d.deck,Math.round(d.x),Math.round(d.z),this.map.plan))) {
          this.onPrint?.({deck:d.deck,x:d.x+mark.x,z:d.z+mark.z},mark.yaw,d.coat.paws,isCat(i));
          d.coat.paws*=.965;
        }
      }
    });
    if (sample)
      this.previous = new Map(actors.map(({ name, x, z, deck }) => [name, { x, z, deck }]));
    this.day = day;
  }
  defend(i: number, hops: Map<Position, Position>, defense: Defense) {
    const d = this.dogs[i],
      t = this.tasks[i],
      p = this.personality(i);
    const here = this.map.cells.get(d.anchor)!;
    if (!this.boarders.length) return false;
    const live = this.boarders.filter((a) => !a.delay);
    if (!live.length) return false;
    const local = live.filter(
      (a) => a.deck === d.deck && flat(a, d) < (t.defending ? 6 : 5),
    );
    const candidates = live
      .filter(vulnerable)
      .sort((a, b) => distance(d, a) - distance(d, b));
    let enemy: Boarder | undefined, goal: Position | undefined;
    for (const a of candidates) {
      const node = nearest(this.map.nodes, a);
      if (node.deck === a.deck && hops.has(node)) {
        enemy = a;
        goal = node;
        break;
      }
    }
    // A single intruder draws out Scout. A crowd or a recent scare can change that choice.
    const territory = this.territory(i);
    const center = territory && this.map.cells.get(territory.tile);
    const homeBonus =
      territory && center && enemy && distance(center, enemy) < 2.5
        ? 0.14 * territory.strength
        : 0;
    const attack = isCat(i) ? 0 : p.confidence + 0.12 * p.activity + homeBonus;
    const retreat =
      0.33 +
      0.42 * p.sensitivity +
      0.55 * d.fear +
      0.14 * Math.max(0, local.length - 1);
    const engage = !!enemy && attack > retreat;
    if (!engage && !local.length) return false;
    const action = engage ? "Attack" : "Retreat";
    if (!t.defending) this.finish(i, true);
    if (t.action !== action || !t.defending) t.age = 0;
    t.defending = true;
    t.action = action;
    t.target = "Boarder";
    t.signal = "";
    t.arrived = 0;
    t.waiting = false;
    t.pet = false;
    t.choices = [
      { action: "Attack", target: "Boarder", score: enemy ? attack : 0 },
      { action: "Retreat", target: "Boarder", score: retreat },
    ];
    if (!engage) {
      d.fear = Math.max(d.fear, 0.4 * p.sensitivity);
      // Back out of a flat step toward danger, but always finish a flight.
      if (
        t.waypoint &&
        here.deck === t.waypoint.deck &&
        local.some((a) => flat(t.waypoint!, a) < flat(here, a))
      ) {
        t.waypoint = here;
        d.transit = d.anchor;
      }
      const clearance = (n: Position) =>
        Math.min(...local.map((a) => distance(n, a)));
      goal = here;
      for (const edge of this.map.edges.get(here)!) {
        if (
          hops.get(edge.to) === edge.to &&
          clearance(edge.to) > clearance(goal)
        )
          goal = edge.to;
      }
    }
    t.goal = goal ?? null;
    if (t.waypoint) return true;
    if (
      engage &&
      enemy &&
      enemy.deck === d.deck &&
      flat(d, enemy) <= 0.95 &&
      !this.doors.blocksSkitter(d, enemy, 0.14, d.deck) &&
      [0.25, 0.5, 0.75].every((f) =>
        fitsFloor({
          deck: d.deck,
          x: d.x + f * (enemy!.x - d.x),
          z: d.z + f * (enemy!.z - d.z),
        }, this.map.plan),
      )
    ) {
      t.facing = Math.atan2(enemy.x - d.x, enemy.z - d.z);
      if (this.time - t.lastBite >= 0.95) {
        t.lastBite = this.time;
        this.stats[i].bites++;
        defense.bite(enemy, "DOG", d);
        if (enemy.delay) {
          d.evidence.brave++;
          this.dogs.forEach((ally, j) => {
            if (
              j !== i &&
              ally.deck === d.deck &&
              distance(d, ally) < 4 &&
              ally.fear > 0.15
            ) {
              this.experience(j, d.name, "Protected", 0.16, 1);
              ally.fear *= 0.55;
            }
          });
        }
      }
      return true;
    }
    if (goal && goal !== here) {
      t.waypoint = hops.get(goal)!;
      d.transit = key(t.waypoint);
    }
    return true;
  }
  observe(
    i: number,
    actors: (Position & { name: string })[],
    players: readonly Presence[], // They come first among the actors.
    defense?: Defense,snow?:Deposit[],sky?:Sky,
  ) {
    const d = this.dogs[i],
      p = this.personality(i),
      t = this.tasks[i],
      { nodes } = this.map;
    const spots = isCat(i) ? this.catSpots : this.map.spots;
    const here = this.map.cells.get(d.anchor)!,
      home = nearest(spots, d),
      loc = place(d, key(home));
    const travel = {
      speed: walkingSpeed(p.activity),
      seconds: new Map<Position, number>(),
    };
    const hops = this.map.routes(here, false, travel);
    const tracking =
      t.target === "Call" ||
      (isPlayer(t.target) &&
        (t.action === "Follow" || t.action === "Approach"));
    const aboard = players.filter((a) => a.deck >= -1);
    const caller = players.find((a) => a.name === t.caller) ?? (aboard.length ? nearest(aboard, d) as Presence : undefined);
    // Whoever they are following, or coming to.
    const leader = isPlayer(t.target) ? players.find((a) => a.name === t.target) : caller;
    const onDeck = !!leader && leader.deck >= -1;
    const last = leader && this.previous.get(leader.name);
    const playerMoved = last && distance(leader, last) > 0.05;
    if (tracking && onDeck && playerMoved) {
      if (isPlayer(t.target)) t.action = "Follow";
      if (t.target !== "Call") t.arrived = 0;
    }
    const busy = (n: Position) =>
      this.tasks.some((other, j) => i !== j && other.goal === n);
    const near = actors.filter(
      (a, j) =>
        a !== d &&
        !this.tasks[j - players.length]?.shelter &&
        !(j >= players.length && j < players.length + this.dogs.length && !this.able(j - players.length)) &&
        a.deck === d.deck &&
        distance(a, d) < 7,
    );
    t.noticed = near.map((a) => a.name);
    const friends = near.filter((a) => distance(a, d) < 1.5);
    const resting =
      t.action === "Rest" && t.arrived > 0 && t.displayUntil <= this.time;
    const stats = this.stats[i];
    countSample(
      stats.activitySeconds,
      t.action === "Lookout" && !t.shelter
        ? "Going to climb"
        : t.displayUntil > this.time
          ? t.display
          : !t.target
            ? "Idle"
            : t.waiting
              ? "Blocked"
              : t.action === "Watch" && !t.arrived
                ? "Going to watch"
                : t.action === "Rest" && !resting
                  ? "Going to rest"
                  : t.action,
    );
    countSample(stats.deckSeconds, String(d.deck));
    if (resting) countSample(stats.sleepSecondsByTile, d.anchor);
    for (const a of friends) countSample(stats.closeSeconds, a.name);
    const drainPerSecond = 0.016 * (1.3 - p.activity);
    d.energy = clamp(d.energy + (resting ? 0.016 : -0.25 * drainPerSecond));
    d.health = clamp(d.health + (resting ? 0.003 : 0.0005));
    const needs = { energy: d.energy, drainPerSecond };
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
    }
    for (const s of Object.keys(t.quiet) as Sound[]) {
      if (t.quiet[s] > 0 && (t.quiet[s] -= 0.25) <= 0) {
        const sound = d.sounds[s],
          before = sound.danger;
        sound.count++;
        if (s !== "Call") {
          const scare = t.scares[s];
          sound.danger *= 0.84 + 0.15 * scare;
          d.evidence.brave += 0.4 - 3 * scare;
          remember(d, "Habituate", s, before, sound.danger);
          record(d.journal, {
            time: this.time,
            actor: d.name,
            kind: "Habituate",
            other: s,
            at: d.anchor,
            changes: { danger: [before, sound.danger], fear: [scare, d.fear] },
          });
        }
      }
    }
    if (
      (t.shelter && t.action !== "Lookout") ||
      (t.action === "Escape" && t.target) ||
      (t.action === "Chase" && t.target)
    )
      return;
    if (t.action === "Lookout" && (t.signal || this.boarders.length)) {
      t.shelter = null;
      t.target = "";
    }
    if (defense && this.defend(i, hops, defense)) {
      t.displayUntil = t.avoidUntil = 0;
      return;
    }
    if (t.defending) {
      t.defending = false;
      t.target = "";
    }
    if (t.signal) t.displayUntil = t.avoidUntil = 0;
    if (t.displayUntil > this.time) return;
    const weatherPreference=(kind:string)=>d.values["Weather "+kind]?.reward??.5;
    const contact=conditionsAt(d,snow,sky).filter(c=>c.kind!=="snow underfoot"||t.moving);
    const reaction=!resting&&!t.shelter&&!t.signal&&!this.boarders.length&&contact.length?
      encounter(t.weather,this.time,contact,p,weatherPreference):undefined;
    if(reaction){
      const {kind,mood,reward}=reaction;
      const memory=d.values["Weather "+kind]??={reward:.5,count:0};
      const before=memory.reward;
      memory.reward+=.3*(reward-before);
      memory.count++;
      if(mood!=="Dislike")d.explore*=.7;
      record(d.journal,{actor:d.name,kind:reaction.label,other:kind,time:this.time,at:d.anchor,changes:{preference:[before,memory.reward]}});
      this.weatherNotice?.(i,reaction);
    }
    const seekCover=reaction?.mood==="Dislike"&&!tracking&&!t.signal&&t.action!=="Retreat"&&d.energy>.2;
    const yielding =
      t.avoidUntil > this.time && t.signal !== "Call" && t.target !== "Call";
    const targets = new Map<string, Position>(spots.map((n) => [key(n), n]));
    for (const a of near) targets.set(a.name, a);
    if (caller && caller.deck >= -1) targets.set("Call", caller);
    if (onDeck && tracking) targets.set(leader.name, leader);
    if (t.shot) targets.set("Gunfire", t.shot);
    let old = targets.get(t.target);
    const responding = t.target === "Call" && t.arrived > 0 && playerMoved;
    if (responding && onDeck) {
      if (!t.pet) reinforce(d, "Investigate", "Call", 0.65);
      t.action = "Follow";
      t.target = leader.name;
      t.pet = false;
      t.arrived = 0;
      old = leader;
    }
    if (
      old &&
      !t.waypoint &&
      (!tracking || !playerMoved) &&
      hops.has(nearest(nodes, old)) &&
      (distance(d, old) < (spots.includes(old) ? 0.14 : 1.05) ||
        (t.goal && distance(d, t.goal) < 0.02 && distance(t.goal, old) < 1.55))
    ) {
      if (isCat(i) && t.target === "Call" && !t.arrived) this.meow?.(i);
      t.arrived += 0.25;
    }
    if (t.action === "Lookout" && t.arrived && t.goal && !t.shelter) {
      t.shelter = this.refuges.get(t.goal) ?? null;
      t.climbedAt = this.time;
    }
    // A warning interrupts once, then only suppresses returning to the owner.
    const owner = yielding
      ? this.dogs.find((a) => a.name === t.avoid)
      : undefined;
    const tooClose = owner && distance(d, owner) < 1.6;
    const interrupted =
      seekCover || !old ||
      (tooClose && t.withdrawalPending && t.action !== "Retreat") ||
      t.signal === "Call" ||
      (!!t.signal && !tracking);
    t.withdrawalPending = false;
    if (tracking && t.signal !== "Call") t.signal = "";
    // Time spent getting to bed does not count against sleep. Calls and
    // sounds still trigger a decision, and defense takes priority above.
    const finished =
      t.action === "Rest" && t.arrived > 0
        ? !keepSleeping(needs, t.arrived - 0.25, 3, 0.95)
        : (!tracking && t.age > 28) ||
          t.arrived >
            (t.action === "Lookout"
              ? refugeSeconds
              : t.action === "Survey"
                ? 13
                : t.action === "Sniff"
                  ? 9
                  : t.action === "Watch"
                    ? 12
                    : t.action === "Follow"
                      ? 6
                      : t.action === "Approach"
                        ? 4
                        : 2.5);
    if (interrupted || finished) {
      this.finish(i, interrupted);
      t.shelter = null;
      const choices: Choice[] = [];
      function offer(
        action: Action,
        target: string,
        score: number,
        reason?: string,
        influence = 0,
      ) {
        const learned = d.values[action + " " + target]?.reward ?? 0.5;
        choices.push({
          action,
          target,
          reason,
          influence: influence || undefined,
          score:
            score +
            influence +
            0.6 * (learned - 0.5) -
            (action === t.action && target === t.target ? 0.18 : 0),
        });
      }
      const wary = near.filter((a) => bond(d, a.name).trust < 0.46);
      const favorite = near.filter((a) => bond(d, a.name).affection > 0.52);
      const avoid = wary.find((a) => distance(a, d) < 2.2);
      const reserved = this.reservedTrees();
      const homeTerritory = this.territory(i);
      const rivals = this.dogs.map((_, j) =>
        j === i ? undefined : this.territory(j),
      );
      for (const n of spots) {
        if (!hops.has(n)) continue;
        const id = key(n),
          l = place(d, id),
          occupied = busy(n) ? 1 : 0,
          cost = 0.018 * distance(d, n) + occupied;
        const seconds = travel.seconds.get(n)!;
        const weather=conditionsAt(n,snow,sky);
        const bias=Math.max(-.6,Math.min(.32,weather.reduce((sum,c)=>sum+1.25*(weatherPreference(c.kind)-.5),0)));
        if(seekCover && !weather.length && !occupied && !tooClose)
          offer("Retreat",id,2.3-.035*seconds,"Get out of the "+reaction.kind);
        const site = this.refuges.get(n);
        const unwelcome =
          wary.find((a) => distance(n, a) < 1.6) ??
          (owner && distance(n, owner) < 1.6 ? owner : undefined);
        const companion = favorite.find((a) => distance(n, a) < 1.6);
        const company = unwelcome ? -0.65 : companion ? 0.13 : 0;
        if (
          isCat(i) &&
          site?.kind === "tree" &&
          !reserved.has(key(site.furniture)) &&
          this.time - t.lastClimb > 42 &&
          !this.boarders.length &&
          d.energy > 0.32 &&
          !unwelcome
        ) {
          offer(
            "Lookout",
            id,
            0.59 +
              0.47 * p.curiosity +
              0.38 * d.explore -
              0.046 * seconds -
              occupied -
              d.fear,
            "Survey the room from a nearby tree",
          );
        }
        if (
          n === here &&
          !t.waypoint &&
          t.action === "Wander" &&
          t.arrived &&
          this.time - t.lastPause > 18 &&
          d.energy > 0.35 &&
          !unwelcome
        ) {
          const sniff = !isCat(i) && t.sniffNext;
          offer(
            sniff ? "Sniff" : "Survey",
            id,
            0.57 + 0.58 * p.curiosity + 0.23 * d.explore - 0.6 * d.fear,
            sniff
              ? "Investigate scents after exploring"
              : "Pause to look around",
          );
        }
        if (isCat(i) && this.watch.has(n) && !unwelcome) {
          const recent = this.time - (t.lastWatch ?? -100) < 40;
          offer(
            "Watch",
            id,
            0.5 +
              0.65 * p.curiosity +
              0.42 * d.explore -
              0.024 * travel.seconds.get(n)! -
              occupied -
              (recent ? 1 : 0) -
              d.fear,
          );
        }
        const suitability =
          0.45 * l.comfort +
          0.12 * (l.safety - 0.5) +
          0.06 * l.familiarity +
          (this.map.beds.has(n) ? 0.22 : 0) -
          occupied;
        const claim =
          homeTerritory?.tile === id ? 0.12 * homeTerritory.strength : 0;
        const guarded = rivals.some(
          (r, j) =>
            r?.tile === id &&
            distance(this.dogs[j], n) < 1.35 &&
            bond(d, this.dogs[j].name).trust < 0.7,
        );
        offer(
          "Rest",
          id,
          restScore(
            needs,
            suitability + Math.min(0,bias) +
              claim -
              Math.max(0, d.energy - 0.75) * 2 -
              (guarded ? 0.42 : 0),
            seconds,
          ),
          companion && !unwelcome
            ? "Rest near " + companion.name
            : guarded
              ? "Contested spot"
              : this.map.beds.has(n)
                ? "Comfortable bed"
                : "Recover energy nearby",
          company,
        );
        offer(
          "Wander",
          id,
          bias + 0.5 * d.explore +
            0.35 * p.curiosity +
            0.25 * d.energy +
            0.3 * (1 - l.familiarity) -
            cost -
            0.009 * seconds -
            0.4 * Number(this.time - l.lastVisited < 15),
          companion && !unwelcome
            ? "Explore near " + companion.name
            : bias>.03?"Enjoy familiar weather":"Seek a less familiar spot",
          company,
        );
        const separation =
          t.shot && t.quiet.Gunfire
            ? Math.min(6, distance(n, t.shot)) * 0.04
            : 0;
        offer(
          "Retreat",
          id,
          (owner && distance(d, owner) < 1.6
            ? 2.5 +
              0.22 * Math.min(3, distance(n, owner)) -
              0.06 * travel.seconds.get(n)!
            : 0) +
            2 * d.fear +
            0.4 * l.safety -
            cost -
            0.3 +
            separation,
          tooClose
            ? "Give " + owner.name + " space"
            : avoid
              ? "Avoid " + avoid.name
              : "Seek safety",
          !tooClose && avoid && distance(n, avoid) > 2.5
            ? 1.85 - 0.035 * seconds
            : 0,
        );
      }
      for (const a of near) {
        const b = bond(d, a.name),
          prev = this.previous.get(a.name);
        if (
          (yielding && a.name === t.avoid) ||
          wary.includes(a) ||
          !hops.has(nearest(nodes, a))
        )
          continue;
        const other = this.tasks[actors.indexOf(a) - players.length];
        const asleep = other?.action === "Rest" && other.arrived > 0;
        const appeal =
          d.social * 0.65 +
          0.34 *
            Math.max(0, (d.social - 0.7) / 0.3) *
            Math.min(1, d.energy * 2) -
          (asleep ? 0.4 : 0) +
          0.38 * p.sociability +
          0.45 * b.affection -
          0.025 * distance(d, a);
        const preference = Math.min(
          0.32,
          2 * (b.affection - 0.5) + (b.trust - 0.5),
        );
        const why =
          preference > 0.05 ? "Seek trusted company" : "Social interest";
        offer("Approach", a.name, appeal, why, preference);
        if (prev && distance(prev, a) > 0.05)
          offer("Follow", a.name, appeal + 0.16, why, preference);
        if (b.trust > 0.55)
          offer("Retreat", a.name, 2 * d.fear + 0.4 * b.trust - 0.22);
      }
      if (t.signal === "Call" && targets.has("Call"))
        offer("Investigate", "Call", 3 + p.sociability * 0.6);
      if (!isCat(i) && t.signal === "Gunfire" && t.shot) {
        offer(
          "Investigate",
          "Gunfire",
          0.6 + p.curiosity + p.confidence * 0.3 - d.fear,
        );
      }
      if (!choices.length) {
        t.moving = false;
        return;
      }
      choices.sort((a, b) => b.score - a.score);
      if (choices[0].action === "Lookout") t.lastClimb = this.time;
      if (["Sniff", "Survey"].includes(choices[0].action)) {
        t.lastPause = this.time;
        t.sniffNext = choices[0].action === "Survey";
      }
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
    if (t.waypoint) return;
    t.waiting = false;
    if (!goal) {
      t.waypoint = null;
      t.moving = false;
      return;
    }
    let end = nearest(nodes, goal);
    if (!hops.has(end)) {
      // Keep an active call or follow pending while a manual door is shut.
      t.goal = null;
      t.moving = false;
      t.arrived = 0;
      t.waiting = t.target === "Call" || isPlayer(t.target);
      if (!t.waiting) t.age = 29;
      return;
    }
    if (!spots.includes(goal)) {
      const options = beside(this.map, hops, goal, end, distance).filter((n) => !busy(n));
      if (options.length)
        end = t.goal && options.includes(t.goal) ? t.goal : nearest(options, d);
    }
    t.goal = end;
    if (end !== here) {
      t.waypoint = hops.get(end)!;
      d.transit = key(t.waypoint);
    } else t.moving = false;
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
    [0, dogCount, traits.length].includes(save.dogs.length) &&
    save.dogs.every(
      (d, i) =>
        d?.name === traits[i].name &&
        Number.isFinite(d.x) &&
        Number.isFinite(d.z) &&
        (d.deck === undefined ||
          (Number.isFinite(d.deck) &&
            d.deck >= -1 &&
            d.deck <= 3 &&
            typeof d.anchor === "string" &&
            typeof d.transit === "string")) &&
        [d.fear, d.energy, d.social, d.explore].every(unit) &&
        (d.health === undefined || unit(d.health)) && (d.dead === undefined || typeof d.dead === "boolean") &&
        [d.confidence, d.sociability].every(
          (x) => Number.isFinite(x) && Math.abs(x) <= 0.3,
        ) &&
        [d.evidence?.brave, d.evidence?.company].every(Number.isFinite) &&
        (d.coat === undefined || (d.coat && [d.coat.water,d.coat.snow,d.coat.paws].every(unit) && typeof d.coat.returning==="boolean")) &&
        (d.journal === undefined || validJournal(d.journal)) &&
        (["Call", "Thunder", "Gunfire"] as Sound[]).every(
          (s) => unit(d.sounds?.[s]?.danger) && count(d.sounds[s].count),
        ) &&
        d.places &&
        Object.values(d.places).every(
          (l) =>
            unit(l?.safety) &&
            unit(l.comfort) &&
            unit(l.familiarity) &&
            Number.isFinite(l.lastVisited) &&
            (l.naps === undefined || count(l.naps)) &&
            (l.lastNap === undefined || count(l.lastNap)),
        ) &&
        d.bonds &&
        Object.values(d.bonds).every(
          (b) =>
            unit(b?.affection) &&
            unit(b.trust) &&
            unit(b.familiarity) &&
            (b.nextVisit === undefined || count(b.nextVisit)),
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
