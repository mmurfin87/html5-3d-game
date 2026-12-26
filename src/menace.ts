import { Matrix4, Quaternion, Vector3 } from "three";
import { shape } from "./bodies.ts";
import { Eagle, type Quarry } from "./birds.ts";
import { names } from "./chickens.ts";
import { Hold } from "./holds.ts";
import { heed, survey, tell, type Herd, type HerdNews } from "./herd.ts";
import { puppet, type Horde, type Zombie } from "./horde.ts";
import type { Animal } from "./hunt.ts";
import type { Player } from "./player.ts";
import type { Position } from "./ship.ts";
import { carryOn, Crier, Follower, highway, onRoad, type Lie, type Walking } from "./march.ts";
import type { Journey } from "./power.ts";
import { roadFrame } from "./route.ts";
import { crawlPose } from "./skitter.ts";
import { Snatch } from "./snatch.ts";
import type { Struggle } from "./struggle.ts";
import type { Voyage } from "./voyage.ts";
import { horizontalScale } from "./worldScale.ts";

// The enemies around a vehicle, and whoever they have hold of: what a server says of
// them, and showing that on a copy of its world.

// What moves goes in one string, because it nearly all changes every time.
const pack = (numbers: readonly number[], unit = 100) => numbers.map((n) => Math.round(n * unit) / unit || "").join();
export const unpack = (text: string) => text.split(",").map(Number);

const flags = ["aboard", "grounded", "wounded", "delay", "grabbed", "climbing", "attacking", "moving", "over", "rolling", "flying"] as const;
type Flag = typeof flags[number];
function skitter(a: Zombie) {
  const { x, y, z, yaw, phase, cycle, tuck, strike, fall, hop, leap, flight, delay, deck, missing } = a;
  const is: Record<Flag, unknown> = { ...a, delay: delay > 0, moving: a.dx || a.dy || a.dz, over: a.surface === Math.PI, rolling: leap?.rolling, flying: flight };
  return {
    at: pack([x, y, z, yaw]) + "," + pack(crawlPose(a).toArray(), 1000) + "," + pack([phase, cycle, tuck, strike, fall, hop, leap?.elapsed ?? 0, flight?.age ?? 0], 1000),
    is: flags.reduce((bits, flag, i) => bits | Number(!!is[flag]) << i, 0),
    deck, missing, mark: a.grabbed && !a.prey ? a.mark : undefined,
  };
}
// Zombies come in hundreds. They follow rules that browsers know, so only their
// movements and what they sense are told, when they change. See `march.ts`.
const senses = ["aboard", "climbing", "dead", "grabbed", "attacking", "wounded", "sprinting", "screaming", "down", "reeling",
  "flying", "climber", "flung", "hauled", "bearing", "perched"] as const;
type Sense = typeof senses[number];
function sense(a: Zombie) {
  const is: Record<Sense, unknown> = { aboard: a.aboard, climbing: a.climbing, dead: a.delay > 0, grabbed: a.grabbed, attacking: a.attacking, wounded: a.wounded,
    sprinting: a.sprint, screaming: a.scream, down: a.sprawl, reeling: a.shoved, flying: a.flight,
    climber: a.mount, flung: a.mount?.leap !== undefined, hauled: a.haul, bearing: a.riders, perched: a.under };
  return [senses.reduce((bits, s, i) => bits | Number(!!is[s]) << i, 0).toString(36), a.missing, a.crushed, a.deck, a.carrier?.id, a.grabbed && !a.prey ? a.mark : ""]
    .map((v) => v || "").join().replace(/,+$/, "");
}
function readSense(text: string) {
  const [bits, missing, crushed, deck, carrier, mark] = text.split(","), is = parseInt(bits || "0", 36);
  return { is: (s: Sense) => !!(is & 1 << senses.indexOf(s)), missing: Number(missing ?? 0), crushed: Number(crushed ?? 0), deck: Number(deck ?? 0),
    carrier, mark: mark ? mark as Zombie["mark"] : undefined };
}
// How the ground lies under a vehicle that is here. On a real map the road bends,
// so the ground turns as well as going by.
export function lie(journey: Pick<Journey, "distance" | "lateral" | "longitudinal" | "yaw" | "reversed" | "street" | "airportRoad" | "turnStart" | "spurOrigin">, mapped: boolean): Lie {
  if (!mapped) return highway(journey.distance);
  const into = roadFrame(journey as Journey, true).view, out = into.clone().invert(), p = new Vector3();
  // The map is drawn smaller than what walks on it.
  const through = (m: Matrix4) => (x: number, z: number): [number, number] => {
    p.set(x / horizontalScale, 0, z / horizontalScale).applyMatrix4(m);
    return [p.x * horizontalScale, p.z * horizontalScale];
  };
  return { out: through(out), in: through(into), turn: Math.atan2(out.elements[8], out.elements[0]) };
}
const criers = new WeakMap<Horde, Crier>();
const crierOf = (horde: Horde) => {
  let crier = criers.get(horde);
  if (!crier) criers.set(horde, crier = new Crier());
  return crier;
};
// A herd walks as one, so its movements are told as one zombie's would be. Its
// stride is told as if it never came round to where it began.
type Drover = Walking & { stride: number };
const drovers = new WeakMap<Herd, Drover>();
function herds(horde: Horde, time: number, ground: Lie): Record<string, HerdNews & { go: string }> {
  const crier = crierOf(horde);
  return Object.fromEntries(horde.herds.map((h) => {
    let d = drovers.get(h);
    if (!d) drovers.set(h, d = { x: 0, y: 0, z: 0, rise: 0, yaw: 0, phase: h.phase, aboard: false, climbing: false, stride: h.phase });
    const on = h.phase - d.stride;
    Object.assign(d, { x: h.x, z: h.z, rise: h.rise, yaw: h.heading, phase: d.phase + (on < -Math.PI ? on + 2 * Math.PI : on), stride: h.phase });
    return [h.id, { go: crier.tell(d, time, ground), ...tell(h, ground.turn) }];
  }));
}
function zombies(horde: Horde, time: number, ground: Lie) {
  const crier = crierOf(horde);
  const all = horde.voices.filter((a) => !a.skitter);
  return {
    // One used as a club goes where its carrier does.
    movements: Object.fromEntries(all.filter((a) => !a.carrier).map((a) => [a.id, crier.tell(a, time, ground)])),
    senses: Object.fromEntries(all.map((a) => [a.id, sense(a)])),
  };
}
const nameOf = (v: object) => (v as { name?: string }).name;
function eagle(e: Eagle, now: number) {
  return {
    at: pack([...e.p, ...e.v]), hp: e.hp, phase: e.phase, grounded: e.grounded,
    // Only these show how long they have been at it.
    began: ["climb", "down"].includes(e.phase) ? Math.round((now - e.time) * 100) / 100 : 0,
    crows: Object.fromEntries(e.crows.filter((c) => !c.gone).map((c) => [c.id, { at: pack([...c.p, ...c.v]), phase: c.phase }])),
  };
}
// Holds and snatches began at a moment on the crew's clock.
export function menace({ journey, surroundings: { mapped }, outdoors: { on, horde, flock }, household: { crew, hunt } }: Voyage) {
  const hold = (h: Hold<Position>) => [h.attacker.id, { who: nameOf(h.victim)!, began: crew.time - h.elapsed, ...h.record() }] as const;
  const snatch = (h: Snatch<Position>) => ({ by: h.attacker.id, who: nameOf(h.victim)!, began: crew.time - h.elapsed, ...h.record(), offset: pack(h.offset.toArray()) });
  return {
    on, now: flock.time, tally: on ? horde.status : "",
    skitters: Object.fromEntries(horde.voices.filter((a) => a.skitter).map((a) => [a.id, skitter(a)])),
    zombies: zombies(horde, flock.time, lie(journey, mapped)),
    // Zombies far from everyone, as herds. Missing from older servers.
    herds: herds(horde, flock.time, lie(journey, mapped)) as ReturnType<typeof herds> | undefined,
    eagles: Object.fromEntries(flock.eagles.members.map((e) => [e.id, eagle(e, flock.time)])),
    holds: Object.fromEntries([...crew.holds, ...hunt.holds].map(hold)),
    // By victim, because an eagle can be back for more before the last one is home.
    snatches: Object.fromEntries([...crew.snatches, ...hunt.snatches].map((h) => [nameOf(h.victim)!, snatch(h)] as const)),
  };
}
export type Menace = ReturnType<typeof menace>;

// What has hold of a player, or had.
export function plight({ struggle: s }: Player) {
  const { attacker: a, lost } = s;
  if (lost) return { by: undefined, lost: { by: lost.by, elapsed: lost.elapsed, eagle: (lost.raptor as Eagle | undefined)?.id,
    flight: lost.flight && { ...lost.flight.record(), offset: pack(lost.flight.offset.toArray()) } } };
  if (!a) return;
  const { elapsed, remaining, presses, pried, helper, recoil, from } = s;
  const by: { eagle?: number; other?: number } = a instanceof Eagle ? { eagle: a.id } : { other: (a as Zombie).id };
  return { lost: undefined, by, elapsed, remaining, presses, pried, helper, recoil, from };
}
export type Plight = NonNullable<ReturnType<typeof plight>>;

type Poses = Record<string, readonly number[]>;
export function posesOf(id: string, { now, skitters, zombies: { movements, senses }, herds = {}, eagles, snatches }: Menace, poses: Poses, ground: Lie, follower: Follower) {
  const is = (n: string, s: Sense) => readSense(senses[n]).is(s);
  for (const [n, text] of Object.entries(movements)) poses[`${id} zombie ${n}`] = follower.place(`${id} ${n}`, text, onRoad({ aboard: is(n, "aboard"), climbing: is(n, "climbing") }), now, ground);
  // After where a herd is and how it faces, how far round its places lie beside the vehicle.
  for (const [n, { go, lie: [turn] }] of Object.entries(herds)) poses[`${id} herd ${n}`] = [...follower.place(`${id} herd ${n}`, go, true, now, ground), turn - ground.turn];
  follower.keep(new Set([...Object.keys(movements).map((n) => `${id} ${n}`), ...Object.keys(herds).map((n) => `${id} herd ${n}`)]));
  for (const [n, { at }] of Object.entries(skitters)) poses[`${id} skitter ${n}`] = unpack(at);
  for (const [n, { at, crows }] of Object.entries(eagles)) {
    poses[`${id} eagle ${n}`] = unpack(at);
    for (const [m, c] of Object.entries(crows)) poses[`${id} eagle ${n}.${m}`] = unpack(c.at);
  }
  for (const [who, { offset }] of Object.entries(snatches)) poses[`${id} snatch ${who}`] = unpack(offset);
}
// Where something is by now, by name.
type At = (name: string) => readonly number[] | undefined;

const nowhere = { t: 0, x: 0, y: 0, z: 0 };
// The same on a copy of that world.
export class Haunting {
  readonly #voyage: Voyage;
  readonly #crowd = new Map<string, Zombie>(); // Skitters and zombies.
  readonly #herds = new Map<string, Herd>();
  // The courses each herd has been told and has yet to take, and when it took each.
  readonly #courses = new Map<string, { at: number; course: number }[]>();
  readonly #tumbles = new Map<Zombie, { down: boolean; reeling: boolean }>();
  #time = 0;
  readonly #eagles = new Map<string, Eagle>();
  readonly #began = new Map<Hold | Snatch, number>();
  readonly #eagleBegan = new Map<Eagle, number>();
  #bearers = new Map<Zombie, Zombie>();
  constructor(voyage: Voyage) { this.#voyage = voyage; }

  #victim(name: string): Position | undefined {
    const { crew, pack, henhouse } = this.#voyage.household;
    return crew.members.find((m) => m.name === name) ?? [...pack.prey, ...henhouse.prey].find((a) => a.name === name);
  }
  // Everything but where they are.
  sync(r: Menace) {
    const { outdoors, outdoors: { horde, flock }, household, household: { crew, hunt }, craft: { structure: { plan } } } = this.#voyage;
    outdoors.on = r.on;
    horde.tally = r.tally;
    const crowd = horde.voices;
    crowd.length = 0;
    const { senses } = r.zombies;
    for (const id of this.#crowd.keys()) if (!r.skitters[id] && senses[id] === undefined) this.#crowd.delete(id);
    for (const [id, s] of Object.entries(r.skitters)) {
      let a = this.#crowd.get(id);
      if (!a) this.#crowd.set(id, a = puppet(Number(id), plan));
      const is = (flag: Flag) => !!(s.is & 1 << flags.indexOf(flag));
      Object.assign(a, {
        deck: s.deck, missing: s.missing, mark: s.mark, prey: undefined, clasp: undefined, layout: plan,
        aboard: is("aboard"), grounded: is("grounded"), wounded: is("wounded"), delay: Number(is("delay")), grabbed: is("grabbed"),
        climbing: is("climbing"), attacking: is("attacking"), dx: Number(is("moving")), surface: is("over") ? Math.PI : 0,
        leap: is("rolling") ? { elapsed: 0, startX: 0, run: 0, rolling: true } : undefined,
        flight: is("flying") ? { age: 0, angle: 0, radius: 0, velocity: new Vector3() } : undefined,
      });
      crowd.push(a);
    }
    this.#tumbles.clear();
    for (const [id, text] of Object.entries(senses)) {
      const { is, missing, crushed, deck, mark } = readSense(text), old = this.#crowd.get(id), a = old ?? puppet(Number(id), plan, false);
      Object.assign(a, {
        deck, missing, crushed, mark, prey: undefined, layout: plan, club: undefined, carrier: undefined,
        aboard: is("aboard"), climbing: is("climbing"), delay: Number(is("dead")), grabbed: is("grabbed"), attacking: is("attacking"),
        wounded: is("wounded"), sprint: is("sprinting") ? { heading: 0, age: 0 } : undefined, scream: Number(is("screaming")), riders: Number(is("bearing")),
        flight: is("flying") ? a.flight ?? { age: 0, angle: 0, radius: 0, velocity: new Vector3() } : undefined,
        mount: is("climber") ? { ...nowhere, leap: is("flung") ? 0 : undefined } : undefined, haul: is("hauled") ? nowhere : undefined,
        under: is("perched") ? a : undefined,
      });
      const tumble = { down: is("down"), reeling: is("reeling") };
      this.#tumbles.set(a, tumble);
      if (!old) {
        this.#crowd.set(id, a);
        carryOn(a, 5, tumble); // It has been at this for a while.
      }
      if (!a.grabbed) a.maul = 0;
      crowd.push(a);
    }
    for (const [id, text] of Object.entries(senses)) {
      const b = this.#crowd.get(id)!, a = this.#crowd.get(readSense(text).carrier ?? "");
      if (!a) continue;
      if (this.#bearers.get(b) !== a) a.hoist = a.swing = 0;
      b.carrier = a;
      a.club = b;
    }
    this.#bearers = new Map(crowd.filter((b) => b.carrier).map((b) => [b, b.carrier!]));
    const bands = horde.herds as Herd[], told = r.herds ?? {};
    bands.length = 0;
    for (const id of this.#herds.keys()) if (!told[id]) {
      this.#herds.delete(id);
      this.#courses.delete(id);
    }
    for (const [id, news] of Object.entries(told)) {
      const h = heed(news, Number(id), this.#herds.get(id));
      this.#herds.set(id, h);
      // Its course takes effect when the herd is shown as it was then. See `place`.
      const courses = this.#courses.get(id) ?? [], course = news.lie[6];
      this.#courses.set(id, courses);
      if (course !== undefined && courses.at(-1)?.course !== course) courses.push({ at: r.now, course });
      bands.push(h);
    }
    for (const id of this.#eagles.keys()) if (!r.eagles[id]) this.#eagles.delete(id);
    this.#eagleBegan.clear();
    flock.eagles.members = Object.entries(r.eagles).map(([id, { hp, phase, grounded, began, crows }]) => {
      let e = this.#eagles.get(id);
      if (!e) this.#eagles.set(id, e = new Eagle(0, 1, Number(id)));
      Object.assign(e, { hp, phase, grounded, catch: undefined });
      this.#eagleBegan.set(e, began);
      const before = e.crows;
      e.crows = Object.entries(crows).map(([n, c]) => Object.assign(before.find((b) => b.id === Number(n)) ??
        { id: Number(n), p: new Vector3(), v: new Vector3(), force: new Vector3(), gone: 0, retreat: 0, hp: 1, phase: c.phase }, { phase: c.phase }));
      return e;
    });

    // Then whoever they have hold of.
    const old = [...this.#began.keys()], animals: [string, Hold<Animal> | Snatch<Animal>][] = [];
    this.#began.clear();
    crew.holds = [];
    hunt.holds = [];
    crew.snatches = [];
    hunt.snatches = [];
    for (const [id, h] of Object.entries(r.holds)) {
      const a = this.#crowd.get(id), v = this.#victim(h.who);
      if (!a || !v) continue;
      const animal = "spine" in v ? v as Animal : undefined;
      const hold = old.find((o): o is Hold => o instanceof Hold && o.attacker === a && o.victim === v) ?? new Hold<Position>(a, v, animal);
      hold.follow(h);
      Object.assign(a, { grabbed: true, prey: v });
      this.#began.set(hold, h.began);
      if (animal) {
        hunt.holds.push(hold as Hold<Animal>);
        animals.push([h.who, hold as Hold<Animal>]);
      } else crew.holds.push(hold as typeof crew.holds[number]);
    }
    for (const s of Object.values(r.snatches)) {
      const v = this.#victim(s.who);
      if (!v) continue;
      const animal = "spine" in v, kind = animal ? "animal" : "person";
      // The eagle may have gone, with someone still to come home.
      const e = this.#eagles.get(String(s.by)) ?? new Eagle(0, 1, s.by);
      const snatch = old.find((o): o is Snatch => o instanceof Snatch && o.attacker.id === e.id && o.victim === v) ?? new Snatch<Position>(e, v, 0);
      snatch.follow(s);
      if (s.phase === "grip" || s.phase === "lift") this.#clutch(e, v, kind);
      this.#began.set(snatch, s.began);
      if (animal) {
        hunt.snatches.push(snatch as Snatch<Animal>);
        animals.push([s.who, snatch as Snatch<Animal>]);
      } else crew.snatches.push(snatch as typeof crew.snatches[number]);
    }
    const { pack: { dogs, tasks }, henhouse: { held } } = household, caught = new Map(animals);
    dogs.forEach(({ name }, i) => { tasks[i].held = caught.get(name); });
    held.clear();
    for (const [name, hold] of caught) {
      const bird = name === "Rusty" ? -1 : names.indexOf(name);
      if (bird >= 0 || name === "Rusty") held.set(bird, hold);
    }
  }
  #clutch(e: Eagle, victim: Position, kind: Quarry["kind"]) { e.catch = { victim, kind, feet: new Vector3() }; }

  // Move everything to where it is by now. Facing goes the short way round.
  place(at: At, turn: (name: string, i: number) => number) {
    const { id, outdoors: { flock }, household: { crew, hunt }, ground } = this.#voyage, turned = new Quaternion();
    const dt = Math.max(0, Math.min(.25, flock.time - this.#time));
    this.#time = flock.time;
    for (const [n, a] of this.#crowd) {
      if (a.skitter) continue;
      const name = `${id} zombie ${n}`, p = at(name);
      if (p && !a.carrier) {
        [a.x, a.y, a.z, , a.phase, a.dx] = p;
        a.yaw = turn(name, 3);
      } else if (a.carrier) a.phase += 9 * dt;
    }
    for (const [n, h] of this.#herds) {
      const name = `${id} herd ${n}`, p = at(name);
      if (!p) continue;
      [h.x, h.rise, h.z] = p;
      h.heading = turn(name, 3);
      h.phase = (p[4] % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      h.turn = turn(name, 6);
      // It works out for itself how they go round what is in their way, as the server
      // does, from the course the server had when the herd was where it is shown.
      const courses = this.#courses.get(n)!;
      while (courses.length > 1 && courses[1].at <= flock.time) courses.shift();
      if (ground) survey(h, ground, dt, courses[0]?.course);
    }
    // After everyone is where they should be, because some carry others.
    for (const [a, tumble] of this.#tumbles) carryOn(a, dt, tumble);
    for (const [n, a] of this.#crowd) {
      if (!a.skitter) continue;
      const name = `${id} skitter ${n}`, p = at(name);
      if (!p) continue;
      [a.x, a.y, a.z] = p;
      a.yaw = turn(name, 3);
      a.pose = turned.set(p[4], p[5], p[6], p[7]).normalize().clone();
      [a.phase, a.cycle, a.tuck, a.strike, a.fall, a.hop] = p.slice(8);
      if (a.leap) a.leap.elapsed = p[14];
      if (a.flight) a.flight.age = p[15];
    }
    for (const [n, e] of this.#eagles) {
      this.#fly(e, at(`${id} eagle ${n}`));
      e.time = Math.max(0, flock.time - (this.#eagleBegan.get(e) ?? 0));
      for (const c of e.crows) this.#fly(c, at(`${id} eagle ${n}.${c.id}`));
    }
    for (const h of [...crew.holds, ...hunt.holds]) {
      (h as Hold<Position>).show(Math.max(0, crew.time - this.#began.get(h as Hold)!));
      if (h.kind === "zombie") h.attacker.maul = h.snap;
    }
    for (const s of [...crew.snatches, ...hunt.snatches] as Snatch[]) {
      s.elapsed = Math.max(0, crew.time - this.#began.get(s)!);
      const offset = at(`${id} snatch ${nameOf(s.victim)}`);
      if (offset) s.offset.fromArray(offset);
    }
    // Where shots would hit them, for weapons that find their own target.
    for (const a of this.#crowd.values()) if (!a.delay) shape(a, { joint: (part, x, y, z) => { a.centers[part].set(x, y, z); } });
  }
  #fly({ p, v }: { p: Vector3; v: Vector3 }, to?: readonly number[]) {
    if (!to) return;
    p.fromArray(to);
    v.fromArray(to, 3);
  }

  // Put a player in the grip the server says they are in. `pressed` is how many times
  // they have pressed since then. Small differences in time are not worth a jump.
  seize(struggle: Struggle, r: Plight | undefined, victim: Position, pressed = 0) {
    const near = (a: number, b: number) => Math.abs(a - b) < .25 ? a : b, s = struggle;
    const lost = r?.lost;
    const eagle = lost ? this.#eagles.get(String(lost.eagle)) : undefined;
    if (!lost) s.lost = undefined;
    else {
      s.attacker = undefined;
      s.recoil = 0;
      if (s.lost) s.lost.elapsed = near(s.lost.elapsed, lost.elapsed);
      else s.lost = { by: lost.by, elapsed: lost.elapsed, raptor: eagle };
      const { flight } = lost;
      if (flight) {
        s.lost.flight ??= new Snatch(eagle ?? new Eagle(), victim, 0);
        s.lost.flight.follow(flight);
      }
      if (eagle && flight?.phase !== "gone" && flight?.phase !== "fall") this.#clutch(eagle, victim, "player");
    }
    if (!r?.by) {
      s.attacker = undefined;
      return;
    }
    const a = r.by.eagle !== undefined ? this.#eagles.get(String(r.by.eagle)) : this.#crowd.get(String(r.by.other));
    // It has only just arrived, and is yet to be shown.
    if (!a) return;
    if (a instanceof Eagle) this.#clutch(a, victim, "player");
    const { elapsed, remaining, pried, helper, recoil, from } = r, fresh = s.attacker !== a;
    if (fresh) s.recoil = s.impact = 0;
    if (pried > s.pried || r.presses > s.presses) s.impact = 1;
    Object.assign(s, { attacker: a, presses: r.presses + pressed, pried, helper, from,
      elapsed: fresh ? elapsed : near(s.elapsed, elapsed), remaining: fresh ? remaining : near(s.remaining, remaining) });
    if (recoil && !s.recoil) s.recoil = recoil;
  }
  // Someone being carried off, relative to where they stood.
  carry(struggle: Struggle, offset: readonly number[] | undefined) {
    const { lost } = struggle;
    if (!lost?.flight) return;
    lost.flight.elapsed = lost.elapsed;
    if (offset) lost.flight.offset.fromArray(offset);
  }
}
