import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { perform, type Arms, type Command } from "../src/commands.ts";
import { readEnemySettings, type EnemySettings } from "../src/enemySettings.ts";
import type { WorldEvent } from "../src/events.ts";
import { terrain } from "../src/highway.ts";
import { live, type Live } from "../src/live.ts";
import type { MapWindow } from "../src/mapWindow.ts";
import { Navigator } from "../src/navigator.ts";
import { Obstacles } from "../src/obstacles.ts";
import { highwayTileLength, roadDeck } from "../src/exterior.ts";
import type { Player, PlayerId } from "../src/player.ts";
import { SnowTeller } from "../src/snowNews.ts";
import { compare, protocolVersion, readCommand, reasons, type Reason, type ToBrowser } from "../src/protocol.ts";
import { record, restore, type Save } from "../src/records.ts";
import { atlas, region } from "../src/region.ts";
import { length, mapPose, requestDestination, restoreDestination, roads } from "../src/route.ts";
import type { Rider } from "../src/riders.ts";
import { decode } from "../src/saves.ts";
import { homeship, Structure, Walker } from "../src/ship.ts";
import { Vehicle } from "../src/vehicle.ts";
import type { Surroundings, Voyage } from "../src/voyage.ts";
import { World } from "../src/world.ts";
import { Allowance } from "./gate.ts";

// One world and everyone connected to it. This knows nothing about sockets,
// files or the time of day.

// A connection to one browser.
export type Link = { send(text: string): void; close(code: number, reason: Reason): void };
// What the server keeps between runs. Only hashes of the tokens are stored.
export type Stored = { version: 1; tokens: Partial<Record<PlayerId, string>>; save: Save;
  last?: number; // The highest number any player has had, so that no one else gets it.
  enemies?: boolean; // Whether they are on.
  groups?: EnemySettings; // Which kinds come, and how many. Worlds from before these were kept have none.
  start?: string }; // What HOMESHIP_START_OVER was when this world began.
type Guest = { readonly link: Link; readonly player: Player; done: number; since: number; spare: number };
export type Settings = {
  readonly key: string; // The password to get in.
  // The password for the weather and enemies consoles. Nobody can use them without one.
  readonly developerKey?: string;
  readonly most?: number; // Players at once.
  // How long someone who lost their connection stays put before they count as away.
  readonly patience?: number;
  readonly log?: (text: string) => void;
  // How many zombies may walk as herds, far from everyone. See `herd.ts`.
  readonly herds?: number;
};

const digest = (text: string) => createHash("sha256").update(text).digest();
const horde = 420; // Zombies and skitters at once.
const mostLag = .4; // Seconds.
const known = 50; // As many players as a save can hold.
// A browser sends about two commands per tick. Anything far beyond that is broken.
const rate = 300;
// Long messages count as several, for the time they take to read.
const weight = (text: string) => 1 + Math.floor(text.length / 500);
// This many new players at once, and then one in so many seconds, so that nobody
// can take every place. Those who have been here before can always come back.
const newcomers = 8, newcomerEvery = 600;
const number = (id: PlayerId) => Number(id.slice(1));
// Milliseconds of each tick that may go on working out the buildings ahead.
const buildingTime = 3;

// The same world without these players. They must be away.
export function without(stored: Stored, ids: readonly string[]): Stored {
  const { save, tokens } = stored, gone = ({ id }: { id: PlayerId }) => ids.includes(id);
  return { ...stored, last: Math.max(stored.last ?? 0, ...save.players.map((p) => number(p.id))),
    tokens: Object.fromEntries(Object.entries(tokens).filter(([id]) => !ids.includes(id))),
    save: { ...save, players: save.players.filter((p) => !gone(p)) } };
}

// A copy in the form it will have at the other end: what JSON keeps of it, with numbers
// to four places. The whole state goes through this for every broadcast, which is why it
// does not go by way of text.
export const rounded = <T>(value: T): T => copied(value) as T;
const viaText = (value: unknown) => {
  const text = JSON.stringify(value, (_, v) => typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v);
  return text === undefined ? undefined : JSON.parse(text);
};
// Nothing, for what JSON leaves out.
function copied(v: unknown): unknown {
  if (typeof v === "number") {
    const r = Math.round(v * 1e4) / 1e4;
    return Number.isFinite(r) ? r + 0 : null;
  }
  if (typeof v === "string" || typeof v === "boolean" || v === null) return v;
  if (typeof v !== "object") return typeof v === "bigint" ? viaText(v) : undefined;
  if (Array.isArray(v)) {
    const out: unknown[] = [];
    for (let i = 0; i < v.length; i++) out.push(copied(v[i]) ?? null);
    return out;
  }
  const kind = Object.getPrototypeOf(v);
  if (kind !== Object.prototype && kind !== null || typeof (v as { toJSON?: unknown }).toJSON === "function") return viaText(v);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(v)) {
    const part = copied((v as Record<string, unknown>)[key]);
    if (part !== undefined) out[key] = part;
  }
  return out;
}
// The same world on the map this server has now, for one that was kept on another.
// Everyone and everything aboard comes along. The vehicle stands at the start of the
// road, and whoever was out on foot is back in the cab.
export function moved(stored: Stored): Stored {
  const save = structuredClone(stored.save);
  Object.assign(save.world, { map: region, roads: { length, count: roads.length } });
  for (const v of save.vehicles) {
    Object.assign(v.journey, { distance: 0, lateral: 0, longitudinal: 0, yaw: 0, reversed: false, street: 0, airportRoad: false, turnStart: 0,
      spurOrigin: 0, destinationRoad: -1, destinationAt: 0, destinationBeatty: false, arrived: false, blocked: false, clearance: 0,
      autopilot: false, speed: 0, trailerAngle: 0 });
    v.roads = { street: "", destination: "" };
    delete v.pose;
  }
  for (const p of save.players) if (p.afoot || p.at.deck === roadDeck) {
    Object.assign(p, { at: { deck: 0, x: -1, z: -8 }, route: null });
    delete p.afoot;
  }
  return { ...stored, save };
}

type State = Omit<ReturnType<typeof record>, "savedAt"> & { live: Live };
export class Host {
  readonly world = new World();
  strained = false; // Whether keeping up takes most of its time. Then no more zombies come.
  readonly #key: Buffer;
  readonly #developerKey?: Buffer;
  readonly #developers = new Set<Player>();
  // Wrong developer passwords from one address: five, then one a minute.
  readonly #guesses = new Allowance(5, 60);
  readonly #most: number;
  readonly #patience: number;
  readonly #log: (text: string) => void;
  readonly #tokens: Stored["tokens"] = {};
  readonly #guests = new Set<Guest>();
  readonly #lost = new Map<Player, number>(); // Seconds left before they are away.
  readonly #arms = new WeakMap<Rider, Arms>();
  readonly #navigators = new WeakMap<Voyage, Navigator>();
  // New layouts take far longer than anything else a player can ask for, so they
  // wait their turn. Only the latest from each player counts.
  readonly #layouts = new Map<Player, Command>();
  #rest = 0; // Seconds until the next layout.
  #newcomers = newcomers;
  #last = 0;
  #events: WorldEvent[] = [];
  #clock = 0; // Seconds since it started, whether or not the world was running.
  #shown: State; // What every browser has, besides the snow.
  #snow: SnowTeller[] = [];
  // The map the world is on, unless that is the endless highway.
  readonly #map?: MapWindow;

  readonly #run = new Date().toISOString(); // Tells browsers whether the server has restarted.
  constructor({ key, developerKey, most = 8, patience = 20, log = () => {}, herds = 0 }: Settings, stored?: Stored, map?: MapWindow) {
    this.#key = digest(key);
    if (developerKey) this.#developerKey = digest(developerKey);
    this.#most = most;
    this.#patience = patience;
    this.#log = log;
    this.#map = map;
    const { world } = this, obstacles = map?.obstacles ?? new Obstacles(highwayTileLength);
    if (!map) terrain([], [], obstacles);
    // A world from before the kinds of enemy were kept starts with today's: on, and only zombies.
    const settings = readEnemySettings(stored?.groups ? JSON.stringify(stored.groups) : null, herds > 0), on = stored?.groups ? !!stored.enemies : true;
    const surroundings: Surroundings = { mapped: !!map, obstacles, land: map?.land, posts: map?.posts, enemies: { settings, on, most: horde, thrifty: true, strained: () => this.strained, herds } };
    if (stored) {
      if (stored.version !== 1) throw Error("This world was saved by a newer server.");
      // A world from the highway, on a server that now has Florida, or the other way round.
      const elsewhere = stored.save.world.map !== region;
      if (elsewhere) {
        log(`Moving the world from ${stored.save.world.map} to ${region}`);
        stored = moved(stored);
      }
      restore(world, decode(JSON.stringify(stored.save)), surroundings);
      for (const { id } of world.players) if (stored.tokens[id]) this.#tokens[id] = stored.tokens[id];
      for (const player of world.present) world.leave(player);
      this.#last = Math.max(stored.last ?? 0, ...world.players.map((p) => number(p.id)));
      for (const voyage of world.voyages) {
        if (elsewhere) this.#depart(voyage);
        // It carries on with its trip once the roads around it are loaded. Nobody is
        // out in a building: whoever was off the truck came aboard on leaving.
        else if (map) restoreDestination(voyage.journey, this.ready = map.follow(mapPose(voyage.journey, true)));
      }
    } else {
      const ship = world.launch(new Vehicle(new Structure(homeship())), surroundings);
      this.#depart(ship);
      ship.journey.lights.ceiling = true;
    }
    this.#shown = this.#state();
  }
  // Start a vehicle off where this map begins. On a real map it waits there until
  // the roads around it are loaded and its first trip is planned.
  #depart(voyage: Voyage) {
    const map = this.#map, { journey } = voyage;
    if (!map) return voyage.setOff();
    const { street, distance, goal } = map.start;
    Object.assign(journey, { street, distance });
    this.ready = map.follow(mapPose(journey, true)).then(() => requestDestination(journey, true, goal)).then((route) => {
      if (route) voyage.setOff();
      else this.#log("No way to where the first trip goes, so staying put");
    }, (error) => this.#log("Could not plan the first trip: " + error));
  }
  // Settled once the map is loaded around a kept world, or a new world's first trip
  // is planned.
  ready: Promise<void> = Promise.resolve();
  get connected() { return this.#guests.size; }
  // Throws instead of handing over a world that could not be loaded again.
  store(): Stored {
    const save = record(this.world);
    decode(JSON.stringify(save));
    const { on, settings } = this.world.voyages[0].outdoors;
    return { version: 1, tokens: { ...this.#tokens }, save, last: this.#last, enemies: on, groups: structuredClone(settings) };
  }

  // Someone has connected. Pass on what they send, and say when they have gone.
  // Those from a page that is `trusted` need no password. `from` is their address,
  // for counting wrong developer passwords.
  connect(link: Link, trusted = false, from = "") {
    let guest: Guest | undefined, over = false;
    const refuse = (reason: Reason) => {
      if (over) return;
      over = true;
      if (guest) this.#lose(guest);
      link.close(reasons[reason], reason);
    };
    return {
      get admitted() { return !!guest; },
      receive: (text: string) => {
        if (over) return;
        // Someone else has since come in with this player's token.
        if (guest && !this.#guests.has(guest)) return;
        if (guest && (guest.spare -= weight(text)) < 0) return refuse("protocol");
        let m: Record<string, unknown>;
        try { m = JSON.parse(text); } catch { return refuse("protocol"); }
        if (typeof m !== "object" || m === null) return refuse("protocol");
        if (!guest) {
          const entry = this.#admit(link, m, trusted);
          if (typeof entry === "string") return refuse(entry);
          guest = entry;
          return;
        }
        if (m.t === "developer") {
          if (typeof m.key !== "string" || m.key.length > 200) return refuse("protocol");
          return this.#unlock(guest, m.key, from);
        }
        const command = m.t === "do" ? readCommand(m.command) : undefined;
        if (!command || !Number.isSafeInteger(m.n)) return refuse("protocol");
        guest.done = m.n as number;
        guest.since = 0;
        // Allow for how late they see the world when they shoot, up to a point.
        const late = typeof m.at === "number" ? this.#clock - m.at : 0;
        guest.player.lag = late > 0 ? Math.min(mostLag, late) : 0;
        if (command.do === "layout") this.#layouts.set(guest.player, command);
        else this.#perform(guest.player, command);
        this.#refit();
      },
      gone: (how?: string) => {
        over = true;
        if (guest) this.#lose(guest, how);
      },
    };
  }

  #admit(link: Link, m: Record<string, unknown>, trusted: boolean): Guest | Reason {
    if (m.t !== "hello") return "protocol";
    if (m.version !== protocolVersion) return "version";
    if (!trusted && (typeof m.key !== "string" || !timingSafeEqual(digest(m.key), this.#key))) return "key";
    const name = typeof m.name === "string" ? m.name.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 24).trim() : "";
    if (!name) return "protocol";
    const { world } = this;
    let token = typeof m.token === "string" ? m.token : "", player = this.#owner(token);
    const before = [...this.#guests].find((g) => g.player === player);
    if (!before && this.#guests.size >= this.#most || !player && world.players.length >= known) return "full";
    if (!player && this.#newcomers < 1) return "busy";
    if (before) {
      this.#guests.delete(before);
      this.#demote(before.player);
      before.link.close(reasons.replaced, "replaced");
    }
    if (player) {
      if (player.away) world.return(player);
      this.#lost.delete(player);
      this.#idle(player);
      player.controls.attention = "ship";
      player.name = name;
    } else {
      this.#newcomers--;
      player = world.join(name, `p${++this.#last}`);
      const [ship] = world.voyages;
      ship.board(player, new Walker(ship.berth, ship.craft));
      token = randomBytes(24).toString("base64url");
      this.#tokens[player.id] = digest(token).toString("hex");
    }
    // Bring everyone up to date first, so that what they all have is the same.
    this.broadcast();
    if (!this.#guests.size) {
      this.#shown = this.#state();
      this.#snow = this.world.voyages.map(({ craft: { snow } }) => {
        snow.fallen = [];
        return new SnowTeller(snow.deposits);
      });
    }
    const guest: Guest = { link, player, done: 0, since: 0, spare: rate };
    this.#guests.add(guest);
    this.#send(link, { t: "welcome", you: player.id, token, run: this.#run, map: { name: region, version: atlas?.version ?? "" }, state: { ...this.#shown, vehicles: this.#shown.vehicles.map((v, i) => ({ ...v, snow: this.#snow[i].told })) } });
    this.#log(`${player.id} connected (${this.#guests.size} here)`);
    return guest;
  }
  // Let this player use the consoles, if they know the password for them.
  #unlock({ link, player }: Guest, key: string, from: string) {
    const say = (ok: boolean, why?: string) => this.#send(link, { t: "developer", ok, why });
    if (!this.#developerKey) return say(false, "This server has no developer password.");
    if (this.#developers.has(player)) return say(true);
    if (this.#guesses.left(from, this.#clock) < 1) return say(false, "Too many wrong passwords. Wait a minute, then try again.");
    if (!timingSafeEqual(digest(key), this.#developerKey)) {
      this.#guesses.take(from, this.#clock);
      this.#log(`${player.id} gave a wrong developer password`);
      return say(false, "That developer password is not right.");
    }
    this.#developers.add(player);
    this.#log(`${player.id} is a developer`);
    say(true);
  }
  // The page that had the password has gone. Whatever takes its place asks again.
  #demote(player: Player) {
    if (!this.#developers.delete(player) || this.#developers.size) return;
    // Nobody is left to put the weather's pace back.
    this.world.climateRate = 1;
  }
  #owner(token: string) {
    if (!token) return;
    const hash = digest(token);
    return this.world.players.find(({ id }) => this.#tokens[id] && timingSafeEqual(Buffer.from(this.#tokens[id], "hex"), hash));
  }
  #lose(guest: Guest, how?: string) {
    if (!this.#guests.delete(guest)) return;
    this.#layouts.delete(guest.player);
    this.#demote(guest.player);
    this.#idle(guest.player);
    this.#lost.set(guest.player, this.#patience);
    this.#log(`${guest.player.id} disconnected (${this.#guests.size} here)${how ? ": " + how : ""}`);
  }
  // Let go of everything that would otherwise carry on.
  #idle(player: Player) {
    this.#perform(player, { do: "steer", throttle: 0, steering: 0 });
    this.#perform(player, { do: "trigger", held: false });
    player.controls.halt();
    player.lag = 0;
    // Nothing goes for someone who is not there to fight it off.
    if (player.controls.attention !== "pause") player.controls.attention = "menu";
  }
  #refit() {
    const [next] = this.#layouts;
    if (!next || this.#rest > 0) return;
    this.#layouts.delete(next[0]);
    const start = performance.now();
    this.#perform(...next);
    // Never spend more than a twentieth of the time on these.
    this.#rest = Math.max(.5, (performance.now() - start) / 50);
  }
  #perform(player: Player, command: Command) {
    const { world } = this, voyage = world.voyages.find((v) => v.riders.some((r) => r.player === player));
    if (!voyage) return;
    const rider = voyage.riders.find((r) => r.player === player)!, { journey, household: { company } } = voyage;
    let arms = this.#arms.get(rider), navigator = this.#navigators.get(voyage);
    if (!arms) this.#arms.set(rider, arms = voyage.arsenal.arms(rider));
    if (!navigator) this.#navigators.set(voyage, navigator = new Navigator(journey, voyage.surroundings.mapped));
    try {
      perform({ player, walker: rider.walker, arms, journey, ship: voyage, navigator, world, company,
        lab: this.#developers.has(player) ? { world, voyage } : undefined,
        yard: { aboard: voyage.aboard, rebuild: (plan) => { voyage.install(plan); } } }, command);
    } catch (error) {
      this.#log(`${player.id} "${command.do}" failed: ${error instanceof Error ? error.stack : error}`);
    }
  }

  // One tick of the world, for `dt` seconds.
  tick(dt: number) {
    for (const guest of this.#guests) guest.spare = Math.min(rate, guest.spare + rate * dt);
    this.#newcomers = Math.min(newcomers, this.#newcomers + dt / newcomerEvery);
    this.#rest -= dt;
    this.#refit();
    for (const [player, left] of this.#lost) {
      if (left > dt) this.#lost.set(player, left - dt);
      else {
        this.#lost.delete(player);
        this.world.leave(player);
      }
    }
    this.#clock += dt;
    this.#chart();
    if (!this.world.stopped) for (const guest of this.#guests) guest.since++;
    this.#events.push(...this.world.step(dt), ...this.world.take());
  }
  // Keep the map loaded around the vehicle and anyone out on foot, and work out a
  // few more of its buildings.
  #chart() {
    const map = this.#map, [voyage] = this.world.voyages;
    if (!map || !voyage) return;
    const { journey, riders, ground } = voyage;
    void map.follow(mapPose(journey, true), riders.filter((r) => r.walker.afoot).map((r) => ground!.map(r.walker.p)));
    map.work(buildingTime);
  }
  #state(): State {
    const { savedAt: _, ...rest } = record(this.world, undefined, false);
    // A copy, in the form it will have at the other end.
    return rounded({ ...rest, live: live(this.world) });
  }
  // Tell everyone what has changed since last time.
  broadcast() {
    const { voyages } = this.world;
    if (!this.#guests.size) {
      this.#events = [];
      for (const { craft: { snow } } of voyages) snow.fallen = undefined;
      return;
    }
    const state = this.#state(), change = compare(this.#shown, state), events = this.#events.map(rounded);
    this.#events = [];
    this.#shown = state;
    const at = Math.round(this.#clock * 1e3) / 1e3;
    const news = voyages.map(({ craft: { snow } }, i) => this.#snow[i].tell(snow.deposits, snow.fallen!.splice(0)) ?? null);
    const snow = news.some(Boolean) ? news : undefined;
    for (const { link, done, since } of this.#guests) this.#send(link, { t: "tick", at, done, since, change, events, snow });
  }
  #send(link: Link, message: ToBrowser) { link.send(JSON.stringify(message)); }
}
