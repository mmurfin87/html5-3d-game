import { Arsenal } from "./arsenal.ts";
import { Battery } from "./battery.ts";
import { bedSeat } from "./beds.ts";
import type { Clock } from "./clock.ts";
import { tornadoWarning } from "./consoles.ts";
import { supply } from "./electrical.ts";
import type { Emit } from "./events.ts";
import { extent } from "./extent.ts";
import { Ground } from "./ground.ts";
import type { GroundTracks } from "./groundTracks.ts";
import type { CarSurface } from "./highway.ts";
import { Household } from "./household.ts";
import type { Obstacles } from "./obstacles.ts";
import { Outdoors, type Enemies } from "./outdoors.ts";
import type { Player, PlayerId } from "./player.ts";
import { Journey } from "./power.ts";
import { Receiver } from "./radar.ts";
import { walk, type Rider } from "./riders.ts";
import { driveStep, routeSpeed } from "./route.ts";
import { validateLayout } from "./layout.ts";
import { fitsFloor, isVan, Walker, type Layout, type Position } from "./ship.ts";
import { sectionCover, wingLoad } from "./snow.ts";
import type { SnowStats } from "./snowpack.ts";
import { advanceRooms, envelope } from "./thermal.ts";
import { deadSeconds } from "./struggle.ts";
import type { Vehicle } from "./vehicle.ts";
import type { Precipitation, Weather } from "./weather.ts";
import { horizontalScale } from "./worldScale.ts";

export type Timings = SnowStats & { weatherMs: number; groundTrackMs: number };
export type Surroundings = {
  readonly mapped: boolean; // On a real map rather than the endless highway.
  readonly obstacles?: Obstacles; // Leave out to drive through everything.
  readonly tracks?: GroundTracks;
  readonly land?: { height(x: number, z: number): number };
  readonly cars?: CarSurface[]; // Wrecks along the highway.
  readonly enemies?: Enemies;
  // Buildings on the map with mounted guns, and how many each has: `Ground.posts`.
  readonly posts?: readonly { site: string; guns: number }[];
};
const metres = 1.8; // In one road unit.

// Names a vehicle for the life of the world.
export type VehicleId = `v${number}`;

// One vehicle under way: how it drives, its power, its temperature and its snow.
export class Voyage {
  readonly id: VehicleId;
  readonly craft: Vehicle;
  readonly journey: Journey;
  readonly receiver = new Receiver(); // The weather radar and instruments.
  readonly riders: Rider[] = []; // The players aboard.
  readonly resting: Rider[] = []; // Those whose home this is, but who are away.
  readonly household: Household; // Everyone else aboard.
  readonly outdoors: Outdoors;
  readonly battery: Battery; // The guns fixed to it.
  readonly arsenal: Arsenal; // What the players carry.
  readonly #players: readonly Player[];
  readonly #emit: Emit;
  travel = 0; // How far it moved this tick, in the vehicle's own units.
  readonly surroundings: Surroundings;
  readonly ground?: Ground; // What someone on foot finds outside.
  #scale: number;
  #cover: number[] = []; // Reused each tick.
  #shell?: { plan: Layout; hull: ReturnType<typeof envelope> };
  constructor(id: VehicleId, craft: Vehicle, clock: Clock, surroundings: Surroundings, players: readonly Player[], emit: Emit = () => {}) {
    this.#players = players;
    this.#emit = emit;
    this.id = id;
    this.craft = craft;
    this.journey = new Journey(craft.structure, clock);
    this.surroundings = surroundings;
    const { obstacles, mapped, land } = surroundings;
    if (obstacles) this.ground = new Ground(this.journey, mapped, obstacles, land && ((x, z) => land.height(x, z)));
    this.household = new Household(craft, this.journey, this.riders, emit);
    const { horde } = this.outdoors = new Outdoors(craft, this.journey, this.riders, this.household, surroundings, emit, surroundings.enemies, this.ground);
    const posts = this.ground && surroundings.posts || [];
    if (this.ground) this.ground.posts = posts;
    this.battery = this.household.guns = new Battery(craft, this.riders, horde, emit, posts.reduce((sum, p) => sum + p.guns, 0));
    this.battery.land = this.ground;
    this.arsenal = new Arsenal(craft, this.riders, this.battery, horde, emit);
    this.#scale = surroundings.mapped ? horizontalScale : 1;
  }
  // Everything on the ground around it that moves by itself, and the step each has just
  // taken: players, any crew and animals who are down there, and the dead.
  get movers() {
    const on = ({ x, z }: { x: number; z: number }, dx = 0, dz = 0, storey = 0) => ({ x, z, dx, dz, storey });
    return [
      ...this.aboard.flatMap((w, i) => w.afoot ? [on(w.p, this.riders[i].stride.x, this.riders[i].stride.z, w.footing.storey)] : []),
      ...this.household.prey.filter((p) => p.deck === -2).map((p) => on(p)),
      ...this.outdoors.horde.voices.filter((a) => !a.delay && !a.aboard && !a.climbing && !a.flight).map((a) => on(a, a.dx, a.dz, a.storey)),
    ];
  }
  get aboard() { return this.riders.map((r) => r.walker); }
  board(player: Player, walker: Walker) {
    const rider: Rider = { player, walker, stride: { x: 0, z: 0, climbing: false } };
    walker.ground = this.ground;
    walker.arrive();
    this.riders.push(rider);
    player.home ??= this.id;
    this.bunk(player);
    return rider;
  }
  // A spot in the cab, which every vehicle has.
  get berth(): Position { return { deck: 0, x: -1, z: -8 }; }
  // The bed this player last slept in. One who has yet to sleep here, or whose bed
  // will not do any more, gets another at random: a spare one if there is any.
  // A vehicle may have no beds at all.
  bunk(player: Player, suits: (bed: Position) => boolean = () => true) {
    const { beds, members } = this.household.crew, fit = beds.filter(suits);
    const mine = fit.find((b) => bedSeat(b) === player.bed);
    if (mine) return mine;
    const unclaimed = fit.filter((b) => !members.some((m) => m.bed === b.id));
    const spare = unclaimed.filter((b) => !this.#players.some((p) => p !== player && p.bed === bedSeat(b)));
    const pool = [spare, unclaimed, fit].find((all) => all.length) ?? [], bed = pool[Math.floor(Math.random() * pool.length)];
    // Keep the old one in mind if every other is only in use for now.
    if (bed || !beds.some((b) => bedSeat(b) === player.bed)) player.bed = bed && bedSeat(bed);
    return bed;
  }
  // Bring someone who was lost back to life, in bed.
  #wake({ player, walker }: Rider) {
    const { struggle, loadout, id } = player, { seats } = this.craft, { flight } = struggle.lost!;
    // The eagle's talons are free for its next catch.
    if (flight && flight.attacker.catch?.victim === walker.p) flight.attacker.catch = undefined;
    const bed = this.bunk(player, (b) => !seats.taken(bedSeat(b), id) && this.household.company.vacant(b));
    const { deck, x, z } = bed?.entry ?? this.berth;
    walker.route = undefined;
    Object.assign(walker.p, { deck, x, z });
    walker.arrive();
    walker.resetInput();
    Object.assign(walker, { stamina: 1, exhausted: false, recoveryDelay: 0 });
    loadout.drawn = undefined;
    if (bed) seats.take(bedSeat(bed), id);
    struggle.revive();
  }
  // Is there still floor under this?
  #solid(p: Position) {
    if (p.deck < -1) return false;
    try { validateLayout(this.craft.structure.plan, p); } catch { return false; }
    return fitsFloor(p, this.craft.structure.plan);
  }
  // Take a player out of play, letting go of whatever they hold or holds them.
  part(rider: Rider) {
    const { player: { id, struggle, controls, loadout } } = rider, { seats } = this.craft;
    if (struggle.active) struggle.step(0, this.outdoors.horde.voices, false);
    if (struggle.lost) this.#wake(rider);
    if (controls.steering || seats.occupant("driver") === id) this.journey.manual(0);
    seats.vacate(id);
    controls.halt();
    Object.assign(controls, { trigger: false, steering: false, attention: "ship" });
    loadout.drawn = undefined;
    this.riders.splice(this.riders.indexOf(rider), 1);
  }
  // Keep a place for someone who is away: where they were, if that was in here.
  keep({ player, walker }: Rider, from: Voyage) {
    const p = from === this && !walker.offboard && !walker.route ? { ...walker.p } : this.berth;
    const kept = from === this ? walker : new Walker(p, this.craft);
    if (kept !== walker) {
      const { stamina, exhausted, recoveryDelay } = walker;
      Object.assign(kept, { stamina, exhausted, recoveryDelay });
    }
    kept.route = undefined;
    Object.assign(kept.p, p);
    kept.ground = this.ground;
    kept.arrive();
    kept.resetInput();
    this.resting.push({ player, walker: kept, stride: { x: 0, z: 0, climbing: false } });
    this.#tidy();
  }
  // Nobody comes back inside a wall that was built while they were away.
  #tidy() {
    for (const { walker: { p } } of this.resting) if (!this.#solid(p)) Object.assign(p, this.berth);
  }
  // Whose home this is, but who are not aboard. It must not move without them.
  get overboard() {
    return this.#players.filter((p) => p.home === this.id && !p.away && !this.riders.some((r) => r.player === p && !r.walker.offboard));
  }
  // Let the enemies come, or send them away.
  threaten(on: boolean, who: PlayerId) {
    if (on === this.outdoors.on) return;
    this.outdoors.enable(on);
    this.#emit({ is: "notice", about: "crew", text: `${who} turned enemies ${on ? "on" : "off"}`, seconds: 5 });
  }
  // Whether it can set off. If not, warn everyone here who is missing.
  muster() {
    const missing = this.overboard.map((p) => p.id);
    if (missing.length) this.#emit({ is: "overboard", vehicle: this.id, missing });
    return !missing.length;
  }
  // Under way on autopilot, with the steps up and the panels in.
  setOff() {
    const { journey: j } = this;
    Object.assign(j, { stepsRequestedUp: true, stairLift: 1, requested: false, extension: 0, autopilot: true, speed: j.cruise });
  }
  // How far along the road it is, in metres as the weather measures it.
  get road() { return this.journey.distance * metres; }
  get #hull() {
    const { plan } = this.craft.structure;
    if (this.#shell?.plan !== plan) this.#shell = { plan, hull: envelope(plan) };
    return this.#shell.hull;
  }
  install(plan: Layout) {
    const { journey: j, craft: { structure } } = this, towed = structure.definition.body.trailer;
    structure.install(plan);
    if (!towed || !structure.definition.body.trailer) j.trailerAngle = 0;
    if (isVan(structure.plan)) {
      j.stepsRequestedUp = true;
      j.stairLift = 1;
    }
    this.#tidy();
    this.household.rebuild();
    for (const { player } of [...this.riders, ...this.resting]) this.bunk(player);
    this.craft.consoles.monitors.reset();
  }
  shade(weather: Weather) {
    this.journey.setSun(weather.local, sectionCover(this.craft.snow.deposits, this.#cover));
  }
  // What the weather does to it.
  expose(weather: Weather, readings: Precipitation[], rate: number, climateRate: number, struck: boolean, timings?: SnowStats) {
    const { journey, craft: { snow } } = this;
    snow.fall(readings, journey.extension, rate, climateRate, timings);
    if (struck) journey.lightning(weather.strike.target);
    journey.setWingLoad(wingLoad(snow.deposits), windSpeed(weather));
  }
  drive(dt: number, weather: Weather, timings?: SnowStats) {
    const { journey, craft: { doors, snow, structure }, surroundings: { mapped, obstacles } } = this;
    const { extension, distance } = journey, { surface, irradiance } = weather.local;
    // Nobody is driven off while standing on the trailer.
    if (structure.definition.body.trailer && this.aboard.some((w) => w.onTrailer)) journey.command("stop");
    // An engaged pilot that still waits for the steps can go on waiting.
    if (journey.stepsUp && (journey.autopilot || journey.speed || journey.throttle) && !this.muster()) journey.command("stop");
    const limit = routeSpeed(journey, mapped), piloted = journey.autopilot;
    const conditioning = journey.step(dt, limit, surface.temperature);
    advanceRooms(journey.rooms, journey.frost, this.#hull, doors, dt, surface.temperature, irradiance,
      windSpeed(weather), journey.driveKW, conditioning);
    this.travel += this.#scale * driveStep(journey, distance, mapped,
      obstacles && { obstacles, extent: extent(structure.plan, mapped) }, piloted);
    if (journey.extension < extension) {
      const start = performance.now();
      snow.retract(extension, journey.extension);
      if (timings) timings.snowPhysicsMs += performance.now() - start;
    }
  }
  // Everyone and everything that moves by itself, once the vehicle has: enemies,
  // guns, crew and animals, hand weapons, then the players on foot.
  live(dt: number, weather: Weather, timings?: Timings) {
    const { craft, journey, riders, household, outdoors, battery, arsenal, travel, surroundings } = this;
    const { surface, gust } = weather.local, { horde, flock } = outdoors;
    outdoors.step(dt, travel, weather, timings);
    for (const rider of riders) if (rider.player.struggle.lost && rider.player.struggle.lost.elapsed >= deadSeconds) this.#wake(rider);
    battery.step(dt);
    household.step(dt, weather, this.road, { defense: horde, eagles: flock.eagles.members });
    arsenal.step(dt, travel);
    walk(riders, craft, journey, dt, { east: surface.east * gust, forward: surface.forward * gust }, surroundings.tracks, timings);
  }
  // Once per tick, after any fast-forwarding.
  finish(dt: number, weather: Weather, timings?: Timings) {
    const { journey, craft: { snow, structure, consoles: { siren, monitors } }, surroundings: { tracks }, receiver } = this;
    for (const walker of this.aboard) walker.trailerAngle = journey.trailerAngle;
    const start = performance.now();
    tracks?.update(snow.deposits.at(-1)!, (journey.reversed ? -1 : 1) * this.#scale * journey.distance);
    tracks?.roll(this.travel, structure.definition.tires);
    if (timings) {
      const spent = performance.now() - start;
      timings.groundTrackMs += spent;
      timings.snowPhysicsMs += spent;
    }
    supply(journey.effective, journey.enabled, receiver.online, journey.bus.auxiliary);
    receiver.observe(weather, this.road);
    siren.watch(!!receiver.rotation);
    monitors.units.forEach((unit, side) => {
      const id = side ? "cameraRight" : "cameraLeft", on = journey.switches[id] && receiver.online[id];
      if (unit.powered !== on) monitors.power(unit, on);
    });
    // The roof camera has to be working to turn to a tornado.
    monitors.warn(receiver.rotation && journey.auxiliaryFeed("cameras") && monitors.available(monitors.roofFeed) ? tornadoWarning : undefined);
    monitors.step(dt);
  }
}
function windSpeed({ local: { surface, gust } }: Weather) { return Math.hypot(surface.east, surface.forward) * gust; }
