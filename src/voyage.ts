import type { Clock } from "./clock.ts";
import { supply } from "./electrical.ts";
import { extent } from "./extent.ts";
import type { GroundTracks } from "./groundTracks.ts";
import type { Obstacles } from "./obstacles.ts";
import { Journey } from "./power.ts";
import { Receiver } from "./radar.ts";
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
};
const metres = 1.8; // In one road unit.

// One vehicle under way: how it drives, its power, its temperature and its snow.
export class Voyage {
  readonly craft: Vehicle;
  readonly journey: Journey;
  readonly receiver = new Receiver(); // The weather radar and instruments.
  readonly aboard: Walker[] = [];
  travel = 0; // How far it moved this tick, in the vehicle's own units.
  readonly surroundings: Surroundings;
  #scale: number;
  #cover: number[] = []; // Reused each tick.
  #shell?: { plan: Layout; hull: ReturnType<typeof envelope> };
  constructor(craft: Vehicle, clock: Clock, surroundings: Surroundings) {
    this.craft = craft;
    this.journey = new Journey(craft.structure, clock);
    this.surroundings = surroundings;
    this.#scale = surroundings.mapped ? horizontalScale : 1;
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
  // Once per tick, after any fast-forwarding.
  finish(weather: Weather, timings?: Timings) {
    const { journey, craft: { snow, structure }, surroundings: { tracks }, receiver } = this;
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
    this.craft.consoles.siren.watch(!!receiver.rotation);
  }
}
function windSpeed({ local: { surface, gust } }: Weather) { return Math.hypot(surface.east, surface.forward) * gust; }
