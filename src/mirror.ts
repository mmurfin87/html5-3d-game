import { Vector3 } from "three";
import { handheld } from "./arsenal.ts";
import { perform, type Body, type Command } from "./commands.ts";
import { forDevelopers } from "./developer.ts";
import { devices } from "./devices.ts";
import { enemyKinds } from "./enemySettings.ts";
import type { WorldEvent } from "./events.ts";
import type { Live } from "./live.ts";
import { Haunting, lie, posesOf as creatures, unpack } from "./menace.ts";
import { Follower } from "./march.ts";
import type { Player } from "./player.ts";
import { amend, compare, type Change, type ToBrowser } from "./protocol.ts";
import { restore, type PlayerRecord, type Save, type VehicleRecord } from "./records.ts";
import { dug, parked, walk, type Rider } from "./riders.ts";
import { adoptRoute, slide } from "./route.ts";
import { horizontalScale } from "./worldScale.ts";
import { decode } from "./saves.ts";
import { fitsFloor, Walker } from "./ship.ts";
import { SnowListener } from "./snowNews.ts";
import type { Seat } from "./seats.ts";
import type { Voyage } from "./voyage.ts";
import { Loadout, Weapon, type Source } from "./weapons.ts";
import type { World } from "./world.ts";

// Keeps a copy of a server's world up to date, instead of running one here. The
// copy is shown slightly in the past, so that everything moves smoothly between
// the server's messages. Only this browser's own player is in the present: they
// walk, shoot, sit down and work the controls at once. The server hears of it at the
// same time, and its word on what came of it corrects them.

type State = Omit<Save, "savedAt"> & { live: Live };
type Tick = Extract<ToBrowser, { t: "tick" }>;
// Where things are, by name. Everything here is drawn part way between messages.
type Poses = Record<string, readonly number[]>;
type Update = { at: number; done: number; change: Tick["change"]; events: WorldEvent[]; poses: Poses; snow?: Tick["snow"] };
// What this player asked their legs to do in one tick.
type Step = { tick: number; x: number; z: number; run: boolean; held: boolean; effort: number; sheltered: boolean;
  // What they were doing with their hands, and which gun they were on.
  gun?: number; trigger: boolean; from?: Source; acts: Act[] };
// Something they did with a weapon, by the number of the command, and what it used.
type Act = { n: number; command: Command; from?: Source };
// A change to the controls that the server may not have made yet.
type Hope = { n: number; change: Change };
type Blast = WorldEvent & { is: "blast" };

const behind = 0.1; // Seconds.
const backlog = 40; // Messages to keep while nothing is being drawn.
const repeat = 30; // Ticks before saying again what has not changed.
const leap = 3; // Anything that went this far since the last message did not walk there.
// These only happen on the server: everyone aboard has a part in them, or they take
// long to work out. Everything else happens here first.
const theirs = new Set<Command["do"]>(["layout", "destination", "resist", "pull", "pet", "talk", "call", "holdFire", "enemies", "power", "push", "carry", "emplace"]);
// These change nothing but the player and what they hold.
const personal = new Set<Command["do"]>(["move", "aim", "attend", "draw", "trigger", "launch", "reload"]);
const drive = ["distance", "lateral", "longitudinal", "yaw", "trailerAngle", "odometer", "speed", "stairLift", "extension"] as const;

// Which road those are measured along. A vehicle on a map goes from one to the next.
const road = ["street", "airportRoad", "turnStart", "spurOrigin", "reversed"] as const;

function posesOf({ world: { weather }, vehicles, players, live }: State, follower: Follower, mapped: boolean): Poses {
  const poses: Poses = { sky: [weather.climateTime, weather.elapsed] };
  for (const [i, { id, journey, dogs, flock, crew }] of vehicles.entries()) {
    const { doors, aims, pets, menace } = live.vehicles[i];
    poses[id] = drive.map((k) => journey[k]);
    poses[id + " road"] = road.map((k) => Number(journey[k]));
    poses[id + " doors"] = doors.map((d) => d.open);
    creatures(id, menace, poses, lie(journey, mapped), follower);
    aims.forEach((aim, n) => { poses[`${id} gun ${n}`] = aim; });
    poses[id + " times"] = [dogs?.time ?? 0, crew?.time ?? 0, flock?.elapsed ?? 0, menace.now];
    dogs?.dogs.forEach(({ x, z }, n) => { poses[`${id} pet ${n}`] = [x, z, pets[n].facing]; });
    crew?.members.forEach(({ name, x, z }) => { poses[`${id} ${name}`] = [x, z]; });
    flock?.birds.forEach(({ x, z }, n) => { poses[`${id} bird ${n}`] = [x, z]; });
  }
  players.forEach(({ id, at, route }) => { poses[id] = [at.x, at.z, route?.progress ?? 0]; });
  live.players.forEach(({ id, look }) => { poses[id + " look"] = [look.yaw, look.pitch]; });
  for (const { id, plight } of live.players) if (plight?.lost?.flight) poses[id + " flight"] = unpack(plight.lost.flight.offset);
  // The doors of buildings that make their own electricity.
  for (const [site, { doors }] of Object.entries(live.supplies ?? {})) poses["doors " + site] = doors.map(([open]) => open);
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

// The parts of the world that the controls set. A change to a copy of these can be
// made again to the real ones.
function controls({ fast }: World, { journey, craft: { doors, consoles: { channel, radar, mount, siren, monitors } }, household: { crew } }: Voyage) {
  return structuredClone({
    world: { fast },
    journey: { ...journey, headlights: journey.headlights, passing: journey.passing },
    doors: { auto: doors.auto },
    leaves: doors.leaves.map(({ mode, manualOpen, secured, ajar }) => ({ mode, manualOpen, secured, ajar })),
    consoles: { channel }, radar, mount: { ...mount }, siren: { acknowledged: siren.acknowledged },
    units: monitors.units, crew: { holdFire: crew.holdFire },
  });
}
function adjust(world: World, { journey, craft: { doors, consoles }, household: { crew } }: Voyage, change: Change) {
  const { radar, mount, siren, monitors: { units } } = consoles;
  amend({ world, journey, doors, leaves: doors.leaves, consoles, radar, mount, siren, units, crew }, structuredClone(change));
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
  get #mapped() { return this.#to.voyage.surroundings.mapped; }
  readonly #me: Player;
  #newest!: State; // As the last message left it.
  #shown!: State; // As drawn.
  #poses!: Poses;
  #queue: Update[] = [];
  #follower!: Follower;
  #snow: SnowListener[] = [];
  #calm = 0; // Ticks since this player last disturbed the snow.
  #now = 0; // The server's time, as drawn.
  #at = 0; // Of `#shown`.
  #tick = 0;
  #sent = 0; // Commands so far.
  #told = new Map<number, number>(); // The tick each was sent in.
  #steps: Step[] = [];
  #move = "";
  #held = 0; // Ticks since the last "move".
  #drew = 0; // The last "draw".
  #reached = 0; // The last command that `#shown` includes.
  #hopes: Hope[] = [];
  #acts: Act[] = []; // Since the last tick.
  #seat?: { n: number; to?: Seat }; // Where they last sat down or got up to.
  #closing = new Map<Voyage["craft"]["doors"]["leaves"][number], { n: number; until: number }>(); // Doors they are shutting.
  #presses: number[] = []; // Commands to fight something off that the server may not have heard.
  #free?: { from: object; n: number }; // What they threw off here, and with which command.
  readonly #haunts = new Map<Voyage, Haunting>();
  #blasts: { blast: Blast; until: number }[] = []; // Shown before the server told of them.
  constructor(to: Settings, state: unknown) {
    this.#to = to;
    this.#me = to.rider.player;
    to.voyage.arsenal.disarm();
    this.welcome(state);
  }
  // The server has let this browser in, for the first time or again.
  welcome(state: unknown) {
    const { world, voyage: { surroundings, craft: { structure } }, rebuilt } = this.#to, before = JSON.stringify(structure.plan);
    const copy = structuredClone(state) as State;
    const save = decode(JSON.stringify({ ...copy, savedAt: 0 }));
    this.#newest = structuredClone(state) as State;
    // The snow has its own way here.
    for (const v of this.#newest.vehicles) v.snow = [];
    this.#shown = structuredClone(this.#newest);
    this.#follower = new Follower();
    this.#poses = posesOf(this.#shown, this.#follower, this.#mapped);
    this.#queue = [];
    this.#steps = [];
    this.#told.clear();
    this.#forget();
    this.#acts = [];
    this.#blasts = [];
    this.#presses = [];
    this.#free = undefined;
    this.#seat = undefined;
    this.#sent = this.#drew = this.#reached = this.#now = this.#at = 0;
    this.#move = "";
    restore(world, save, surroundings);
    this.#snow = this.#newest.vehicles.map(({ id }) => new SnowListener(world.voyages.find((v) => v.id === id)!.craft.snow.deposits));
    if (JSON.stringify(structure.plan) !== before) rebuilt();
    this.#sync();
    this.#settle();
    this.#rearm();
    // It takes everyone who arrives to be looking at the game.
    const { attention } = this.#me.controls;
    if (attention !== "ship") this.send({ do: "attend", to: attention });
  }

  receive({ at, done, since, change, events, snow }: Tick) {
    this.#newest = amend(this.#newest, structuredClone(change)) as State;
    this.#queue.push({ at, done, change, events, snow, poses: posesOf(this.#newest, this.#follower, this.#mapped) });
    // Nobody is looking. Keep up with where things are, and let the rest pass.
    if (this.#queue.length > backlog) {
      this.#adopt(this.#queue.shift()!);
    }
    this.#settle(done);
    this.#correct(done, since);
  }
  // Do something here, and pass it on. The server's word on it comes back later.
  send(command: Command) {
    const { voyage: { arsenal, household: { crew } } } = this.#to, n = this.#sent + 1;
    if (command.do === "trigger" || command.do === "launch" || command.do === "reload")
      this.#acts.push({ n, command, from: arsenal.supply(this.#me) });
    if (command.do === "resist") this.#resist(n);
    if (personal.has(command.do)) perform(this.#to.body(), command);
    else if (command.do === "holdFire") this.#expect(n, () => { crew.holdFire = command.on; });
    // What a developer does only happens on the server too.
    else if (!theirs.has(command.do) && !forDevelopers(command)) this.#expect(n, () => perform(this.#to.body(), command));
    if (command.do === "door" || command.do === "doors") this.#close(n);
    if (command.do === "move") {
      const text = JSON.stringify(command);
      if (text === this.#move && ++this.#held < repeat) return;
      this.#move = text;
      this.#held = 0;
    }
    this.#told.set(++this.#sent, this.#tick);
    if (command.do === "draw") this.#drew = this.#sent;
    this.#to.link.send(JSON.stringify({ t: "do", n: this.#sent, at: Math.round(this.#now * 1e3) / 1e3, command }));
  }

  // How many commands this player has given, and whether what is shown includes
  // them up to the one with this number.
  get sent() { return this.#sent; }
  shows(n: number) { return this.#reached >= n; }

  // Each press counts at once.
  #resist(n: number) {
    const { struggle } = this.#me;
    if (!struggle.active || struggle.recoil) return;
    struggle.press();
    this.#presses.push(n);
    if (struggle.recoil) this.#free = { from: struggle.attacker!, n };
  }
  // Work the controls, and keep them that way until the server has heard.
  #expect(n: number, act: () => void) {
    const { world, voyage, voyage: { craft: { seats } } } = this.#to, { id } = this.#me;
    const before = controls(world, voyage), seat = seats.seat(id);
    act();
    const change = compare(before, controls(world, voyage)), to = seats.seat(id);
    if (change) this.#hopes.push({ n, change });
    if (to !== seat) this.#seat = { n, to };
  }
  #forget() {
    this.#hopes = [];
    this.#closing.clear();
  }
  #close(n: number) {
    for (const d of this.#to.voyage.craft.doors.leaves)
      if (d.open && !d.hold && !d.manualOpen) this.#closing.set(d, { n, until: this.#tick + 120 });
      else this.#closing.delete(d);
  }

  // One tick here. Returns what has happened since the last.
  step(dt: number) {
    const { world: { voyages, band }, voyage, rider } = this.#to, { journey, surroundings } = voyage;
    const { distance } = journey, events = this.play(dt), { world } = this.#to, { weather } = world;
    const me = this.#me, station = voyage.battery.held(me), { trigger } = me.controls, from = voyage.arsenal.supply(me);
    band.time += dt;
    for (const v of voyages) {
      v.travel = v === voyage && Math.abs(journey.distance - distance) < leap ? journey.distance - distance : 0;
      v.finish(dt, weather);
      if (v === voyage) v.battery.coast(dt, station, trigger);
      else v.battery.coast(dt);
      // The Crows overhead are only for show.
      v.outdoors.flock.wander(dt, { funnel: weather.local.funnel, distance: v.journey.distance });
      if (v === voyage) v.arsenal.handle(rider, dt);
      v.arsenal.fly(dt, v.travel, me.id);
    }
    for (const { struggle } of world.players) struggle.coast(dt);
    // Then walk, as the server will when it hears.
    const { surface, gust } = weather.local, { move } = this.#me.controls, still = !!dug(rider) || me.struggle.helpless || !!rider.walker.vehicle.seats.seat(this.#me.id);
    this.#steps.push({ tick: this.#tick++, ...move, ...(still ? { x: 0, z: 0 } : {}), sheltered: still,
      gun: station?.index, trigger, from, acts: this.#acts });
    this.#acts = [];
    if (this.#steps.length > 300) this.#steps.shift();
    this.#calm = move.x || move.z || move.dig ? 0 : this.#calm + 1;
    // By now the server has told of any tracks they made.
    if (this.#calm % 60 === 45) for (const snow of this.#snow) snow.mend();
    this.#hold();
    walk([rider], voyage.craft, journey, dt, { east: surface.east * gust, forward: surface.forward * gust }, surroundings.tracks);
    this.#hold();
    // Of all that happens here first, only their own shots are not on the screen yet.
    for (const e of world.take()) {
      if (e.is !== "fired" && e.is !== "shot" && e.is !== "blast") continue;
      if (e.is === "blast") this.#blasts.push({ blast: e, until: this.#tick + 180 });
      events.push(e);
    }
    this.#blasts = this.#blasts.filter((b) => b.until > this.#tick);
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
      const next = this.#queue.shift()!, before = this.#gun();
      this.#adopt(next);
      const guns = [before, this.#gun(), this.#to.voyage.battery.held(this.#me)?.index];
      events.push(...next.events.filter((e) => !this.#seen(e, guns)));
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
  // The gun the server had this player on.
  #gun() {
    const seat = this.#shown.live.vehicles.find((v) => v.id === this.#to.voyage.id)?.seats.find(([who]) => who === this.#me.id)?.[1];
    return seat?.startsWith("gun:") ? Number(seat.slice(4)) : undefined;
  }
  // Whether this was shown here when this player did it.
  #seen(e: WorldEvent, guns: readonly (number | undefined)[]) {
    if (e.is === "fired") return guns.includes(e.gun);
    if (e.is === "shot") return e.who === this.#me.id;
    if (e.is !== "blast") return false;
    const i = this.#blasts.findIndex(({ blast: { by, at } }) => by === e.by && Math.hypot(at.x - e.at.x, at.y - e.at.y, at.z - e.at.z) < 3);
    if (i >= 0) this.#blasts.splice(i, 1);
    return i >= 0;
  }
  #adopt({ at, done, change, poses, snow }: Update) {
    snow?.forEach((news, i) => { if (news) this.#snow[i].hear(news); });
    this.#reached = done;
    this.#hopes = this.#hopes.filter((h) => h.n > done);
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
    world.climateRate = live.climateRate;
    world.supplies.restore(live.supplies);
    Object.assign(weather, past.weather);
    band.time = live.band.time;
    band.event = live.band.event;
    vehicles.forEach((r, i) => {
      const voyage = world.voyages.find((v) => v.id === r.id);
      if (voyage) this.#vehicle(voyage, r, live.vehicles[i]);
    });
    for (const r of players) this.#player(r, live.players.find((p) => p.id === r.id)!);
    this.#grip();
    for (const { change } of this.#hopes) adjust(world, this.#to.voyage, change);
    world.refresh();
  }
  #layouts = new WeakMap<Voyage, string>();
  #vehicle(voyage: Voyage, r: VehicleRecord, l: Live["vehicles"][number]) {
    const { craft: { structure, doors, consoles }, journey: j, battery, arsenal, household, outdoors } = voyage;
    const layout = JSON.stringify(r.layout), before = this.#layouts.get(voyage) ?? JSON.stringify(structure.plan);
    this.#layouts.set(voyage, layout);
    if (layout !== before) {
      voyage.install({ ...r.layout });
      if (voyage === this.#to.voyage) {
        this.#forget();
        this.#to.rebuilt();
      }
    }
    // A copy, so that what happens here first is not taken for the server's word.
    Object.assign(j, structuredClone(r.journey));
    j.headlights = r.headlights;
    j.passing = l.journey;
    adoptRoute(j, l.route);
    for (const d of devices) j.healthy[d] = !l.faults.includes(d);
    if (j.infinitePower !== l.freePower) j.infinitePower = l.freePower;
    for (const kind of enemyKinds) Object.assign(outdoors.settings[kind], l.enemies[kind]);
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
    const mine = voyage === this.#to.voyage ? battery.held(this.#me) : undefined;
    for (const s of battery.stations) s.moved = undefined;
    for (const { gun, ...moved } of l.moved ?? []) if (battery.stations[gun]?.emplaced) battery.stations[gun].moved = moved;
    for (const { index, weapon } of battery.stations) {
      if (index === mine?.index) continue;
      const { cans, heat, overheated } = r.guns![index];
      Object.assign(weapon, { heat, overheated });
      cans.forEach((can, i) => Object.assign(weapon.cans[i], can));
    }
    const own = arsenal.rounds.filter((round) => round.by === this.#me.id);
    arsenal.rounds.splice(0, Infinity, ...own, ...l.rounds.filter((round) => round.by !== this.#me.id).map((round) =>
      ({ ...round, p: new Vector3().copy(round.p), v: new Vector3().copy(round.v) })));
    this.#residents(household, r, l);
    this.#haunt(voyage).sync(l.menace);
  }
  #haunt(voyage: Voyage) {
    let haunting = this.#haunts.get(voyage);
    if (!haunting) this.#haunts.set(voyage, haunting = new Haunting(voyage));
    return haunting;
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
  #player(r: PlayerRecord, { move, look, attention, hands, plight }: Live["players"][number]) {
    const { world, voyage: here } = this.#to, voyage = world.voyages.find((v) => v.id === r.vehicle) ?? here;
    const player = world.players.find((p) => p.id === r.id) ?? world.join(r.name, r.id);
    player.name = r.name;
    player.home = r.home;
    player.away = !!r.away;
    player.bed = r.bed;
    if (player === this.#me) return;
    if (r.ammo) player.loadout.ammo = { ...r.ammo };
    const { drawn: _, ...busy } = hands;
    player.loadout.loadingFor = undefined;
    Object.assign(player.loadout, busy);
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
    this.#haunt(voyage).seize(player.struggle, plight, walker.p);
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
    for (const site of world.supplies.sites) world.supplies.ajar(site, at("doors " + site) ?? []);
    for (const voyage of world.voyages) {
      const { id, craft: { seats }, journey, battery, household: { crew, pack, henhouse: { flock } }, riders, outdoors } = voyage, haunting = this.#haunt(voyage);
      const pose = at(id);
      if (!pose) continue;
      drive.forEach((k, i) => { journey[k] = pose[i]; });
      journey.yaw = turn(id, drive.indexOf("yaw"));
      // Changing roads, the numbers before and after measure different things. Go
      // by where each puts the vehicle on the map instead.
      const lay = (pose: readonly number[], along: readonly number[]) => ({
        ...Object.fromEntries(drive.map((k, i) => [k, pose[i]])), street: along[0], airportRoad: !!along[1], turnStart: along[2], spurOrigin: along[3], reversed: !!along[4],
      } as Parameters<typeof slide>[0]);
      const from = now[id], to = next[id], along = now[id + " road"], onto = next[id + " road"];
      if (this.#mapped && from && to && along && onto && along.some((v, i) => v !== onto[i]))
        Object.assign(journey, { distance: from[0] }, slide(lay(from, along), lay(to, onto), t, leap / horizontalScale));
      if (id === here.id) this.#open = at(id + " doors")!;
      for (const { aim, index, seat } of battery.stations) {
        // Their own gun answers to this player at once.
        if (seats.occupant(seat) === this.#me.id) continue;
        aim.y = turn(`${id} gun ${index}`, 0);
        aim.x = turn(`${id} gun ${index}`, 1);
      }
      [pack.time, crew.time, flock.elapsed, outdoors.flock.time] = at(id + " times")!;
      pack.dogs.forEach((d, i) => { if (put(d, `${id} pet ${i}`)) pack.tasks[i].facing = turn(`${id} pet ${i}`, 2); });
      for (const m of crew.members) put(m, `${id} ${m.name}`);
      flock.birds.forEach((b, i) => { put(b, `${id} bird ${i}`); });
      haunting.place(at, turn);
      crew.players = riders.map(({ player: { id, struggle }, walker }) => ({ id, at: walker.snowPosition, struggle }));
      for (const { player, walker } of riders) {
        haunting.carry(player.struggle, at(player.id + " flight"));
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
    if (this.#open.length === doors.leaves.length) doors.leaves.forEach((d, i) => {
      // One they are shutting is ahead of the server until that catches up.
      const shut = this.#closing.get(d);
      if (shut && this.#tick < shut.until && (this.#reached < shut.n || this.#open[i] > d.open + .01)) return;
      this.#closing.delete(d);
      d.open = Math.max(d.open, this.#open[i]);
    });
  }

  // What this player needs to know as soon as it is known: who is in which seat,
  // and what they are holding.
  #settle(done = 0) {
    const { world } = this.#to, { live } = this.#newest;
    for (const { id, seats } of live.vehicles) {
      const voyage = world.voyages.find((v) => v.id === id);
      if (voyage) voyage.craft.seats.taking = seats;
    }
    // They may have sat down or got up since.
    const { seats } = this.#to.voyage.craft, seat = this.#seat;
    if (seat && seat.n > done) {
      if (seat.to) seats.take(seat.to, this.#me.id);
      else seats.vacate(this.#me.id);
    } else this.#seat = undefined;
    this.#heard = done;
    this.#grip();
    if (done >= this.#drew) this.#me.loadout.drawn = live.players.find((p) => p.id === this.#me.id)?.hands.drawn;
  }
  #heard = 0; // The last command that `#newest` includes.
  // What has hold of this player, as soon as it is known. What they do about it counts
  // here before the server hears.
  #grip() {
    const { struggle } = this.#me, { voyage, rider: { walker } } = this.#to;
    const plight = this.#newest.live.players.find((p) => p.id === this.#me.id)?.plight;
    this.#presses = this.#presses.filter((n) => n > this.#heard);
    const free = this.#free;
    if (free && plight?.by && !plight.lost && (this.#heard < free.n || plight.recoil) &&
      (plight.by.eagle ?? plight.by.other) === (free.from as { id: number }).id) return;
    this.#free = undefined;
    this.#haunt(voyage).seize(struggle, plight, walker.p, this.#presses.length);
  }
  // The server says where this player was once it had heard `done`. Work out where
  // that puts them by now, and go there: gently if it is close.
  #correct(done: number, since: number) {
    const { voyage: { craft, journey, ground }, rider: { walker } } = this.#to, { weather: { local: { surface, gust } } } = this.#to.world;
    const r = this.#newest.players.find((p) => p.id === this.#me.id), sent = this.#told.get(done);
    if (!r || sent === undefined) return;
    for (const n of this.#told.keys()) if (n < done) this.#told.delete(n);
    const kept = this.#steps.findIndex((s) => s.tick >= sent + since), past = this.#steps.splice(0, kept < 0 ? Infinity : kept);
    // The server has yet to hear of some of what they did back then.
    const late = past.flatMap((s) => s.acts.filter((a) => a.n > done)), [first] = this.#steps;
    if (late.length && first) first.acts = [...late, ...first.acts];
    else if (late.length) this.#acts.unshift(...late);
    this.#rearm(done);
    const now = new Walker({ ...r.at }, craft);
    now.ground = ground;
    now.trailerAngle = journey.trailerAngle;
    now.route = r.route ? structuredClone(r.route) : undefined;
    Object.assign(now, { stamina: r.stamina, exhausted: r.exhausted, recoveryDelay: r.recoveryDelay });
    now.arrive(r.afoot?.storey, r.afoot?.raised);
    const stopped = parked(craft, journey), wind = { east: surface.east * gust, forward: surface.forward * gust };
    for (const { x, z, run, held, effort, sheltered, gun } of this.#steps) {
      if (gun !== undefined) continue;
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
  // The same for what they hold: what the server says was in it, less what they have
  // used since.
  #rearm(done = 0) {
    const { voyage, voyage: { battery } } = this.#to, me = this.#me, state = this.#newest, i = state.vehicles.findIndex((v) => v.id === voyage.id);
    const r = state.players.find((p) => p.id === me.id), l = state.live.players.find((p) => p.id === me.id);
    if (!r || !l || i < 0) return;
    const { drawn: _, ...hands } = l.hands, kit = Object.assign(new Loadout(), { loadingFor: undefined }, hands), station = battery.held(me);
    if (r.ammo) kit.ammo = { ...r.ammo };
    let gun: Weapon | undefined;
    if (station) {
      const { weapon: { twin, aa, paired } } = station, { cans, heat, overheated } = state.vehicles[i].guns![station.index];
      const [cooldown, barrel] = state.live.vehicles[i].guns?.[station.index] ?? [0, 0];
      gun = Object.assign(new Weapon(twin, aa, paired), { heat, overheated, cooldown, barrel });
      cans.forEach((can, n) => Object.assign(gun!.cans[n], can));
    }
    const act = (acts: readonly Act[]) => {
      for (const { n, command, from } of acts) {
        if (n <= done) continue;
        const inHand = handheld(from);
        if (command.do === "trigger" && command.held && inHand) kit.shoot(inHand);
        if (command.do === "launch" && from) kit.launch(from);
        if (command.do !== "reload") continue;
        gun?.replaceCan();
        if (from) kit.reload(from);
      }
    };
    for (const step of this.#steps) {
      act(step.acts);
      gun?.step(1 / 60, step.trigger && step.gun === station!.index);
      kit.step(1 / 60, step.from);
      if (step.trigger && step.gun === undefined && step.from === "rifle") kit.shoot("rifle");
    }
    act(this.#acts);
    // While firing, the two may be a shot apart for a moment. That is not worth a stutter.
    const { loadout, controls: { trigger } } = me, { ammo } = loadout;
    const apart = (a: number, b: number, most: number) => Math.abs(a - b) > most;
    if (!trigger || station || apart(kit.ammo.rifle, ammo.rifle, 2) || apart(kit.loading, loadout.loading, .2)) {
      const { drawn: _, ...rest } = kit;
      Object.assign(loadout, rest);
    }
    if (!gun) return;
    const w = station!.weapon;
    if (trigger && !apart(gun.heat, w.heat, w.aa === "flak" ? 13 : 4) && gun.overheated === w.overheated &&
      gun.cans.every((can, n) => !apart(can.rounds, w.cans[n].rounds, 2) && !apart(can.reload, w.cans[n].reload, .2))) return;
    const { heat, overheated, cooldown, barrel } = gun;
    Object.assign(w, { heat, overheated, cooldown, barrel });
    gun.cans.forEach((can, n) => Object.assign(w.cans[n], can));
  }
}
