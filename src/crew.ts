import { Conversations, notice, type Chat } from "./conversation.ts";
import { Breaches, sight } from "./breach.ts";
import { headingOf, type Bed } from "./beds.ts";
import { conditionsAt, type Sky } from "./animalWeather.ts";
import { isPlayer, type PlayerId, type Presence } from "./player.ts";
import { distance, flat, key, nearest } from "./dogRoutes.ts";
import { isCat, type Defense, type Pack } from "./dogs.ts";
import { adjust, journal, record, validJournal } from "./experiences.ts";
import type { CabDoors } from "./doors.ts";
import { exposed } from "./exposure.ts";
import { Hold, seizable } from "./holds.ts";
import type { Hunt } from "./hunt.ts";
import { Lockdown } from "./lockdown.ts";
import { nearbySofa } from "./lounge.ts";
import { keepSleeping, restScore } from "./rest.ts";
import { tile, type Position } from "./ship.ts";
import { footing, snowPace, type Deposit } from "./snow.ts";
import { directions } from "./staircase.ts";
import { article, captor, vulnerable, type Struggle } from "./struggle.ts";
import type { Eagle } from "./birds.ts";
import { Snatch } from "./snatch.ts";
import { beside, depart, flightHeight, settleTraveler, travel, type FloorMap } from "./travel.ts";

// Below this someone is in no state to work, and heads for their bunk.
export const hurt = 0.45;
const mended = 0.9;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
// Gardening and repair can join this list along with the jobs that use them.
export const skills = ["gunnery", "animals", "electrical"] as const;
export type Skill = (typeof skills)[number];
export const needs = ["social", "explore", "play", "duty"] as const;
export type Need = (typeof needs)[number];

export const roster = [
  {
    name: "Mara", role: "Gunner", bed: 21, wake: 5,
    confidence: 0.88, curiosity: 0.4, sociability: 0.35, sensitivity: 0.2, activity: 0.6, diligence: 0.85,
    skills: { gunnery: 0.82, animals: 0.25, electrical: 0.3 },
  },
  {
    name: "Theo", role: "Animal keeper", bed: 22, wake: 6,
    confidence: 0.4, curiosity: 0.55, sociability: 0.85, sensitivity: 0.7, activity: 0.45, diligence: 0.5,
    skills: { gunnery: 0.2, animals: 0.86, electrical: 0.15 },
  },
  {
    name: "Imogen", role: "Electrician", bed: 8, wake: 16,
    confidence: 0.6, curiosity: 0.92, sociability: 0.4, sensitivity: 0.45, activity: 0.5, diligence: 0.75,
    skills: { gunnery: 0.42, animals: 0.4, electrical: 0.88 },
  },
  {
    name: "Dez", role: "Deckhand", bed: 0, wake: 8,
    confidence: 0.7, curiosity: 0.7, sociability: 0.9, sensitivity: 0.35, activity: 0.95, diligence: 0.4,
    skills: { gunnery: 0.55, animals: 0.6, electrical: 0.45 },
  },
];
export const traits = ["confidence", "curiosity", "sociability", "sensitivity", "activity", "diligence"] as const;

type Kind =
  | "Lockdown" | "Gun" | "Watch" | "Breaker" | "Play" | "Comfort" | "Tend"
  | "Defend" | "Shelter" | "Sleep" | "Relax" | "Stroll" | "Talk";
// Ship systems offer jobs. The crew decide who does them, and when.
export type Job = {
  id: string;
  kind: Kind;
  label: string;
  at?: Position; // A cell to stand on, or
  near?: Position; // someone to stand beside,
  reach?: number; // following if they move out of reach.
  beside?: boolean; // Keep off the cell itself, even in a fight.
  face?: Position;
  urgency: number;
  seconds: number;
  need?: Need;
  skill?: Skill;
  minSkill?: number;
  suit?: (i: number) => number; // Extra reasons to pick one person over another.
  cue?: string; // What they might say about it, with any tags after a space.
  heedless?: boolean; // Goes regardless of lockdown, and leaves doors open.
  critical?: boolean; // Goes to the best available person, even off shift.
  start?: (i: number) => void;
  work?: (i: number, dt: number) => boolean | void; // True once finished.
  end?: (i: number, done: boolean) => void;
};
type Boarder = Defense["voices"][number];
type Captor = Boarder | Eagle;
type Grip = Pick<Hold<Position & { name: string }>, "victim" | "latched"> & { attacker: Captor } & { meal?: number; loosen: (amount: number, helper: string) => void };
type Bond = { trust: number; affection: number; nextVisit: number };

function create(i: number, p: Position) {
  const r = roster[i];
  return {
    name: r.name,
    x: p.x, z: p.z, deck: p.deck,
    anchor: key(p), transit: "",
    bed: "",
    energy: 0.85, fear: 0,
    health: 1,
    down: 0, // Seconds left out cold.
    social: 0.3 + 0.4 * r.sociability,
    explore: 0.3 + 0.4 * r.curiosity,
    play: 0.3 + 0.5 * r.skills.animals,
    duty: 0.3 + 0.4 * r.diligence,
    skills: { ...r.skills } as Record<Skill, number>,
    bonds: {} as Record<string, Bond>,
    values: {} as Record<string, { reward: number; count: number }>,
    journal: journal(),
    facts: {} as Record<string, number> | undefined, // What they know, and when it happened.
    said: {} as Record<string, number> | undefined, // How much of their history they have brought up.
  };
}
type Member = ReturnType<typeof create>;
function task() {
  return {
    job: undefined as Job | undefined,
    goal: null as Position | null,
    waypoint: null as Position | null,
    moving: false,
    age: 0,
    arrived: 0,
    stuck: 0,
    paused: 0,
    facing: undefined as Position | undefined,
    last: {} as Record<string, number>,
    choices: [] as { label: string; score: number }[],
  };
}
export type Bunk = Bed & { id: string; entry: Position };
// Any bed with a free side is a bunk, including beds added in the editor. Its owner gets in
// from beside it, by the pillow if they can, and where nobody else gets into theirs.
export function bunks(map: FloorMap) {
  const list: Bunk[] = [], used = new Set<Position>();
  for (const deck of [0, 1, 2])
    for (let z = -7; z <= 7; z++)
      for (let x = -4; x <= 4; x++) {
        const heading = headingOf(tile(deck, x, z, map.plan));
        if (!heading) continue;
        const bed = { deck, x, z, heading }, { x: ax, z: az } = directions[heading];
        const entries = [[az, ax], [-az, -ax], [az - ax, ax - az], [-az - ax, -ax - az], [-2 * ax, -2 * az], [ax, az]]
          .map(([dx, dz]) => map.cells.get(key({ x: x + dx, z: z + dz, deck })))
          .filter((p): p is Position => !!p && map.nodes.includes(p) && tile(deck, p.x, p.z, map.plan) !== "landing");
        const entry = entries.find((p) => !used.has(p)) ?? entries[0];
        if (!entry) continue;
        used.add(entry);
        list.push({ id: key(bed), ...bed, entry });
      }
  return list;
}
export function onShift(i: number, hour: number) {
  const { bed, wake } = roster[i];
  return bed < wake ? hour < bed || hour >= wake : hour < bed && hour >= wake;
}

export type Passenger = { readonly id: PlayerId; readonly at: Position; readonly struggle: Struggle };
export type World = {
  // Players aboard the ship. Pass the position they move, not a copy, because
  // someone walking over to them keeps following it.
  players?: readonly Passenger[];
  hour: number;
  jobs: () => Job[];
  defense?: Defense;
  eagles?: readonly Eagle[];
  snow?: Deposit[];
  sky?: Sky;
  gust?: number;
};

export class Crew {
  members: Member[] = [];
  tasks: ReturnType<typeof task>[] = [];
  beds: Bunk[] = [];
  time = 0;
  tick = 0;
  holdFire = false;
  lockdown: Lockdown;
  // Moments worth a word, spoken aloud by voices.ts.
  cue?: (i: number, key: string, tags?: string[]) => void;
  onGreet?: (i: number, player: PlayerId, away: number) => void;
  // Returns how long to stand and talk when the player can hear it.
  onTalk?: (i: number, j: number, chat: Chat) => number;
  readonly breaches = new Breaches(this);
  readonly talks = new Conversations(this);
  // Messages and memories name players by ID. World.describe puts them into words.
  notice?: (message: string, i: number) => void;
  // Whether a player is asleep in this bed, which leaves its owner without one for now.
  occupied?: (bed: Bunk) => boolean;
  bitten?: (i: number) => void;
  private pack: Pack;
  private snow?: Deposit[];
  private boarders = new WeakMap<object, number>();
  private boarderCount = 0;
  private strikes = roster.map(() => 0);
  // Skitters let go of someone for a moment before trying again.
  private spared = new Map<string, number>();
  holds: Hold<Member>[] = [];
  // Those in an eagle's talons, or already carried off.
  snatches: Snatch<Member>[] = [];
  // Animals in trouble are worth helping too.
  hunt?: Hunt;
  // And so are players, when something has them by the face.
  players: readonly Passenger[] = [];
  private get grips(): Grip[] {
    return [...this.holds, ...(this.hunt?.holds ?? []), ...[...this.snatches, ...(this.hunt?.snatches ?? [])].filter((h) => h.latched), ...this.players.flatMap(({ id, at, struggle: s }) => s.attacker ? [{
      attacker: s.attacker as Captor, victim: { x: at.x, z: at.z, deck: at.deck, name: id },
      latched: s.drop === 1, loosen: (_: number, helper: string) => s.pry(helper),
    }] : [])];
  }
  // Someone whose bunk was removed keeps their memories until there is room again.
  private waiting: Member[] = [];

  constructor(pack: Pack) {
    this.pack = pack;
    this.lockdown = new Lockdown(pack.doors);
    this.reset();
  }
  get map() { return this.pack.map; }
  get absent() { return roster.filter((r) => !this.members.some((m) => m.name === r.name)); }

  reset(save?: ReturnType<Crew["save"]>, hour = 14) {
    this.holds.forEach((h) => h.release());
    this.snatches.forEach((h) => h.release());
    this.holds = [];
    this.snatches = [];
    this.spared.clear();
    this.lockdown.reset();
    this.breaches.reset();
    this.talks.reset();
    this.tasks.forEach((_, i) => this.finish(i, false));
    this.time = save?.time ?? 0;
    this.tick = 0;
    this.holdFire = save?.holdFire ?? false;
    this.beds = bunks(this.map);
    this.strikes.fill(0);
    const saved = structuredClone(save?.members ?? []);
    this.members = [];
    this.waiting = [];
    this.tasks = roster.map(task);
    const free = new Set(this.beds.map((b) => b.id));
    // Returning crew keep their own bunks before anyone picks a new one.
    for (const m of saved) {
      if (!free.delete(m.bed)) m.bed = "";
      // Crew saved before injuries existed are in good shape.
      m.health ??= 1;
      m.down ??= 0;
    }
    roster.forEach((r, i) => {
      const old = saved.find((m) => m.name === r.name);
      const m = old ?? create(i, { x: 0, z: 0, deck: 0 });
      if (!m.bed) {
        const taken = this.beds.filter((b) => !free.has(b.id));
        const choice = this.beds
          .filter((b) => free.has(b.id))
          // Outgoing people bunk near others. Private people leave a gap.
          .map((b) => ({ b, score: (1 - 2 * r.sociability) *
            Math.min(6, ...taken.map((t) => distance(t, b))) }))
          .sort((a, b) => b.score - a.score)[0]?.b;
        if (!choice) {
          if (old) this.waiting.push(old);
          return;
        }
        m.bed = choice.id;
        free.delete(choice.id);
      }
      // Members stay in roster order, so index them by who actually has a bunk.
      const n = this.members.push(m) - 1;
      const bed = this.bed(n)!;
      if (old && this.map.nodes.length) this.tasks[n].waypoint = settleTraveler(this.map, m, nearest(this.map.nodes, m));
      else {
        Object.assign(m, bed.entry, { anchor: key(bed.entry), transit: "" });
        // On a fresh journey the off-duty shift is already asleep.
        if (!onShift(i, hour)) {
          m.energy = 0.6;
          const t = this.tasks[n];
          t.job = this.sleepJob(n, true);
          t.goal = bed.entry;
          t.arrived = 0.25;
        }
      }
    });
  }
  save() {
    return structuredClone({
      time: this.time, holdFire: this.holdFire,
      members: [...this.members, ...this.waiting],
    });
  }
  profile(i: number) { return roster.find((r) => r.name === this.members[i].name)!; }
  bed(i: number) { return this.beds.find((b) => b.id === this.members[i].bed); }
  bond(m: Member, name: string) {
    return (m.bonds[name] ??= { trust: 0.5, affection: 0.5, nextVisit: 0 });
  }
  asleep(i: number) {
    const t = this.tasks[i];
    return t.job?.kind === "Sleep" && t.arrived > 0;
  }
  snatched(i: number) { return this.snatches.find((h) => h.victim === this.members[i]); }
  held(i: number) { return this.holds.find((h) => h.victim === this.members[i]) ?? this.snatched(i); }
  // Incapable of doing anything until someone helps or they come round.
  helpless(i: number) { return !!this.held(i) || this.members[i].down > 0; }
  // Boarders go for whoever is on their feet and not already in another's grip.
  get prey(): Position[] {
    return this.members.filter((m, i) => !this.helpless(i) &&
      // Nobody gets caught halfway up a flight of stairs.
      (this.tasks[i].waypoint?.deck ?? m.deck) === m.deck &&
      !(this.spared.get(m.name)! > this.time));
  }
  height(i: number) { return flightHeight(this.map, this.members[i], this.tasks[i].waypoint); }
  sound(kind: string, intensity: number) {
    if (kind !== "Thunder") return;
    this.members.forEach((m, i) => {
      const p = this.profile(i);
      m.fear = clamp(m.fear + 0.35 * clamp(intensity) * p.sensitivity * (1.2 - 0.5 * p.confidence));
    });
  }
  // Rested, calm people on their own shift feel the pull of sleep least.
  private rest(i: number, hour: number) {
    const m = this.members[i], off = !onShift(roster.indexOf(this.profile(i)), hour);
    return { off, needs: {
      energy: m.energy, sleepPressure: off ? 1 : 0,
      drainPerSecond: 0.0035 * (1.3 - 0.5 * this.profile(i).activity),
    } };
  }
  private sleepJob(i: number, off: boolean): Job {
    const bed = this.bed(i)!, { health } = this.members[i];
    return {
      id: "bed:" + bed.id, kind: "Sleep", label: health < 0.8 ? "Recovering in their bunk" : off ? "Sleeping in their bunk" : "Napping in their bunk",
      at: bed.entry, face: bed, urgency: 0, seconds: Infinity,
    };
  }
  experience(i: number, other: string, kind: string, quality: number, faith = 0.7 * quality) {
    const m = this.members[i], b = this.bond(m, other);
    const { affection, trust } = b;
    b.affection = adjust(affection, quality);
    b.trust = adjust(trust, faith);
    record(m.journal, {
      time: this.time, actor: m.name, kind, other, at: m.anchor,
      changes: { affection: [affection, b.affection], trust: [trust, b.trust] },
    });
  }
  // Practice has the most to teach a beginner and tops out above innate talent.
  practice(i: number, skill: Skill, amount: number) {
    const m = this.members[i];
    const ceiling = Math.min(1, this.profile(i).skills[skill] + 0.3);
    m.skills[skill] = Math.max(m.skills[skill], adjust(m.skills[skill], amount, 0, ceiling));
  }

  private finish(i: number, done: boolean) {
    const t = this.tasks[i], m = this.members[i], job = t.job;
    if (!job) return;
    t.job = undefined;
    t.goal = null;
    if (t.arrived > 0) {
      job.end?.(i, done);
      if (!["Sleep", "Shelter", "Defend", "Lockdown"].includes(job.kind)) {
        // Judge the activity by how it ended, as the pets do.
        const v = (m.values[job.kind] ??= { reward: 0.5, count: 0 });
        v.reward += 0.2 * ((done ? clamp(0.75 - m.fear) : 0.4) - v.reward);
        v.count++;
      }
      if (done) {
        if (job.need) m[job.need] *= 0.3;
        if (job.skill) this.practice(i, job.skill, 0.012);
        if (!["Sleep", "Stroll", "Relax", "Watch", "Talk"].includes(job.kind))
          record(m.journal, { time: this.time, actor: m.name, kind: job.kind, other: job.label, at: m.anchor, changes: {} });
      }
    }
    t.last[job.id] = this.time;
    t.last[job.kind] = this.time;
    t.arrived = t.age = t.stuck = 0;
  }
  private begin(i: number, job: Job) {
    if (this.tasks[i].job?.id === job.id) {
      // A quiet watch turns into a gun action without leaving the station.
      this.tasks[i].job = job;
      return;
    }
    this.finish(i, false);
    this.tasks[i].job = job;
    if (job.critical) this.remark(i, job);
  }
  private remark(i: number, job: Job) {
    if (!job.cue) return;
    const [key, ...tags] = job.cue.split(" ");
    this.cue?.(i, key, tags);
  }

  private discomfort(p: Position, w: World) {
    const weather = conditionsAt(p, w.snow, w.sky).reduce((sum, c) => sum + 0.5 * c.intensity, 0);
    const wind = exposed(p) ? 0.9 * clamp(((w.gust ?? 0) - 45) / 55) : 0;
    return weather + wind + (exposed(p) ? 0.05 : 0);
  }
  private score(i: number, job: Job, seconds: number, at: Position, w: World) {
    const m = this.members[i], p = this.profile(i), t = this.tasks[i];
    const skill = job.skill ? m.skills[job.skill] : 0.5;
    const lately = (id: string, amount: number, over: number) =>
      id in t.last ? amount * Math.exp(-(this.time - t.last[id]) / over) : 0;
    return job.urgency +
      (job.need ? 0.9 * m[job.need] : 0) +
      (job.suit?.(i) ?? 0) +
      0.8 * (skill - 0.5) +
      0.5 * ((m.values[job.kind]?.reward ?? 0.5) - 0.5) -
      0.02 * seconds -
      0.8 * (1 - m.health) -
      (job.critical ? 0.4 - 0.4 * p.diligence : 1) * this.discomfort(at, w) -
      (exposed(at) ? 0.6 * m.fear : 0) -
      (job.critical ? 0 : lately(job.id, 0.35, 90) + lately(job.kind, 0.3, 30));
  }
  private place(i: number, job: Job, hops: Map<Position, Position>) {
    const from = this.map.cells.get(this.members[i].anchor)!;
    if (job.at) return hops.has(job.at) && this.lockdown.permits(from, job.at, job.kind) && snowPace(footing(this.snow, job.at)) ? job.at : undefined;
    const target = job.near!;
    const end = nearest(this.map.nodes, target);
    if (!hops.has(end) || end.deck !== target.deck || !(job.heedless || this.lockdown.permits(from, end, job.kind))) return;
    // An intruder is met head on. Everyone else gets some room.
    if (job.kind === "Defend" && !job.beside) return end;
    const options = beside(this.map, hops, target, end, distance)
      .filter((n) => !this.tasks.some((o, j) => j !== i && o.goal === n));
    const { goal } = this.tasks[i];
    return goal && options.includes(goal) ? goal
      : options.length ? nearest(options, this.members[i]) : undefined;
  }

  private leisure(i: number, w: World) {
    const m = this.members[i], p = this.profile(i), jobs: Job[] = [];
    const busy = (id: string) => this.tasks.some((t, j) => j !== i && t.job?.id === id);
    for (const spot of this.map.spots) {
      if (busy("stroll:" + key(spot))) continue;
      jobs.push({
        id: "stroll:" + key(spot), kind: "Stroll", label: exposed(spot) ? "Taking in the view" : "Wandering the ship",
        cue: exposed(spot) ? "view" : undefined,
        at: spot, urgency: 0.18 + 0.2 * p.curiosity, need: "explore", seconds: 5,
      });
    }
    for (const node of this.map.nodes) {
      const seat = nearbySofa(node, this.map.plan);
      if (!seat || busy("sofa:" + key(node)) ||
        w.players?.some(({ at }) => at.deck === node.deck && flat(at, node) < 0.7)) continue;
      jobs.push({
        id: "sofa:" + key(node), kind: "Relax", label: "Relaxing on a sofa", cue: "relax",
        at: node, face: { x: node.x, z: node.z * 2 - seat.z, deck: node.deck },
        urgency: 0.4 + 0.5 * (1 - m.energy) - 0.2 * p.activity, seconds: 14,
      });
    }
    this.members.forEach((other, j) => {
      const o = this.tasks[j];
      if (j === i || this.asleep(j) || this.helpless(j) || o.job?.critical || o.job?.kind === "Sleep" || o.job?.kind === "Talk" ||
        o.paused > this.time || !Number.isInteger(other.deck) || o.waypoint?.deck !== undefined && o.waypoint.deck !== other.deck ||
        this.bond(m, other.name).nextVisit > this.time) return;
      jobs.push({
        id: "talk:" + other.name, kind: "Talk", label: "Talking with " + other.name,
        near: other, reach: 1.7, face: other,
        urgency: 0.1 + 0.25 * p.sociability + 0.5 * (this.bond(m, other.name).affection - 0.5) +
          (other.health < 0.75 && m.facts?.["hurt:" + other.name] ? 0.4 : 0),
        need: "social", seconds: 5,
        start: () => { if (this.tasks[j].job?.critical || this.asleep(j) || this.helpless(j)) return; 
          const chat = this.talks.plan(i, j), seconds = this.onTalk?.(i, j, chat) ?? 5, { job } = this.tasks[i];
          if (job?.kind === "Talk") job.seconds = seconds;
          this.chats[i] = chat;
          this.tasks[j].paused = this.time + seconds;
          this.tasks[j].facing = m;
        },
        end: (_, done) => {
          const chat = this.chats[i];
          this.chats[i] = undefined;
          if (!done || this.members[j] !== other) return;
          chat?.learn();
          this.converse(i, j);
        },
      });
    });
    for (const { id, at } of w.players ?? []) {
      if (at.deck !== m.deck || distance(m, at) >= 7 || this.bond(m, id).nextVisit > this.time) continue;
      jobs.push({
        id: "talk:" + id, kind: "Talk", label: "Talking with " + id,
        near: at, reach: 1.7, face: at,
        urgency: 0.1 + 0.3 * p.sociability + 0.5 * (this.bond(m, id).affection - 0.5),
        need: "social", seconds: 4,
        start: () => this.greet(i, id),
      });
    }
    return jobs;
  }
  private chats: (Chat | undefined)[] = [];
  // Learn of a death, by seeing it or being told. Those who cared take it hard.
  mourn(i: number, name: string) {
    const m = this.members[i], love = m.bonds[name]?.affection ?? 0.4;
    m.fear = Math.min(1, m.fear + 0.4 * love);
    if (love > 0.5) this.experience(i, name, "Lost", 0);
  }
  private greet(i: number, player: PlayerId) {
    const b = this.bond(this.members[i], player);
    this.onGreet?.(i, player, b.nextVisit ? this.time - (b.nextVisit - 75) : 0);
    if (b.nextVisit <= this.time) this.experience(i, player, "Talked", 0.06);
    b.nextVisit = this.time + 75;
  }
  private converse(i: number, j: number) {
    const a = this.members[i], b = this.members[j];
    for (const [k, o] of [[i, b], [j, a]] as const) {
      const p = this.profile(k), kin = 1 - Math.abs(p.sociability - this.profile(k === i ? j : i).sociability);
      this.experience(k, o.name, "Talked", 0.04 + 0.08 * kin);
      this.members[k].social *= 0.4;
      this.members[k].fear *= 0.6;
      this.bond(this.members[k], o.name).nextVisit = this.time + 60;
    }
    // Shop talk passes a little know-how to whoever has more to learn.
    const topic = [...skills].sort((s, t) => Math.abs(b.skills[t] - a.skills[t]) - Math.abs(b.skills[s] - a.skills[s]))[0];
    this.practice(a.skills[topic] < b.skills[topic] ? i : j, topic, 0.01);
  }

  // Stop whatever they were doing. They are going nowhere.
  private pin(i: number) {
    this.finish(i, false);
    Object.assign(this.tasks[i], { goal: null, moving: false, paused: 0 });
    this.members[i].fear = Math.max(this.members[i].fear, 0.8);
  }
  // Eagles that have hold of someone try to carry them off.
  private raid(dt: number, eagles: readonly Eagle[]) {
    for (const e of eagles) {
      if (!e.clutching || e.catch!.kind !== "person" || this.snatches.some((h) => h.attacker === e && h.phase !== "gone")) continue;
      const i = this.members.findIndex((m) => m === e.catch!.victim), m = this.members[i];
      if (!m || !this.prey.includes(m)) { e.letGo(); continue; }
      this.pin(i);
      this.snatches.push(new Snatch(e, m, (0.15 + 0.5 * this.profile(i).confidence) * (0.5 + 0.5 * m.energy) * m.health));
      this.notice?.("An eagle has " + m.name + "!", i);
      // Imogen's other line is about the ceiling.
      this.cue?.(i, m.name === "Imogen" ? "seized" : "pounced");
    }
    this.snatches = this.snatches.filter((h) => {
      const m = h.victim, i = this.members.indexOf(m), t = this.tasks[i], turn = h.step(dt);
      if (!turn) return true;
      if (turn === "taken") {
        // They are missed for a while, then turn up in their own bunk.
        const { entry } = this.bed(i)!;
        Object.assign(m, { x: entry.x, z: entry.z, deck: entry.deck, anchor: key(entry), transit: "" });
        t.waypoint = null;
        this.notice?.("An eagle carried " + m.name + " off!", i);
        record(m.journal, { time: this.time, actor: m.name, kind: "Carried off", other: "Carried off by an eagle", at: m.anchor, changes: {} });
        return true;
      }
      if (turn === "home") {
        t.job = this.sleepJob(i, true);
        t.goal = this.bed(i)!.entry;
        t.arrived = 0.25;
        t.age = t.stuck = 0;
        this.notice?.(m.name + " is back in their bunk", i);
        return false;
      }
      this.spared.set(m.name, this.time + 5);
      if (turn === "fell") {
        m.health = Math.max(0.1, m.health - 0.2);
        this.knockOut(i, "eagle");
      } else this.escape(i, "eagle", h.helper);
      return false;
    });
  }
  // Let boarders seize people, then play out each struggle.
  private freed: [number, string, string[]][] = [];
  private grapple(dt: number, w: World) {
    const voices = w.defense?.voices ?? [];
    this.raid(dt, w.eagles ?? []);
    for (const a of voices) {
      if (!a.prey || !a.attacking) continue;
      const i = this.members.findIndex((m) => m === a.prey);
      const m = this.members[i];
      if (!m || !this.prey.includes(m) || !seizable(a, m, this.pack.doors)) continue;
      this.pin(i);
      this.holds.push(new Hold(a, m));
      this.notice?.("A " + (a.skitter ? "skitter" : "zombie") + " has " + m.name + "!", i);
      this.cue?.(i, a.skitter ? "pounced" : "seized");
    }
    for (const { victim } of w.defense?.blows ?? []) {
      const i = this.members.findIndex((m) => m === victim), m = this.members[i];
      if (!m || this.helpless(i)) continue;
      m.health = Math.max(0, m.health - 0.12);
      m.fear = Math.max(m.fear, 0.7);
      this.bitten?.(i);
      if (m.health) continue;
      this.finish(i, false);
      this.knockOut(i, "zombie");
    }
    this.holds = this.holds.filter((h) => {
      const m = h.victim, a = h.attacker, i = this.members.indexOf(m), p = this.profile(i);
      const alive = voices.includes(a) && !a.delay;
      if (alive) {
        const effort = (0.05 + 0.06 * p.confidence) * (0.5 + 0.5 * m.energy) * (a.skitter ? m.facts?.tip ? 1.25 : 1 : 1.6);
        if (h.step(dt, effort)) {
          m.health = Math.max(0, m.health - (a.skitter ? 0.065 : 0.045));
          this.bitten?.(i);
          if (a.skitter) this.cue?.(i, "bitten");
          w.defense!.gnaw(a);
        }
        if (h.grip > 0 && m.health > 0) return true;
      }
      h.release();
      this.spared.set(m.name, this.time + 5);
      const kind = a.skitter ? "skitter" : "zombie";
      if (!m.health) {
        this.knockOut(i, kind);
        return false;
      }
      this.escape(i, kind, h.helper);
      return false;
    });
    // Speak once the grip is really gone.
    for (const c of this.freed.splice(0)) this.cue?.(...c);
  }
  private escape(i: number, kind: string, helper?: string) {
    const m = this.members[i];
    const k = this.members.findIndex((o) => o.name === helper);
    if (helper) {
      this.experience(i, helper, "Rescued by", 0.25);
      if (k >= 0) this.experience(k, m.name, "Rescued", 0.12);
    } else record(m.journal, { time: this.time, actor: m.name, kind: "Escaped", other: "Escaped " + article(kind), at: m.anchor, changes: {} });
    this.notice?.(helper ? helper + " got the " + kind + " off " + m.name : m.name + " is free of the " + kind, i);
    const facts = (m.facts ??= {});
    if (helper) facts["saved:" + m.name + ":" + helper] = this.time;
    // Getting loose teaches the knack of it.
    if (kind === "skitter") facts.tip ??= this.time;
    const saves = m.journal.counts[m.name + " / Rescued by / " + helper] ?? 0;
    this.freed.push([i, isPlayer(helper) ? "freedByYou" : helper ? "freedBy:" + helper : "escaped", saves > 2 ? ["again"] : []]);
  }
  private knockOut(i: number, kind: string) {
    const m = this.members[i];
    m.down = 14;
    this.notice?.(m.name + " is down!", i);
    record(m.journal, { time: this.time, actor: m.name, kind: "Knocked out", other: "By " + article(kind), at: m.anchor, changes: {} });
  }
  // Players something has hold of, or had until just now.
  private caught = new Map<PlayerId, { struggle: Struggle; grabber: string; hero: string }>();
  // Someone has just hauled an attacker off a player.
  private thank() {
    for (const { id, struggle } of this.players)
      if (struggle.active && !this.caught.has(id)) this.caught.set(id, { struggle, grabber: "", hero: "" });
    for (const [id, c] of this.caught) {
      const { struggle: s } = c;
      if (s.active) {
        c.hero = s.helper ?? "";
        c.grabber = captor(s.attacker!);
        continue;
      }
      this.caught.delete(id);
      // They were too late.
      if (!c.hero || s.lost) continue;
      const i = this.members.findIndex((m) => m.name === c.hero);
      if (i < 0 && !isPlayer(c.hero)) continue;
      if (i >= 0) this.experience(i, id, "Rescued", 0.12);
      this.notice?.(c.hero + " got the " + c.grabber + " off " + id, i);
      if (i >= 0) this.cue?.(i, "savedYou");
    }
  }
  // Other players this one is close enough to pull something off.
  aidable(helper: Presence) {
    return this.players.filter(({ id, at, struggle: s }) => id !== helper.name && s.active && s.drop === 1 && !s.recoil &&
      helper.deck === at.deck && flat(helper, at) < 1.7 && !this.pack.doors.blocksSkitter(helper, at, 0.15, at.deck));
  }
  aid(helper: Presence, id: PlayerId) {
    this.aidable(helper).find((p) => p.id === id)?.struggle.pry(helper.name, 1);
  }
  // A player pulls at whatever is holding someone nearby.
  canRescue(player: Position, i: number) {
    const h = this.held(i), m = this.members[i];
    return !!h?.latched && player.deck === m.deck && flat(player, m) < 1.7 &&
      !this.pack.doors.blocksSkitter(player, m, 0.15, m.deck);
  }
  rescue(player: Presence, i: number) {
    if (this.canRescue(player, i)) this.held(i)!.loosen(0.2, player.name);
  }
  // Animal people will face a great deal for an animal, and anyone will for the driver.
  private mettle(i: number, friend: string) {
    return isPlayer(friend) ? 0.2 : this.members.some((m) => m.name === friend) ? 0 : 0.35 * this.members[i].skills.animals;
  }
  // How much further they would go for someone they trust, or less for someone they do not.
  private faith(i: number, name: string) {
    return this.members.some((m) => m.name === name) ? (this.members[i].bonds[name]?.trust ?? 0.5) - 0.5 : 0;
  }
  // Love against good sense. Above zero they stop counting what it costs everyone else.
  heedless(i: number, victim: { name: string; health?: number }) {
    const m = this.members[i], p = this.profile(i);
    const person = isPlayer(victim.name) || this.members.some((o) => o.name === victim.name);
    const pull = 0.5 * (m.bonds[victim.name]?.affection ?? 0.5) + (person ? 0.25 : 0.6 * m.skills.animals ** 2) +
      0.1 * (1 - (victim.health ?? 1));
    const restraint = 0.32 + 0.35 * p.diligence + 0.2 * m.fear + 0.3 * (1 - m.health) +
      0.015 * Math.min(6, this.lockdown.raiders.length);
    return pull - restraint;
  }
  // Someone they love is caught on the wrong side of a locked door, in plain view.
  private rush(orders: Map<number, Job>, routes: Map<Position, Position>[], w: World) {
    if (!this.lockdown.closed) return;
    for (const { attacker, victim, meal } of this.grips) {
      if (meal || !this.lockdown.outside(nearest(this.map.nodes, victim))) continue;
      let best = -1, high = 0;
      this.members.forEach((m, i) => {
        if (this.helpless(i) || this.asleep(i) || m.health < hurt || orders.get(i)?.heedless || victim.name === m.name ||
          m.deck !== victim.deck || flat(m, victim) > sight) return;
        // Once running, second thoughts come too late.
        const will = this.heedless(i, victim) + (this.tasks[i].job?.heedless ? 0.2 : 0);
        if (will > high && this.place(i, { ...this.fight(i, attacker, w), heedless: true }, routes[i])) { best = i; high = will; }
      });
      if (best < 0) continue;
      const job = this.fight(best, attacker, w);
      orders.set(best, { ...job, heedless: true, label: "Running out to save " + victim.name });
    }
  }
  private burst(i: number, door: CabDoors["leaves"][number], w: World) {
    const { near } = this.tasks[i].job!, m = this.members[i];
    const victim = this.grips.find(({ victim: v }) => near && v.deck === near.deck && flat(v, near) < 0.6)?.victim.name;
    // Too late to matter, so no need to throw caution away.
    if (!victim) return this.lockdown.admit(door);
    if (!this.lockdown.breach(door) || !this.breaches.begin(m.name, victim, door, w.defense?.voices ?? [])) return;
    this.breaches.note(i, victim, door);
    this.notice?.(m.name + " left the " + door.name + " door open to save " + victim + "!", i);
    const [k] = this.members.map((_, k) => k)
      .filter((k) => k !== i && this.members[k].deck === door.deck && flat(this.members[k], door) < sight && !this.asleep(k) && !this.helpless(k))
      .sort((a, b) => flat(this.members[a], door) - flat(this.members[b], door));
    if (k !== undefined) this.cue?.(k, "breach");
  }
  species(name: string) {
    const k = this.pack.dogs.findIndex((d) => d.name === name);
    return k < 0 ? "hen" : isCat(k) ? "cat" : "dog";
  }
  private fight(i: number, enemy: Captor, w: World): Job {
    const m = this.members[i], hold = this.grips.find((h) => h.attacker === enemy), eagle = "letGo" in enemy;
    if (!this.boarders.has(enemy)) this.boarders.set(enemy, this.boarderCount++);
    const target = (hold?.victim ?? enemy) as Position, reach = hold ? 1.5 : 1.05;
    return {
      id: "boarder:" + this.boarders.get(enemy), kind: "Defend", critical: true,
      cue: !hold ? "fight" : isPlayer(hold.victim.name) ? "rescue:You" : this.members.includes(hold.victim as Member) ? "rescue:" + hold.victim.name : "petGrabbed:" + this.species(hold.victim.name),
      label: hold ? "Pulling " + article(captor(enemy)) + " off " + hold.victim.name : "Fighting off a boarder",
      near: { x: target.x, z: target.z, deck: target.deck }, reach: hold ? reach : 0.95, face: target, beside: !!hold,
      urgency: hold ? 2.6 : 3, seconds: Infinity,
      work: () => {
        if (this.time - this.strikes[i] < 1.2 || flat(m, target) > reach || (hold && !hold.latched) ||
          this.pack.doors.blocksSkitter(m, target, 0.14, m.deck)) return;
        this.strikes[i] = this.time;
        // Small animals have seconds to live, so go for the grip rather than the fight.
        const pet = hold && !isPlayer(hold.victim.name) && !this.members.includes(hold.victim as Member);
        hold?.loosen(pet || eagle ? 0.3 : 0.06, m.name);
        if (eagle) return;
        w.defense!.bite(enemy, "CREW", m);
        return enemy.delay > 0;
      },
    };
  }

  // Meet a boarder or get clear of it, weighing nerve against the odds.
  private threat(i: number, hops: Map<Position, Position>, w: World): Job | undefined {
    const m = this.members[i], t = this.tasks[i], p = this.profile(i);
    const live = w.defense?.voices.filter((a) => a.aboard && !a.delay && !a.climbing) ?? [];
    if (this.helpless(i)) return;
    const defending = t.job?.kind === "Defend" || t.job?.kind === "Shelter";
    const local = live.filter((a) => a.deck === m.deck && flat(a, m) < (defending ? 6.5 : 5));
    if (!local.length) return;
    const { grips } = this;
    const enemy = local.filter((a) => vulnerable(a) || grips.some((h) => h.attacker === a))
      // Help a friend before picking a new fight.
      .sort((a, b) => flat(a, m) - flat(b, m) - 6 * (Number(a.grabbed) - Number(b.grabbed))).find((a) => hops.has(nearest(this.map.nodes, a)));
    // Seeing a friend in trouble brings out courage. An injury saps it.
    const friend = grips.find((h) => h.attacker === enemy)?.victim.name;
    const nerve = p.confidence + 0.15 * p.diligence - 0.4 * m.fear - 0.5 * (1 - m.health) +
      (friend ? 0.15 + 0.4 * (m.bonds[friend]?.affection ?? 0.5) + this.mettle(i, friend) + 0.4 * this.faith(i, friend) : 0);
    const caution = 0.45 + 0.4 * p.sensitivity + 0.12 * (local.length - 1);
    if (enemy && m.health >= hurt && nerve > caution) return this.fight(i, enemy, w);
    m.fear = Math.max(m.fear, 0.3 + 0.4 * p.sensitivity);
    const clearance = (n: Position) => Math.min(...live.map((a) => distance(n, a)));
    const old = t.job?.kind === "Shelter" ? t.job.at! : undefined;
    if (old && hops.has(old) && clearance(old) > 5) return t.job;
    let at = this.map.cells.get(m.anchor)!, best = -Infinity;
    for (const n of hops.keys()) {
      const score = Math.min(9, clearance(n)) - 0.35 * distance(m, n);
      // Never run past the intruder to reach a safer room.
      const first = hops.get(n)!;
      if (score > best && clearance(first) >= Math.min(1.2, clearance(at))) { best = score; at = n; }
    }
    return { id: "shelter", kind: "Shelter", critical: true, cue: "flee", label: "Getting clear of a boarder", at, urgency: 3, seconds: Infinity };
  }

  // Offer each urgent job once, to the person who would do it best.
  private assign(jobs: Job[], routes: Map<Position, Position>[], seconds: Map<Position, number>[], w: World) {
    const orders = new Map<number, Job>();
    this.members.forEach((_, i) => {
      const job = this.threat(i, routes[i], w);
      if (!job) return;
      // Itching to help, but not past a locked door. Leaves them free for other work.
      if (job.near && !this.lockdown.permits(this.map.cells.get(this.members[i].anchor)!, nearest(this.map.nodes, job.near), job.kind))
        this.remark(i, job);
      else orders.set(i, job);
    });
    this.rush(orders, routes, w);
    // Nobody stays out on the catwalks with a skitter this close.
    const { lockdown } = this;
    const inside = (i: number): Job | undefined => {
      const from = this.map.cells.get(this.members[i].anchor)!;
      if (!lockdown.alarm || orders.has(i) || this.helpless(i) || !lockdown.outside(from)) return;
      const at = [...seconds[i]].filter(([n]) => Number.isInteger(n.deck) && !lockdown.outside(n)).sort((a, b) => a[1] - b[1])[0]?.[0];
      return at && { id: "inside", kind: "Shelter", critical: true, label: "Getting inside", at, urgency: 3, seconds: Infinity };
    };
    if (lockdown.danger) this.members.forEach((_, i) => {
      const job = inside(i);
      if (job) orders.set(i, job);
    });
    // Call for help beyond the people who can see it happening.
    for (const { attacker, victim } of this.grips) {
      let best = -1, high = 0.9;
      this.members.forEach((m, i) => {
        if (orders.has(i) || this.helpless(i) || m.health < hurt || m.fear > 0.8) return;
        const job = this.fight(i, attacker, w), at = this.place(i, job, routes[i]);
        if (!at) return;
        const score = this.score(i, job, seconds[i].get(at) ?? 99, at, w) + 0.5 * this.profile(i).confidence + this.faith(i, victim.name);
        if (score > high) { best = i; high = score; }
      });
      if (best >= 0) orders.set(best, this.fight(best, attacker, w));
    }
    for (const job of jobs.filter((j) => j.critical).sort((a, b) => b.urgency - a.urgency)) {
      const holder = this.tasks.findIndex((t) => t.job?.id === job.id);
      let best = -1, high = 0;
      this.members.forEach((m, i) => {
        if (orders.has(i) || this.helpless(i) || m.health < hurt || m.fear > 0.8 || m.energy < 0.06 ||
          (job.skill && m.skills[job.skill] < (job.minSkill ?? 0))) return;
        const at = this.place(i, job, routes[i]);
        if (!at) return;
        const { off } = this.rest(i, w.hour);
        const t = this.tasks[i];
        const score = this.score(i, job, seconds[i].get(at) ?? 99, at, w) + (i === holder ? 0.6 : 0)
          - (t.job?.critical && t.job.id !== job.id ? 0.5 : 0);
        // It takes a real emergency to get someone out of their bunk.
        const threshold = this.asleep(i) ? 2.05 : off ? 1.6 : 0.9;
        if (score > threshold && score > high) { best = i; high = score; }
      });
      if (best >= 0) orders.set(best, job);
    }
    this.members.forEach((_, i) => {
      const job = inside(i);
      if (job) orders.set(i, job);
    });
    return orders;
  }

  step(dt: number, w: World) {
    this.time += dt;
    this.tick += dt;
    this.players = w.players ?? [];
    this.thank();
    this.grapple(dt, w);
    this.lockdown.step(dt, this.map, w.defense?.voices ?? [], this.members.filter((_, i) => !this.helpless(i) && !this.asleep(i)));
    const sample = this.tick >= 0.25 - 1e-8;
    if (sample) {
      this.tick -= 0.25;
      this.sample(w);
      this.breaches.step(w.defense?.voices ?? [], this.grips);
    }
    this.members.forEach((m, i) => {
      const t = this.tasks[i];
      if (this.helpless(i)) {
        t.moving = false;
        // Come round slowly, then limp to a bunk.
        if (m.down && !(m.down = Math.max(0, m.down - dt))) {
          m.health = Math.max(m.health, 0.12);
          this.cue?.(i, "wake");
        }
        return;
      }
      t.age += dt;
      if (this.asleep(i)) t.moving = false;
      if (t.paused > this.time && !t.waypoint && !t.job?.critical) {
        t.moving = false;
        return;
      }
      const at = this.map.cells.get(m.anchor)!;
      if (!t.waypoint && t.goal && t.goal !== at) {
        const next = this.map.routes(at, false, undefined, true).get(t.goal);
        if (next) depart(m, t, next);
        else t.moving = false;
      }
      if (t.waypoint) {
        const p = this.profile(i);
        const door = this.map.edges.get(at)!.find((e) => e.to === t.waypoint)?.door;
        if (door) t.job?.heedless ? this.burst(i, door, w) : this.lockdown.admit(door);
        const speed = (1.45 + 0.55 * p.activity) * (t.job?.critical ? 1.7 : 1) * (m.energy < 0.15 ? 0.7 : 1) * (0.45 + 0.55 * m.health);
        if (travel(this.map, this.pack.doors, m, t, speed, dt, w.snow)) t.stuck = 0;
        // Turn back from a drift or a door held shut, then pick something else.
        else if (t.waypoint && (t.stuck += dt) > 2.5) {
          t.stuck = 0;
          if (t.waypoint !== at) depart(m, t, at);
          if (t.job) {
            this.finish(i, false);
            t.goal = null;
          }
        }
        return;
      }
      t.moving = false;
      const job = t.job;
      if (!job || t.goal !== at) return;
      if (!t.arrived) {
        job.start?.(i);
        if (!job.critical) this.remark(i, job);
      }
      // Injuries slow down ordinary work, but not a nap.
      t.arrived += dt * (job.kind === "Sleep" ? 1 : 0.5 + 0.5 * m.health);
      if (job.work?.(i, dt) || t.arrived >= job.seconds) this.finish(i, true);
    });
    // Nobody notices someone who is not aboard.
    this.pack.people = this.snatches.length ? this.members.filter((_, i) => this.snatched(i)?.phase !== "gone") : this.members;
  }

  private sample(w: World) {
    this.snow = w.snow;
    notice(this);
    const jobs = w.jobs();
    const seconds = this.members.map(() => new Map<Position, number>());
    const routes = this.members.map((m, i) =>
      this.map.routes(this.map.cells.get(m.anchor)!, false, { speed: 1.45 + 0.55 * this.profile(i).activity, seconds: seconds[i] }, true));
    this.members.forEach((m, i) => {
      const p = this.profile(i), t = this.tasks[i], asleep = this.asleep(i);
      const { needs } = this.rest(i, w.hour);
      m.energy = clamp(m.energy + 0.25 * (asleep ? 0.012 : t.job?.kind === "Relax" && t.arrived ? 0.001
        : -needs.drainPerSecond * (t.job?.critical ? 1.6 : 1)));
      if (!this.helpless(i)) m.health = clamp(m.health + 0.25 * (asleep ? 0.009 : 0.0008));
      m.fear = Math.max(0, m.fear - 0.25 * 0.04 * (1 + p.confidence));
      if (asleep) return;
      m.social = clamp(m.social + 0.25 * 0.012 * p.sociability);
      m.explore = clamp(m.explore + 0.25 * 0.012 * p.curiosity);
      m.play = clamp(m.play + 0.25 * 0.014 * (0.25 + m.skills.animals));
      m.duty = clamp(m.duty + 0.25 * 0.012 * p.diligence);
    });
    const orders = this.assign(jobs, routes, seconds, w);
    this.members.forEach((m, i) => {
      const t = this.tasks[i];
      if (this.helpless(i)) return;
      const { off, needs } = this.rest(i, w.hour);
      const order = orders.get(i);
      if (order) {
        if (this.asleep(i)) {
          this.begin(i, order);
          this.cue?.(i, "roused");
        } else this.begin(i, order);
      }
      else if (t.job) {
        // Refresh offers from ship systems. One that has gone away is over.
        const own = ["Sleep", "Relax", "Stroll", "Talk"].includes(t.job.kind);
        const fresh = own ? t.job : jobs.find((j) => j.id === t.job!.id);
        const lost = !fresh || (fresh.critical && !own) || t.job.kind === "Shelter" || t.job.kind === "Defend";
        if (lost) this.finish(i, true);
        else {
          t.job = fresh;
          if (t.job.kind === "Sleep") {
            if (!t.arrived && this.occupied?.(this.bed(i)!)) this.finish(i, false);
            else if (t.arrived && m.health >= mended && !keepSleeping(needs, t.arrived, 6, 0.9)) this.finish(i, true);
          } else if (m.health < hurt && !["Relax", "Talk"].includes(t.job.kind)) this.finish(i, false);
          else if (t.age > 45 && !t.arrived) this.finish(i, false);
        }
      }
      if (!t.job && t.paused <= this.time) this.choose(i, jobs, routes[i], seconds[i], w, off);
      const job = t.job;
      if (!job) return;
      if (t.arrived && job.near && (job.near.deck !== m.deck || flat(job.near, m) > (this.chats[i] ? 3.2 : job.reach ?? 1.6))) {
        // A step or two apart does not end a conversation. Leaving does.
        if (this.chats[i]) return this.finish(i, false);
        // Walk after a wandering pet for a while before giving up.
        if (job.kind !== "Defend" && t.age > 20) return this.finish(i, false);
        t.arrived = 0;
      }
      if (t.arrived) return;
      const at = this.place(i, job, routes[i]);
      if (!at) return this.finish(i, false);
      t.goal = at;
    });
  }
  private choose(i: number, offers: Job[], hops: Map<Position, Position>, seconds: Map<Position, number>, w: World, off: boolean) {
    const m = this.members[i], t = this.tasks[i];
    const options: { job: Job; score: number }[] = [];
    const bed = this.sleepJob(i, off), bedAt = this.occupied?.(this.bed(i)!) ? undefined : this.place(i, bed, hops);
    // Nothing heals an injury like a bunk, so a bad one goes straight there.
    if (bedAt && m.health < hurt) {
      t.choices = [{ label: bed.label, score: 3 }];
      return this.begin(i, bed);
    }
    if (bedAt && (off || m.energy < 0.6 || m.health < 0.8))
      options.push({ job: bed, score: restScore(this.rest(i, w.hour).needs, off ? 0.6 : 0.1, seconds.get(bedAt)!) + 1.2 * (1 - m.health) });
    for (const job of [...offers, ...this.leisure(i, w)]) {
      if (job.critical || (m.health < hurt && !["Relax", "Talk"].includes(job.kind)) || (job.skill && m.skills[job.skill] < (job.minSkill ?? 0)) ||
        this.tasks.some((o, j) => j !== i && o.job?.id === job.id)) continue;
      const at = this.place(i, job, hops);
      if (at) options.push({ job, score: this.score(i, job, seconds.get(at)!, at, w) });
    }
    options.sort((a, b) => b.score - a.score);
    t.choices = options
      .filter((o, k, all) => all.findIndex((q) => q.job.kind === o.job.kind) === k)
      .slice(0, 6).map(({ job, score }) => ({ label: job.label, score }));
    if (options.length) this.begin(i, options[0].job);
  }

  canTalk(player: Position, i: number) {
    const m = this.members[i];
    return !!m && !this.asleep(i) && !this.helpless(i) && player.deck === m.deck && flat(player, m) < 1.4 &&
      !this.pack.doors.blocksSkitter(player, m, 0.15, m.deck);
  }
  talk(player: Presence, i: number) {
    if (!this.canTalk(player, i)) return;
    const t = this.tasks[i];
    t.paused = this.time + 3;
    t.facing = { ...player };
    this.members[i].social *= 0.6;
    this.greet(i, player.name);
  }
}

export function validCrew(s: ReturnType<Crew["save"]>) {
  const unit = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
  const count = (n: number) => Number.isFinite(n) && n >= 0;
  const all = (o: object, ok: (v: any) => boolean) =>
    !!o && typeof o === "object" && !Array.isArray(o) && Object.values(o).every(ok);
  return !!s && count(s.time) && typeof s.holdFire === "boolean" &&
    Array.isArray(s.members) && s.members.length <= roster.length &&
    new Set(s.members.map((m) => m?.name)).size === s.members.length &&
    s.members.every((m) =>
      roster.some((r) => r.name === m?.name) &&
      Number.isFinite(m.x) && Number.isFinite(m.z) && Number.isFinite(m.deck) && m.deck >= -1 && m.deck <= 3 &&
      [m.anchor, m.transit, m.bed].every((v) => typeof v === "string") &&
      [m.energy, m.fear, ...needs.map((n) => m[n])].every(unit) &&
      (m.health === undefined || unit(m.health)) && (m.down === undefined || count(m.down)) &&
      skills.every((k) => unit(m.skills?.[k])) && Object.keys(m.skills).length === skills.length &&
      all(m.bonds, (b) => unit(b?.trust) && unit(b.affection) && count(b.nextVisit)) &&
      all(m.values, (v) => unit(v?.reward) && count(v.count)) &&
      (m.said === undefined || all(m.said, count)) && (m.facts === undefined || all(m.facts, count)) &&
      validJournal(m.journal));
}
