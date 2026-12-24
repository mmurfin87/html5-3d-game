import { Clock } from "./clock.ts";
import { Controls } from "./commands.ts";
import type { Player } from "./player.ts";
import { Airwaves } from "./radio.ts";
import { Struggle } from "./struggle.ts";
import type { Vehicle } from "./vehicle.ts";
import { Voyage, type Surroundings, type Timings } from "./voyage.ts";
import { Loadout } from "./weapons.ts";
import type { Strike } from "./severe.ts";
import { Weather } from "./weather.ts";

// What happened during a tick, for whoever draws it, plays it or reacts to it.
// `distance` is where the vehicle was on its road at that moment.
export type WorldEvent = { is: "strike"; strike: Strike; distance: number };

// What every vehicle and player shares.
export class World {
  readonly clock = new Clock();
  readonly weather = new Weather();
  readonly band = new Airwaves();
  readonly players: Player[] = [];
  readonly voyages: Voyage[] = [];
  // Settings for everyone.
  paused = false;
  keepsRunning = false; // Even with nobody there.
  fast = false;
  climateRate = 1; // How much faster than the game the weather moves.
  get rate() { return this.fast ? 8 : 1; }
  get stopped() { return this.paused || !this.players.length && !this.keepsRunning; }
  launch(craft: Vehicle, surroundings: Surroundings) {
    const voyage = new Voyage(craft, this.clock, surroundings);
    this.voyages.push(voyage);
    return voyage;
  }
  // Advance everything by `dt` real seconds.
  step(dt: number, timings?: Timings) {
    const events: WorldEvent[] = [];
    if (this.stopped) return events;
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
    for (const voyage of voyages) voyage.finish(weather, timings);
    return events;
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
