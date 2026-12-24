import { Arsenal } from "./arsenal.ts";
import { Battery } from "./battery.ts";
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
import type { Player } from "./player.ts";
import { Journey } from "./power.ts";
import { Receiver } from "./radar.ts";
import { walk, type Rider } from "./riders.ts";
import { driveStep, routeSpeed } from "./route.ts";
import { isVan, type Layout, type Walker } from "./ship.ts";
import { sectionCover, wingLoad } from "./snow.ts";
import type { SnowStats } from "./snowpack.ts";
import { advanceRooms, envelope } from "./thermal.ts";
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
    this.battery = this.household.guns = new Battery(craft, this.riders, horde, emit);
    this.arsenal = new Arsenal(craft, this.riders, this.battery, horde, emit);
    this.#scale = surroundings.mapped ? horizontalScale : 1;
  }
  get aboard() { return this.riders.map((r) => r.walker); }
  board(player: Player, walker: Walker) {
    const rider: Rider = { player, walker, stride: { x: 0, z: 0, climbing: false } };
    walker.ground = this.ground;
    walker.arrive();
    this.riders.push(rider);
    player.home ??= this.id;
    return rider;
  }
  // Whose home this is, but who are not aboard. It must not move without them.
  get overboard() {
    return this.#players.filter((p) => p.home === this.id && !this.riders.some((r) => r.player === p && !r.walker.offboard));
  }
  // Whether it can set off. If not, warn everyone here who is missing.
  muster() {
    const missing = this.overboard.map((p) => p.id);
    if (missing.length) this.#emit({ is: "overboard", vehicle: this.id, missing });
    return !missing.length;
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
    this.household.rebuild();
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
    if (structure.definition.body.trailer && this.aboard.some((w) => w.p.deck === -2)) journey.command("stop");
    // An engaged pilot that still waits for the steps can go on waiting.
    if (journey.stepsUp && (journey.autopilot || journey.speed || journey.throttle) && !this.muster()) journey.command("stop");
    const conditioning = journey.step(dt, routeSpeed(journey, mapped), surface.temperature);
    advanceRooms(journey.rooms, journey.frost, this.#hull, doors, dt, surface.temperature, irradiance,
      windSpeed(weather), journey.driveKW, conditioning);
    this.travel += this.#scale * driveStep(journey, distance, mapped,
      obstacles && { obstacles, extent: extent(structure.plan, mapped) });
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
