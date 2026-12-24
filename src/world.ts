import { Clock } from "./clock.ts";
import { Controls } from "./commands.ts";
import type { WorldEvent } from "./events.ts";
import type { Threats } from "./household.ts";
import type { Player } from "./player.ts";
import { Airwaves } from "./radio.ts";
import { walk } from "./riders.ts";
import { Struggle } from "./struggle.ts";
import type { Vehicle } from "./vehicle.ts";
import { Voyage, type Surroundings, type Timings } from "./voyage.ts";
import { Loadout } from "./weapons.ts";
import { Weather } from "./weather.ts";

// What every vehicle and player shares.
export class World {
  readonly clock = new Clock();
  readonly weather = new Weather();
  readonly band = new Airwaves();
  readonly players: Player[] = [];
  readonly voyages: Voyage[] = [];
  #events: WorldEvent[] = [];
  // Settings for everyone.
  paused = false;
  keepsRunning = false; // Even with nobody there.
  fast = false;
  climateRate = 1; // How much faster than the game the weather moves.
  get rate() { return this.fast ? 8 : 1; }
  get stopped() { return this.paused || !this.players.length && !this.keepsRunning; }
  launch(craft: Vehicle, surroundings: Surroundings) {
    const voyage = new Voyage(craft, this.clock, surroundings, (event) => { this.#events.push(event); });
    this.voyages.push(voyage);
    return voyage;
  }
  // Everything that has happened since the last call, including what players did
  // between ticks. Each step hands these over too.
  take() {
    const events = this.#events;
    this.#events = [];
    return events;
  }
  // A tick is these three in order, each for `dt` real seconds. Birds, enemies and
  // weapons still take their turns between them, in the browser.
  // First: time, weather and vehicles.
  step(dt: number, timings?: Timings) {
    if (this.stopped) return [];
    const events = this.#events;
    const { weather, clock, voyages, rate, climateRate } = this;
    // The weather is only worked out around the first vehicle so far.
    const lead = voyages[0];
    this.band.step(dt);
    for (const voyage of voyages) voyage.travel = 0;
    for (let i = 0; i < rate; i++) {
      const start = performance.now(), { strike, visibleStrike } = weather;
      const readings = weather.step(dt / rate, rate, climateRate, clock.hour, lead?.road, lead?.journey.extension);
      const struck = weather.strike !== strike;
      for (const voyage of voyages) voyage.expose(weather, readings, rate, climateRate, struck && voyage === lead, timings);
      const distance = lead?.journey.distance ?? 0;
      if (struck) events.push({ is: "strike", strike: weather.strike, distance });
      if (weather.visibleStrike !== visibleStrike && weather.visibleStrike !== weather.strike)
        events.push({ is: "strike", strike: weather.visibleStrike, distance });
      if (timings) timings.weatherMs += performance.now() - start;
      clock.dayLength = weather.local.hours;
      for (const voyage of voyages) voyage.shade(weather);
      clock.advance(dt);
      for (const voyage of voyages) voyage.drive(dt, weather, timings);
    }
    for (const voyage of voyages) voyage.finish(dt, weather, timings);
    return this.take();
  }
  // Second: the crew and animals.
  stepResidents(dt: number, threats?: Threats) {
    if (this.stopped) return [];
    for (const voyage of this.voyages) voyage.household.step(dt, this.weather, voyage.road, threats);
    return this.take();
  }
  // Third: the players on foot. What they did is in each rider's `stride`.
  stepPlayers(dt: number, timings?: Timings) {
    if (this.stopped) return [];
    const { surface, gust } = this.weather.local, wind = { east: surface.east * gust, forward: surface.forward * gust };
    for (const { riders, craft, journey, surroundings } of this.voyages) walk(riders, craft, journey, dt, wind, surroundings.tracks, timings);
    return this.take();
  }
  // Work out the weather again after the time or a vehicle was changed directly.
  refresh() {
    const { weather, clock, voyages } = this;
    weather.refresh(clock.hour, voyages[0]?.road);
    clock.dayLength = weather.local.hours;
    for (const voyage of voyages) voyage.shade(weather);
  }
  // The first player in a world is always p1, which is who older saves belong to.
  join(name: string) {
    const last = Math.max(0, ...this.players.map(p => Number(p.id.slice(1))));
    const player: Player = { id: `p${last + 1}`, name, loadout: new Loadout(), struggle: new Struggle(), controls: new Controls() };
    this.players.push(player);
    return player;
  }
  // The simulation writes IDs into its messages and memories. Put them into
  // words for whoever is reading.
  describe(text: string, reader: Player) {
    return text.replace(/\bp[1-9]\d*\b/g, (id, at: number) => id === reader.id ? at ? "you" : "You"
      : this.players.find(p => p.id === id)?.name ?? "someone");
  }
}
