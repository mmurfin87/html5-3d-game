import { Vector3 } from "three";
import { perform, type Body, type Command } from "./commands.ts";
import type { WorldEvent } from "./events.ts";
import type { Live } from "./live.ts";
import type { Player } from "./player.ts";
import { amend, type ToBrowser } from "./protocol.ts";
import { restore, type PlayerRecord, type Save, type VehicleRecord } from "./records.ts";
import { dug, parked, walk, type Rider } from "./riders.ts";
import { decode } from "./saves.ts";
import { fitsFloor, Walker } from "./ship.ts";
import type { Voyage } from "./voyage.ts";
import type { World } from "./world.ts";

// Keeps a copy of a server's world up to date, instead of running one here. The
// copy is shown slightly in the past, so that everything moves smoothly between
// the server's messages. Only this browser's own player is in the present: they
// walk at once, and the server's word on where they are corrects them.

type State = Omit<Save, "savedAt"> & { live: Live };
type Tick = Extract<ToBrowser, { t: "tick" }>;
// Where things are, by name. Everything here is drawn part way between messages.
type Poses = Record<string, readonly number[]>;
type Update = { at: number; change: Tick["change"]; events: WorldEvent[]; poses: Poses };
// What this player asked their legs to do in one tick.
type Step = { tick: number; x: number; z: number; run: boolean; held: boolean; effort: number; sheltered: boolean };

const behind = 0.1; // Seconds.
const backlog = 40; // Messages to keep while nothing is being drawn.
const repeat = 30; // Ticks before saying again what has not changed.
const leap = 3; // Anything that went this far since the last message did not walk there.
// These are felt here first. The server hears them too, and has the last word.
const mine = new Set<Command["do"]>(["move", "aim", "attend", "draw"]);
const drive = ["distance", "lateral", "longitudinal", "yaw", "trailerAngle", "odometer", "speed", "stairLift", "extension"] as const;

function posesOf({ world: { weather }, vehicles, players, live }: State): Poses {
  const poses: Poses = { sky: [weather.climateTime, weather.elapsed] };
  for (const [i, { id, journey, dogs, flock, crew }] of vehicles.entries()) {
    const { doors, aims, pets } = live.vehicles[i];
    poses[id] = drive.map((k) => journey[k]);
    poses[id + " doors"] = doors.map((d) => d.open);
    aims.forEach((aim, n) => { poses[`${id} gun ${n}`] = aim; });
    poses[id + " times"] = [dogs?.time ?? 0, crew?.time ?? 0, flock?.elapsed ?? 0];
    dogs?.dogs.forEach(({ x, z }, n) => { poses[`${id} pet ${n}`] = [x, z, pets[n].facing]; });
    crew?.members.forEach(({ name, x, z }) => { poses[`${id} ${name}`] = [x, z]; });
    flock?.birds.forEach(({ x, z }, n) => { poses[`${id} bird ${n}`] = [x, z]; });
  }
  players.forEach(({ id, at, route }) => { poses[id] = [at.x, at.z, route?.progress ?? 0]; });
  live.players.forEach(({ id, look }) => { poses[id + " look"] = [look.yaw, look.pitch]; });
  return poses;
}
function between(from: readonly number[] | undefined, to: readonly number[] | undefined, t: number) {
  if (!from) return to;
  if (!to || to.length !== from.length) return from;
  return from.map((a, i) => Math.abs(to[i] - a) > leap ? a : a + (to[i] - a) * t);
}
const never = (time: number | null) => time ?? -Infinity;
// Copy these, clearing whatever is missing.
function set<T extends object>(to: T, from: { [K in keyof T]?: unknown }, keys: readonly (keyof T)[]) {
  for (const key of keys) to[key] = from[key] as T[keyof T];
}

export type Link = { send(text: string): void };
type Settings = {
  readonly world: World;
  readonly body: () => Body; // This player, for the commands that are felt at once.
  readonly voyage: Voyage; // What they are aboard.
  readonly rider: Rider;
  readonly link: Link;
  // The vehicle has just been given a new layout.
  readonly rebuilt: () => void;
};

export class Mirror {
  readonly #to: Settings;
  readonly #me: Player;
  #newest!: State; // As the last message left it.
  #shown!: State; // As drawn.
  #poses!: Poses;
  #queue: Update[] = [];
  #now = 0; // The server's time, as drawn.
  #at = 0; // Of `#shown`.
  #tick = 0;
  #sent = 0; // Commands so far.
  #told = new Map<number, number>(); // The tick each was sent in.
  #steps: Step[] = [];
  #move = "";
  #held = 0; // Ticks since the last "move".
  #drew = 0; // The last "draw".
  constructor(to: Settings, state: unknown) {
    this.#to = to;
    this.#me = to.rider.player;
    this.welcome(state);
  }
  // The server has let this browser in, for the first time or again.
  welcome(state: unknown) {
    const { world, voyage: { surroundings, craft: { structure } }, rebuilt } = this.#to, before = JSON.stringify(structure.plan);
    const save = decode(JSON.stringify({ ...state as State, savedAt: 0 }));
    this.#newest = structuredClone(state) as State;
    this.#shown = structuredClone(state) as State;
    this.#poses = posesOf(this.#shown);
    this.#queue = [];
    this.#steps = [];
    this.#told.clear();
    this.#sent = this.#drew = this.#now = this.#at = 0;
    this.#move = "";
    restore(world, save, surroundings);
    if (JSON.stringify(structure.plan) !== before) rebuilt();
    this.#sync();
    this.#settle();
    // It takes everyone who arrives to be looking at the game.
    const { attention } = this.#me.controls;
    if (attention !== "ship") this.send({ do: "attend", to: attention });
  }

  receive({ at, done, since, change, events }: Tick) {
    this.#newest = amend(this.#newest, structuredClone(change)) as State;
    this.#queue.push({ at, change, events, poses: posesOf(this.#newest) });
    // Nobody is looking. Keep up with where things are, and let the rest pass.
    if (this.#queue.length > backlog) {
      this.#adopt(this.#queue.shift()!);
    }
    this.#settle(done);
    this.#correct(done, since);
  }
  // Pass on a command. What follows from it comes back from the server.
  send(command: Command) {
    if (mine.has(command.do)) perform(this.#to.body(), command);
    if (command.do === "trigger") this.#me.controls.trigger = command.held;
    if (command.do === "move") {
      const text = JSON.stringify(command);
      if (text === this.#move && ++this.#held < repeat) return;
      this.#move = text;
      this.#held = 0;
    }
    this.#told.set(++this.#sent, this.#tick);
    if (command.do === "draw") this.#drew = this.#sent;
    this.#to.link.send(JSON.stringify({ t: "do", n: this.#sent, command }));
  }

  // One tick here. Returns what has happened since the last.
  step(dt: number) {
    const { world: { voyages, band }, voyage, rider } = this.#to, { journey, surroundings } = voyage;
    const { distance } = journey, events = this.play(dt), { weather } = this.#to.world;
    band.time += dt;
    for (const v of voyages) {
      v.travel = v === voyage && Math.abs(journey.distance - distance) < leap ? journey.distance - distance : 0;
      v.finish(dt, weather);
      v.battery.coast(dt);
      // The Crows overhead are only for show.
      v.outdoors.flock.step(dt, [], undefined, { funnel: weather.local.funnel, distance: v.journey.distance });
      for (const r of v.arsenal.rounds) {
        r.age += dt;
        if (r.spent) continue;
        r.v.y -= 12 * dt;
        r.p.addScaledVector(r.v, dt);
      }
    }
    // Then walk, as the server will when it hears.
    const { surface, gust } = weather.local, { move } = this.#me.controls, still = !!dug(rider) || !!rider.walker.vehicle.seats.seat(this.#me.id);
    this.#steps.push({ tick: this.#tick++, ...move, ...(still ? { x: 0, z: 0 } : {}), sheltered: still });
    if (this.#steps.length > 300) this.#steps.shift();
    this.#hold();
    walk([rider], voyage.craft, journey, dt, { east: surface.east * gust, forward: surface.forward * gust }, surroundings.tracks);
    this.#hold();
    return events;
  }
  #open: readonly number[] = []; // How far the server says each door is.

  // Bring what is drawn forward by this many seconds. The world may be paused,
  // and still change.
  play(dt: number) {
    const events: WorldEvent[] = [], newest = this.#queue.at(-1);
    if (newest) {
      const drift = newest.at - behind - this.#now;
      this.#now = Math.abs(drift) > 0.5 ? newest.at - behind : this.#now + dt + drift * Math.min(1, dt * 2);
    }
    let changed = false;
    while (this.#queue.length && this.#queue[0].at <= this.#now) {
      const next = this.#queue.shift()!;
      events.push(...next.events);
      this.#adopt(next);
      changed = true;
    }
    if (changed || this.#stale) this.#sync();
    this.#stale = false;
    const next = this.#queue[0];
    this.#place(next?.poses ?? this.#poses, next ? Math.max(0, Math.min(1, (this.#now - this.#at) / (next.at - this.#at || 1))) : 0);
    for (const e of events) if (e.is === "fired") this.#to.voyage.battery.echo(e.gun, e.barrel);
    return events;
  }
  #stale = false;
  #adopt({ at, change, poses }: Update) {
    this.#shown = amend(this.#shown, change) as State;
    this.#poses = poses;
    this.#at = at;
    this.#stale = true;
  }

  // Put everything that is not a matter of degree where the server has it.
  #sync() {
    const { world } = this.#to, { world: past, vehicles, players, live } = this.#shown, { clock, weather, band } = world;
    Object.assign(clock, past.clock);
    world.fast = past.fast;
    world.keepsRunning = past.keepsRunning;
    Object.assign(weather, past.weather);
    band.time = live.band.time;
    band.event = live.band.event;
    vehicles.forEach((r, i) => {
      const voyage = world.voyages.find((v) => v.id === r.id);
      if (voyage) this.#vehicle(voyage, r, live.vehicles[i]);
    });
    for (const r of players) this.#player(r, live.players.find((p) => p.id === r.id)!);
    world.refresh();
  }
  #layouts = new WeakMap<Voyage, string>();
  #vehicle(voyage: Voyage, r: VehicleRecord, l: Live["vehicles"][number]) {
    const { craft: { structure, snow, doors, consoles }, journey: j, battery, arsenal, household } = voyage;
    const layout = JSON.stringify(r.layout), before = this.#layouts.get(voyage) ?? JSON.stringify(structure.plan);
    this.#layouts.set(voyage, layout);
    if (layout !== before) {
      voyage.install({ ...r.layout });
      if (voyage === this.#to.voyage) this.#to.rebuilt();
    }
    Object.assign(j, r.journey);
    j.headlights = r.headlights;
    j.passing = l.journey;
    if (snow.deposits !== r.snow) snow.restore(r.snow);
    doors.auto = r.doors.auto;
    l.doors.forEach((door, i) => { if (doors.leaves[i]) set(doors.leaves[i], door, ["mode", "manualOpen", "secured", "ajar"]); });
    consoles.channel = r.channel;
    Object.assign(consoles.radar, r.screens!.radar);
    Object.assign(consoles.mount, r.screens!.camera);
    consoles.siren.acknowledged = l.silenced;
    const { monitors } = consoles;
    set(monitors, l.monitors, ["time", "alerts", "latest", "warning"]);
    // This copy's own clock moves them on in between, which must not show in what the server has.
    if (monitors.latest) monitors.latest = { ...monitors.latest };
    monitors.units.forEach((unit, i) => Object.assign(unit, r.screens!.monitors[i], l.monitors.units[i]));
    for (const { index, weapon } of battery.stations) {
      const { cans, heat, overheated } = r.guns![index];
      Object.assign(weapon, { heat, overheated });
      cans.forEach((can, i) => Object.assign(weapon.cans[i], can));
    }
    arsenal.rounds.splice(0, Infinity, ...l.rounds.map((round) =>
      ({ ...round, p: new Vector3().copy(round.p), v: new Vector3().copy(round.v) })));
    this.#residents(household, r, l);
  }
  #residents({ henhouse, pack, crew, voices }: Voyage["household"], { dogs, flock, crew: people }: VehicleRecord, l: Live["vehicles"][number]) {
    voices.now = l.speech;
    if (people) {
      crew.holdFire = people.holdFire;
      crew.members.forEach((m, i) => {
        const past = people.members.find((p) => p.name === m.name), task = l.crew.find((t) => t.name === m.name);
        if (past) Object.assign(m, past);
        if (task) set(crew.tasks[i], task, ["job", "waypoint", "moving", "arrived", "paused", "facing", "choices"]);
      });
    }
    if (dogs) {
      pack.day = dogs.day;
      pack.dogs.forEach((d, i) => {
        const past = dogs.dogs[i], task = l.pets[i], t = pack.tasks[i];
        if (!past || !task) return;
        Object.assign(d, past);
        set(t, task, ["action", "target", "pet", "moving", "waiting", "defending", "shelter", "waypoint", "delight", "display",
          "displayUntil", "rival", "challenger", "shakeSnow", "shakeWater", "noticed", "arrived", "choices"]);
        t.weather.reaction = task.reaction;
        // They look out over the pen from particular places, known by identity.
        const { goal } = task;
        t.goal = goal && ([...pack.watch.keys()].find((p) => p.deck === goal.deck && p.x === goal.x && p.z === goal.z) ?? goal);
        t.age = dogs.time - task.began;
        t.climbedAt = task.climbedAt;
        for (const key of ["shakeStart", "lastBite", "lastBark", "lastPet"] as const) t[key] = never(task[key]);
      });
    }
    if (flock) {
      const { birds } = henhouse.flock;
      Object.assign(henhouse.flock, flock, { birds });
      birds.length = Math.min(birds.length, flock.birds.length);
      flock.birds.forEach((b, i) => { birds[i] = Object.assign(birds[i] ?? {}, b); });
      henhouse.roosting = l.birds.roosting;
      henhouse.crowUntil = l.birds.crowUntil;
      henhouse.pets.clear();
      for (const [id, pet] of l.birds.pets) henhouse.pets.set(id, pet);
      henhouse.reactions.forEach((r, i) => { r.reaction = l.birds.reactions[i] ?? undefined; });
    }
  }
  #player(r: PlayerRecord, { move, look, attention, hands }: Live["players"][number]) {
    const { world, voyage: here } = this.#to, voyage = world.voyages.find((v) => v.id === r.vehicle) ?? here;
    const player = world.players.find((p) => p.id === r.id) ?? world.join(r.name, r.id);
    player.name = r.name;
    player.home = r.home;
    player.away = !!r.away;
    player.bed = r.bed;
    if (r.ammo) player.loadout.ammo = { ...r.ammo };
    const { drawn: _, ...busy } = hands;
    player.loadout.loadingFor = undefined;
    Object.assign(player.loadout, busy);
    if (player === this.#me) return;
    player.loadout.drawn = hands.drawn;
    Object.assign(player.controls, { move: { ...move }, look: { ...look }, attention });
    let rider = world.voyages.flatMap((v) => [...v.riders, ...v.resting]).find((x) => x.player === player);
    if (!rider || rider.walker.vehicle !== voyage.craft) {
      rider = voyage.board(player, new Walker({ ...r.at }, voyage.craft));
      voyage.riders.pop();
    }
    for (const { riders, resting } of world.voyages) for (const list of [riders, resting]) {
      const i = list.findIndex((x) => x.player === player);
      if (i >= 0 && list[i] !== rider) list.splice(i, 1);
      else if (i >= 0 && list !== (r.away ? voyage.resting : voyage.riders)) list.splice(i, 1);
    }
    const list = r.away ? voyage.resting : voyage.riders;
    if (!list.includes(rider)) list.push(rider);
    const { walker } = rider;
    Object.assign(walker.p, r.at);
    walker.route = r.route ? { ...r.route } : undefined;
    walker.trailerAngle = voyage.journey.trailerAngle;
    walker.arrive(r.afoot?.storey, r.afoot?.raised);
  }
  // Move everything that slides from one place to the next this far along.
  #place(next: Poses, t: number) {
    const { world, voyage: here } = this.#to, { clock: _, weather } = world, now = this.#poses;
    const at = (name: string) => between(now[name], next[name], t);
    const put = (thing: { x: number; z: number } | undefined, name: string) => {
      const p = thing && at(name);
      if (p) [thing.x, thing.z] = p;
      return p;
    };
    // Facing goes the short way round.
    const turn = (name: string, i: number) => {
      const from = now[name]?.[i] ?? 0, to = next[name]?.[i] ?? from;
      return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t;
    };
    [weather.climateTime, weather.elapsed] = at("sky")!;
    for (const { id, craft: { seats }, journey, battery, household: { crew, pack, henhouse: { flock } }, riders } of world.voyages) {
      const pose = at(id);
      if (!pose) continue;
      drive.forEach((k, i) => { journey[k] = pose[i]; });
      journey.yaw = turn(id, drive.indexOf("yaw"));
      if (id === here.id) this.#open = at(id + " doors")!;
      for (const { aim, index, seat } of battery.stations) {
        // Their own gun answers to this player at once.
        if (seats.occupant(seat) === this.#me.id) continue;
        aim.y = turn(`${id} gun ${index}`, 0);
        aim.x = turn(`${id} gun ${index}`, 1);
      }
      [pack.time, crew.time, flock.elapsed] = at(id + " times")!;
      pack.dogs.forEach((d, i) => { if (put(d, `${id} pet ${i}`)) pack.tasks[i].facing = turn(`${id} pet ${i}`, 2); });
      for (const m of crew.members) put(m, `${id} ${m.name}`);
      flock.birds.forEach((b, i) => { put(b, `${id} bird ${i}`); });
      for (const { player, walker } of riders) {
        if (player === this.#me) continue;
        const p = put(walker.p, player.id);
        if (walker.route && p && next[player.id]?.[2]) walker.route.progress = p[2];
        player.controls.look = { ...player.controls.look, yaw: turn(player.id + " look", 0), pitch: turn(player.id + " look", 1) };
      }
    }
  }
  // Someone else may be holding a door open.
  #hold() {
    const { doors } = this.#to.voyage.craft;
    if (this.#open.length === doors.leaves.length) doors.leaves.forEach((d, i) => { d.open = Math.max(d.open, this.#open[i]); });
  }

  // What this player needs to know as soon as it is known: who is in which seat,
  // and what they are holding.
  #settle(done = 0) {
    const { world } = this.#to, { live } = this.#newest;
    for (const { id, seats } of live.vehicles) {
      const voyage = world.voyages.find((v) => v.id === id);
      if (voyage) voyage.craft.seats.taking = seats;
    }
    if (done >= this.#drew) this.#me.loadout.drawn = live.players.find((p) => p.id === this.#me.id)?.hands.drawn;
  }
  // The server says where this player was once it had heard `done`. Work out where
  // that puts them by now, and go there: gently if it is close.
  #correct(done: number, since: number) {
    const { voyage: { craft, journey, ground }, rider: { walker } } = this.#to, { weather: { local: { surface, gust } } } = this.#to.world;
    const r = this.#newest.players.find((p) => p.id === this.#me.id), sent = this.#told.get(done);
    if (!r || sent === undefined) return;
    for (const n of this.#told.keys()) if (n < done) this.#told.delete(n);
    const seated = !!craft.seats.seat(this.#me.id);
    this.#steps = this.#steps.filter((s) => s.tick >= sent + since);
    const now = new Walker({ ...r.at }, craft);
    now.ground = ground;
    now.trailerAngle = journey.trailerAngle;
    now.route = r.route ? structuredClone(r.route) : undefined;
    Object.assign(now, { stamina: r.stamina, exhausted: r.exhausted, recoveryDelay: r.recoveryDelay });
    now.arrive(r.afoot?.storey, r.afoot?.raised);
    const stopped = parked(craft, journey), wind = { east: surface.east * gust, forward: surface.forward * gust };
    if (!seated) for (const { x, z, run, held, effort, sheltered } of this.#steps) {
      now.held = held;
      now.effort = effort;
      now.step(x, z, 1 / 60, stopped, run, sheltered ? undefined : wind, craft.snow.deposits);
    }
    Object.assign(walker, { stamina: now.stamina, exhausted: now.exhausted, recoveryDelay: now.recoveryDelay });
    const { p } = walker, off = Math.hypot(now.p.x - p.x, now.p.z - p.z), level = now.p.deck === p.deck && !now.route === !walker.route;
    if (level && off < .02) return;
    if (level && !now.route && off < .5) {
      const x = p.x + (now.p.x - p.x) * .2, z = p.z + (now.p.z - p.z) * .2;
      if (fitsFloor({ deck: p.deck, x, z }, craft.structure.plan, walker.trailerAngle)) {
        Object.assign(p, { x, z });
        return;
      }
    }
    Object.assign(p, now.p);
    walker.route = now.route;
    walker.footing = now.footing;
  }
}
