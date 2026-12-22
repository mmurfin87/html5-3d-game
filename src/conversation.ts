import { hurt, type Crew } from "./crew.ts";
import type { Outcome } from "./breach.ts";
import { crewLines } from "./crewLines.ts";
import { record } from "./experiences.ts";

export type Turn = { i: number; key: string };
type Part = { turns: Turn[]; learn?: () => void };
export type Chat = { turns: Turn[]; seconds: number; learn: () => void };

const friend = 0.62, close = 0.8;
const pause = 0.3; // Seconds between one person finishing and the next starting.
const day = 240;
// What people make of each kind of day.
const badDay = new Set(["grabbed"]), plainDay = new Set(["quiet"]);
const tales = [
  { needs: friend, end: "laugh" },
  { needs: friend, end: "moved" },
  { needs: close, end: "moved" },
];
const topics = ["day", "story", "banter", "health"] as const;

// Two people stopping to talk. Whatever one of them says, the other then knows.
export class Conversations {
  private crew: Crew;
  private last = new Map<string, number>();
  constructor(crew: Crew) { this.crew = crew; }
  reset() { this.last.clear(); }

  private facts(i: number) { return (this.crew.members[i].facts ??= {}); }
  private line(t: Turn) { return crewLines[this.crew.members[t.i].name][t.key]?.[0]; }
  private hears(j: number, from: string, what: string) {
    const m = this.crew.members[j];
    record(m.journal, { time: this.crew.time, actor: m.name, kind: "Heard from " + from, other: from + " said " + what, at: m.anchor, changes: {} });
  }
  // The most memorable thing someone has done since yesterday.
  private today(i: number) {
    const { time } = this.crew;
    const events = this.crew.members[i].journal.recent.filter((e) => time - e.time < day);
    const did = (...kinds: string[]) => events.some((e) => kinds.includes(e.kind));
    const kinds = [
      did("Knocked out", "Escaped", "Rescued by") && "grabbed", did("Rescued") && "hero", did("Breaker") && "breaker",
      did("Gun") && "gun", did("Played together", "Comforted") && "animals", did("Tended") && "hens",
    ].filter((k) => k !== false);
    if (!kinds.length) return "quiet";
    // Something not mentioned lately makes better conversation.
    const told = (k: string) => this.last.get(this.crew.members[i].name + k) ?? -Infinity;
    return kinds.find((k) => time - told(k) > 2 * day) ?? kinds.sort((a, b) => told(a) - told(b))[0];
  }

  // Everything i could tell j that j has not heard, most serious first.
  private news(i: number, j: number): Part[] {
    const { crew } = this, a = crew.members[i], b = crew.members[j], mine = this.facts(i), theirs = this.facts(j);
    const parts: (Part & { rank: number })[] = [];
    for (const [id, when] of Object.entries(mine)) {
      if ((theirs[id] ?? -1) >= when) continue;
      const [kind, who, by, outcome, end] = id.split(":");
      const tell = (rank: number, key: string, answer: string, what: string, effect: () => void) => parts.push({
        rank, turns: [{ i, key }, { i: j, key: answer }],
        learn: () => { theirs[id] = when; this.hears(j, a.name, what); effect(); },
      });
      if (kind === "lost") tell(0, "newsLost:" + who, "shock", who + " had died", () => crew.mourn(j, who));
      else if (kind === "hurt" && who !== b.name && crew.members.some((m) => m.name === who && m.health < 0.75))
        // Someone who is worried goes to see for themselves.
        tell(1, "newsHurt:" + who, "worry", who + " was hurt", () => { crew.bond(b, who).nextVisit = 0; });
      else if (kind === "tip" && theirs.tip === undefined) tell(2, "newsTip", "noted", "how to shake off a skitter", () => {});
      // Straight to their face, or behind their back. Clearing the air mends a little.
      else if (kind === "breach" && who === b.name) tell(2, "scold", "sorry", "that opening the door was reckless",
        () => crew.experience(i, who, "Cleared the air with", 0.04, 0.08));
      else if (kind === "breach" && who !== a.name && by !== b.name) tell(2, "newsBreach:" + who, "judge", who + " had broken a lockdown for " + (by === "Player" ? "you" : by),
        () => crew.breaches.judge(b.name, who, by, outcome as Outcome, end === "saved", 0.5));
      // First-hand accounts only. A good word goes a long way.
      else if (kind === "saved" && who === a.name && by !== b.name) tell(3,
        by === "Player" ? "newsDriver" : "newsSavedBy:" + by, by === "Player" ? "impressed" : "proud",
        (by === "Player" ? "you" : by) + " had saved " + a.name, () => crew.experience(j, by, "Heard good things", 0.08));
    }
    return parts.sort((p, q) => p.rank - q.rank);
  }
  private health(i: number, j: number): Part {
    const m = this.crew.members[j];
    const answer = m.health < 0.8 ? "sore" : m.fear > 0.35 ? "rattled" : m.energy < 0.3 ? "weary" : "fine";
    return {
      turns: [{ i, key: m.health < 0.8 ? "askHurt" : "askHealth" }, { i: j, key: answer }, { i, key: answer === "fine" ? "glad" : "care" }],
      learn: () => {
        const { crew } = this;
        if (m.health < 0.75) this.facts(i)["hurt:" + m.name] ??= crew.time;
        // Being asked helps, most of all when the honest answer is not a good one.
        if (answer === "fine") return;
        m.fear *= 0.6;
        crew.experience(j, crew.members[i].name, "Looked after by", 0.1);
      },
    };
  }
  private asked(i: number, j: number): Part {
    const kind = this.today(j), b = this.crew.members[j];
    return {
      turns: [{ i, key: "askDay" }, { i: j, key: "day:" + kind }, { i, key: badDay.has(kind) ? "reactBad" : plainDay.has(kind) ? "glad" : "reactGood" }],
      learn: () => {
        this.last.set(b.name + kind, this.crew.time);
        if (kind !== "quiet") this.hears(i, b.name, { grabbed: "something had grabbed " + b.name, hero: b.name + " made a rescue", breaker: b.name + " fixed a breaker", gun: b.name + " was on a gun", animals: b.name + " saw the animals", hens: b.name + " fed the hens" }[kind] ?? "");
      },
    };
  }
  // A story is told once to each person.
  private story(i: number, j: number): Part | undefined {
    const { crew } = this, name = crew.members[i].name, theirs = this.facts(j);
    const fond = Math.min(crew.members[i].bonds[crew.members[j].name]?.affection ?? 0.5, crew.members[j].bonds[name]?.affection ?? 0.5);
    const n = tales.findIndex((t, k) => fond >= t.needs && !(`story:${name}:${k + 1}` in theirs));
    if (n < 0) return;
    const part = (k: number) => ({ i, key: `story:${n + 1}:${k}` }), prompt = { i: j, key: "prompt" };
    return {
      turns: [part(1), prompt, part(2), prompt, part(3), { i: j, key: tales[n].end }],
      learn: () => {
        theirs[`story:${name}:${n + 1}`] = crew.time;
        this.hears(j, name, "a story about the old days");
        crew.experience(j, name, "Heard a story", 0.08);
        crew.experience(i, crew.members[j].name, "Listened", 0.05);
      },
    };
  }

  // No turns means a quick exchange, which voices.ts picks for itself.
  plan(i: number, j: number): Chat {
    const { crew } = this, { time } = crew, b = crew.members[j];
    const said = (p?: Part): p is Part => !!p && p.turns.every((t) => this.line(t));
    const parts: Part[] = [];
    if (b.health < 0.8 || b.fear > 0.35) parts.push(this.health(i, j));
    const news = [...this.news(i, j), ...this.news(j, i)].filter(said).slice(0, 2);
    parts.push(...news);
    if (!parts.some(said)) {
      const pair = [i, j].map((k) => crew.members[k].name).sort().join("+");
      const since = (t: string) => this.last.get(pair + t) ?? -Infinity;
      for (const topic of [...topics].sort((s, t) => since(s) - since(t) || topics.indexOf(s) - topics.indexOf(t))) {
        const found = topic === "banter" ? [] : topic === "health" ? [this.health(i, j)]
          : topic === "story" ? [this.story(i, j) ?? this.story(j, i)]
          // Ask, and be asked in return.
          : [this.asked(i, j), this.asked(j, i)];
        if (!found.every(said)) continue;
        this.last.set(pair + topic, time);
        parts.push(...found);
        break;
      }
    }
    const use = parts.filter(said), turns = use.flatMap((p) => p.turns);
    return {
      turns,
      seconds: turns.length ? turns.reduce((s, t) => s + this.line(t)![2] + pause, 0.5) : 8,
      learn: () => use.forEach((p) => p.learn?.()),
    };
  }
}

// What people notice for themselves, without being told.
export function notice(crew: Crew) {
  for (const o of crew.members) {
    const id = "hurt:" + o.name;
    crew.members.forEach((m, i) => {
      // An injury stops being news once it has healed.
      if (o.health > 0.9) { if (m.facts) delete m.facts[id]; }
      else if (o !== m && o.health < hurt + 0.15 && o.deck === m.deck && !crew.asleep(i) && Math.hypot(o.x - m.x, o.z - m.z) < 5)
        (m.facts ??= {})[id] ??= crew.time;
    });
  }
}
