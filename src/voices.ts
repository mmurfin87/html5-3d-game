import { hurt, roster, skills, type Crew } from "./crew.ts";
import { isPlayer, type PlayerId } from "./player.ts";
import type { Turn } from "./conversation.ts";
import { crewLines, type Line } from "./crewLines.ts";

// How far each kind of line cuts through whatever else is being said.
const victim = 3, helping = 2.5, urgent = 2, direct = 1, ambient = 0;
const levels: Record<string, number> = {
  pounced: victim, seized: victim, bitten: victim,
  skitter: urgent, swarm: urgent, swarmAgain: urgent, lockdown: urgent, gun: urgent, eagle: urgent,
  breach: urgent, fight: urgent, flee: urgent, rescue: helping, petGrabbed: helping, roused: urgent, breaker: urgent,
  hit: direct, sealed: direct, clear: direct, clearHurt: direct, freedBy: direct, freedByYou: direct,
  escaped: direct, savedYou: direct, wake: direct, petSaved: direct, reset: direct, holdFire: direct, fireAtWill: direct,
};
// Seconds to wait for a gap before a line has missed its moment.
const patience = [0.1, 7, 2.5, 0.8];
// Shouted or said over the intercom, so they carry to every deck.
const carries = new Set(["sealed", "clear", "clearHurt", "holdFire", "fireAtWill"]);
// Seconds before anyone says the same kind of thing again.
const rest: Record<string, number> = { hit: 25, breach: 20, gun: 12, eagle: 20, fight: 8, flee: 12, bitten: 15, petGrabbed: 15, rescue: 8, roused: 15, thunder: 90, watch: 120, relax: 150, view: 150 };
// Counted for each person rather than for the whole crew.
const personal = new Set(["bitten", "petGrabbed", "rescue"]);
const ambientGap = 40;
const day = 240; // Real seconds in a game day.
const friend = 0.62, close = 0.8, uneasy = 0.35;

export type Speech = { i: number; name: string; clip: string; text: string; until: number; level: number; loud: boolean };
type Cue = { i: number; key: string; level: number; at: number; tags: string[]; done?: () => void; then?: () => void; part?: Line; thread?: number };
export type Surroundings = {
  alive: (name: string) => boolean; // Pets by name, "dog" or "cat".
  hears: (i: number) => boolean; // Close enough to some player for ordinary speech.
  night: () => boolean;
  weather?: (i: number) => "rain" | "snow" | "wind" | undefined;
};

// Decides who speaks, and which recording fits what they know and feel.
export class Voices {
  now?: Speech;
  onSpeak?: (s: Speech) => void;
  private crew: Crew;
  private around: Surroundings;
  private clock = 0;
  private queue: Cue[] = [];
  private used = new Map<string, number>();
  private spoke = new Map<string, number>();
  private quiet = 0; // Clock time of the last ambient remark.
  private tick = 0;
  private threads = 0;
  constructor(crew: Crew, around: Surroundings) {
    this.crew = crew;
    this.around = around;
  }
  reset() {
    this.now = undefined;
    this.queue = [];
    this.spoke.clear();
    this.quiet = this.clock;
  }

  // Which events someone has already brought up survives in their save.
  private said(i: number) { return (this.crew.members[i].said ??= {}); }
  // How often something happened, with anyone or with whoever `other` starts by naming.
  times(i: number, kind: string, other = "") {
    const m = this.crew.members[i], start = [m.name, kind, other].join(" / ");
    return Object.entries(m.journal.counts).reduce((n, [k, v]) =>
      n + (k === start || k.startsWith(other ? start + " " : start) ? v : 0), 0);
  }
  private true(i: number, need: string, tags: string[]) {
    const { crew, around } = this, m = crew.members[i];
    if (tags.includes(need)) return true;
    switch (need) {
      case "day": return !around.night();
      case "night": return around.night();
      case "pets": return around.alive("dog") && around.alive("cat");
      case "slept": {
        const last = [...m.journal.recent].reverse().find((e) => e.kind === "Rescued by" && isPlayer(e.other));
        return !last || (this.said(i).slept ?? -1) > last.time;
      }
      case "skitter": return m.journal.recent.some((e) => e.other.endsWith("a skitter"));
      case "hurt": case "breaker": {
        const k = crew.members.findIndex((o) => o.name === "Dez");
        return k >= 0 && (need === "hurt" ? crew.members[k].health < 0.8 : this.times(k, "Breaker") > 0);
      }
      case "again": case "main": return false;
      default: return around.alive(need);
    }
  }
  private options(i: number, key: string, tags: string[]) {
    const m = this.crew.members[i];
    const ok = (crewLines[m.name][key] ?? []).filter((l) => !l[3] || this.true(i, l[3], tags));
    // A line written for exactly this occasion beats a general one.
    const special = ok.filter((l) => tags.includes(l[3]!));
    return special.length ? special : ok;
  }
  private able(i: number, level: number) {
    const { crew } = this;
    return !!crew.members[i] && !crew.asleep(i) && (level === victim ? !!crew.held(i) : !crew.helpless(i));
  }
  private pace(i: number, kind: string, level: number) {
    return level === ambient || personal.has(kind) ? this.crew.members[i].name + kind : kind;
  }
  // Whoever is awake and nearest any of these people speaks for everyone.
  witness(...people: readonly { x: number; z: number; deck: number }[]) {
    let best = -1, near = Infinity;
    this.crew.members.forEach((m, i) => {
      if (!this.able(i, urgent)) return;
      const d = people.length ? Math.min(...people.map((p) => Math.hypot(m.x - p.x, m.z - p.z) + 12 * Math.abs(m.deck - p.deck))) : 0;
      if (d < near) { best = i; near = d; }
    });
    return best;
  }

  say(i: number, key: string, tags: string[] = [], extra: Partial<Cue> = {}) {
    const kind = key.split(":")[0], level = extra.level ?? levels[kind] ?? ambient;
    if (!this.able(i, level) || !this.options(i, key, tags).length) return false;
    if (level < urgent && !carries.has(kind) && !this.around.hears(i)) return false;
    const last = this.spoke.get(this.pace(i, kind, level));
    if (last !== undefined && this.clock - last < (rest[kind] ?? (level === ambient ? 60 : 0))) return false;
    if (level === ambient && (this.now || this.queue.length || this.clock - this.quiet < ambientGap)) return false;
    this.queue.push({ i, key, level, at: this.clock, tags, ...extra });
    return true;
  }

  // Things worth raising when it is calm: grief first, then gratitude and pride.
  // Without a listener, only grief is worth saying aloud.
  private memory(i: number, to?: PlayerId) {
    const m = this.crew.members[i], said = this.said(i);
    if (m.fear > uneasy || this.crew.lockdown.alarm) return;
    const lost = Object.keys(m.journal.counts).filter((k) => k.startsWith(m.name + " / Lost / ")).map((k) => k.split(" / ")[2]);
    const pets = lost.filter((n) => crewLines[m.name]["lost:" + n]).map((n) => ["lost:" + n, 1] as const);
    const all: (readonly [string, number, PlayerId?])[] = !to ? pets : [
      ...pets,
      ["memory:saved", this.times(i, "Rescued by", to), to],
      ["memory:alone", this.times(i, "Knocked out")],
      ["memory:hero", this.times(i, "Rescued")],
      ["memory:petRescue", this.times(i, "Saw a rescue", to), to],
      ["memory:held", this.times(i, "Held off")],
    ];
    if (lost.length > pets.length) all.push(["lostHen", lost.length - pets.length]);
    // Thanks are owed to each player separately.
    for (const [key, count, owed] of all) {
      const told = owed ? key + ":" + owed : key;
      if (count > (said[told] ?? 0) && this.options(i, key, []).length)
        return { key, done: () => { said[told] = count; } };
    }
  }
  // A player has walked up to someone.
  greet(i: number, player: PlayerId, away: number) {
    if (this.now?.i === i || this.queue.some((c) => c.i === i)) return;
    const { crew } = this, m = crew.members[i], said = this.said(i), job = crew.tasks[i].job?.kind;
    const say = (key: string, done?: () => void) => this.say(i, key, [], { level: direct, done });
    const busy = ({ Gun: "gun", Defend: "fight", Shelter: "flee", Lockdown: "lockdown", Breaker: "breaker" } as Record<string, string>)[job ?? ""];
    if (busy) { say(busy); return; }
    const met = "met:" + player;
    if (!said[met] && !this.times(i, "Talked", player)) { say("meet", () => { said[met] = 1; }); return; }
    if (m.health < hurt) { say("hurt"); return; }
    const memory = this.memory(i, player);
    if (memory) { say(memory.key, memory.done); return; }
    const fond = m.bonds[player]?.affection ?? 0.5;
    const lately = (key: string) => this.clock - (this.spoke.get(key + m.name) ?? -Infinity) < 60;
    for (const [key, fits] of [
      ["memory:missed", fond >= friend && away > day],
      ["shaken", m.fear > uneasy], ["tired", m.energy < 0.3], ["watch", job === "Watch"],
    ] as const)
      if (fits && !lately(key)) {
        this.spoke.set(key + m.name, this.clock);
        if (say(key)) return;
      }
    say(fond >= close ? "close" : fond >= friend ? "friend" : "new");
  }
  // Two people stop to talk. The reply waits for the opening line to finish.
  // Longer talks arrive already planned. Returns whether the player will hear it.
  converse(i: number, j: number, turns: Turn[] = []) {
    if (turns.length) {
      if (this.now || this.queue.length || !this.around.hears(i)) return false;
      const thread = ++this.threads;
      const next = (n: number): boolean => n < turns.length &&
        this.say(turns[n].i, turns[n].key, [], { level: direct, thread, then: () => { next(n + 1); } });
      return next(0);
    }
    return this.exchange(i, j);
  }
  private exchange(i: number, j: number) {
    const { crew } = this, a = crew.members[i], b = crew.members[j];
    if (this.now || this.queue.length || !this.around.hears(i)) return false;
    const thread = ++this.threads;
    const exchange = (x: number, y: number, open: string, reply: string, done?: () => void) =>
      this.say(x, open, [], { level: direct, thread, done, then: () => this.say(y, reply, [], { level: direct, thread }) });
    for (const [x, y] of [[i, j], [j, i]]) {
      const said = this.said(x), losses = this.times(x, "Lost");
      if (losses <= (said.grief ?? 0)) continue;
      exchange(x, y, "grief", "grieve:" + crew.members[x].name, () => {
        said.grief = losses;
        this.said(y).grief = this.times(y, "Lost");
      });
      return true;
    }
    const near = Math.min(a.bonds[b.name]?.affection ?? 0.5, b.bonds[a.name]?.affection ?? 0.5);
    const found = ([[i, j], [j, i]] as const).flatMap(([x, y]) => {
      const lines = crewLines[crew.members[x].name], to = crew.members[y].name;
      return Object.keys(lines).filter((k) =>
        (k.startsWith("pair:" + to) || (near >= close && k.startsWith("close:" + to))) && this.options(x, k, []).length)
        .map((k) => ({ x, y, k, last: this.spoke.get(lines[k][0][0]) ?? -Infinity }));
    }).filter((e) => this.clock - e.last > 300).sort((e, f) => e.last - f.last)[0];
    if (!found) return false;
    const { x, y, k } = found, name = crew.members[x].name;
    exchange(x, y, k, "reply:" + name + ":" + k.split(":")[2], () => this.spoke.set(crewLines[name][k][0][0], this.clock));
    return true;
  }

  // Cut short whatever someone was saying, as when a skitter lands on them.
  private start(c: Cue) {
    const { crew } = this, m = crew.members[c.i], kind = c.key.split(":")[0];
    const lines = this.options(c.i, c.key, c.tags);
    const count = (l: Line) => this.used.get(l[0]) ?? 0;
    const line = lines.reduce((a, b) => count(b) < count(a) ? b : a);
    const [clip, text, seconds] = line;
    this.used.set(clip, count(line) + 1);
    this.spoke.set(this.pace(c.i, kind, c.level), this.clock);
    if (c.level === ambient) this.quiet = this.clock;
    this.now = { i: c.i, name: m.name, clip, text, until: this.clock + seconds + 0.25, level: c.level, loud: c.level >= urgent || carries.has(kind) };
    // Stand still until the sentence is over.
    const t = crew.tasks[c.i];
    if (c.level === direct && t.paused > crew.time) t.paused = Math.max(t.paused, crew.time + seconds + 0.5);
    c.done?.();
    this.follow = c.then;
    this.thread = c.thread;
    this.onSpeak?.(this.now);
  }
  private follow?: () => void;
  private thread?: number;

  step(dt: number) {
    this.clock += dt;
    const { now } = this;
    if (now && (this.clock >= now.until || !this.able(now.i, now.level))) {
      const { follow } = this;
      this.now = this.follow = undefined;
      if (this.clock >= now.until) follow?.();
    }
    this.queue = this.queue.filter((c) => this.clock - c.at <= patience[Math.floor(c.level)] + 1e-6 && this.able(c.i, c.level) && this.options(c.i, c.key, c.tags).length);
    // Nobody barges into the middle of a conversation with small talk.
    const weight = (c: Cue) => c.level + (c.thread && c.thread === this.thread ? 0.25 : 0);
    const next = this.queue.reduce<Cue | undefined>((a, b) => !a || weight(b) > weight(a) ? b : a, undefined);
    if (next && (!this.now || (next.level >= urgent && next.level > this.now.level))) {
      this.queue = this.queue.filter((c) => c !== next && c.level > ambient);
      this.start(next);
    }
    if ((this.tick += dt) < 1) return;
    this.tick = 0;
    this.muse();
  }
  // Remarks nobody asked for, about the weather, their own state or a loss.
  private muse() {
    const { crew } = this;
    crew.members.forEach((m, i) => {
      if (!this.able(i, ambient) || crew.tasks[i].job?.critical || crew.lockdown.alarm) return;
      const memory = this.memory(i);
      if (memory && this.say(i, memory.key, [], { done: memory.done })) return;
      const innate = roster.find((r) => r.name === m.name)!.skills, said = this.said(i);
      for (const s of skills)
        if (!said["skill:" + s] && m.skills[s] - innate[s] >= 0.15 &&
          this.say(i, "skill:" + s, [], { done: () => { said["skill:" + s] = 1; } })) return;
      const sky = this.around.weather?.(i);
      if (sky && this.say(i, sky)) return;
      if (m.energy < 0.2) this.say(i, "tired");
    });
  }
}
