import { Clock } from "./clock.ts";
import { Controls } from "./commands.ts";
import type { WorldEvent } from "./events.ts";
import type { Player, PlayerId } from "./player.ts";
import { Airwaves } from "./radio.ts";
import { Struggle } from "./struggle.ts";
import type { Vehicle } from "./vehicle.ts";
import { Voyage, type Surroundings, type Timings, type VehicleId } from "./voyage.ts";
import { Loadout } from "./weapons.ts";
import { secondsPerHour } from "./electrical.ts";
import { Supplies } from "./supply.ts";
import { Weather } from "./weather.ts";

// The number after the highest in use.
const next = (all: readonly { id: string }[]) => 1 + Math.max(0, ...all.map((x) => Number(x.id.slice(1))));

// What every vehicle and player shares.
export class World {
  readonly clock = new Clock();
  readonly weather = new Weather();
  readonly band = new Airwaves();
  readonly players: Player[] = [];
  readonly supplies = new Supplies(); // The electricity of buildings that make their own.
  readonly voyages: Voyage[] = [];
  #events: WorldEvent[] = [];
  // Settings for everyone.
  keepsRunning = false; // Even with nobody there.
  fast = false;
  climateRate = 1; // How much faster than the game the weather moves.
  get rate() { return this.fast ? 8 : 1; }
  get present() { return this.players.filter((p) => !p.away); }
  // One player in the main menu does not hold up the others.
  get paused() { return !!this.present.length && this.present.every((p) => p.controls.attention === "pause"); }
  get stopped() { return this.paused || !this.present.length && !this.keepsRunning; }
  launch(craft: Vehicle, surroundings: Surroundings, id: VehicleId = `v${next(this.voyages)}`) {
    const voyage = new Voyage(id, craft, this.clock, surroundings, this.players, (event) => { this.#events.push(event); });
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
  // One tick, for `dt` real seconds. Say what players are doing first, through
  // `perform`, then show what this reports.
  step(dt: number, timings?: Timings) {
    if (this.stopped) return [];
    const events = this.#events;
    const { weather, clock, voyages, rate, climateRate } = this;
    // The weather is only worked out around the first vehicle so far.
    const lead = voyages[0];
    this.band.step(dt);
    for (const voyage of voyages) {
      voyage.travel = 0;
      voyage.outdoors.mark();
    }
    for (let i = 0; i < rate; i++) {
      const start = performance.now(), { strike, visibleStrike } = weather;
      const readings = weather.step(dt / rate, rate, climateRate, clock.hour, lead?.road, lead?.journey.extension);
      const struck = weather.strike !== strike;
      for (const voyage of voyages) voyage.expose(weather, readings, rate, climateRate, struck && voyage === lead, timings);
      const distance = lead?.journey.distance ?? 0, strikes = [];
      if (struck) strikes.push(weather.strike);
      if (weather.visibleStrike !== visibleStrike && weather.visibleStrike !== weather.strike) strikes.push(weather.visibleStrike);
      for (const strike of strikes) {
        events.push({ is: "strike", strike, distance });
        lead?.outdoors.horde.groundStrike(strike, distance);
      }
      if (timings) timings.weatherMs += performance.now() - start;
      clock.dayLength = weather.local.hours;
      for (const voyage of voyages) voyage.shade(weather);
      clock.advance(dt);
      this.supplies.step(dt / secondsPerHour);
      for (const { ground } of voyages) if (ground) this.supplies.energise(ground.obstacles);
      for (const voyage of voyages) voyage.drive(dt, weather, timings);
    }
    for (const voyage of voyages) voyage.finish(dt, weather, timings);
    for (const voyage of voyages) voyage.live(dt, weather, timings);
    this.supplies.tend(dt, voyages);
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
  join(name: string, id: PlayerId = `p${next(this.players)}`) {
    const player: Player = { id, name, loadout: new Loadout(), struggle: new Struggle(), controls: new Controls() };
    this.players.push(player);
    return player;
  }
  // Someone stops playing. They leave the world, but keep a place in their home.
  leave(player: Player) {
    const from = this.voyages.find((v) => v.riders.some((r) => r.player === player));
    if (!from) return;
    const rider = from.riders.find((r) => r.player === player)!;
    from.part(rider);
    player.away = true;
    (this.voyages.find((v) => v.id === player.home) ?? from).keep(rider, from);
  }
  // They are back, aboard their home wherever it is by now.
  return(player: Player) {
    for (const { resting, riders } of this.voyages) {
      const i = resting.findIndex((r) => r.player === player);
      if (i < 0) continue;
      const [rider] = resting.splice(i, 1);
      riders.push(rider);
      player.away = false;
      return rider;
    }
  }
  // The simulation writes IDs into its messages and memories. Put them into
  // words for whoever is reading.
  describe(text: string, reader: Player) {
    return text.replace(/\bp[1-9]\d*\b/g, (id, at: number) => id === reader.id ? at ? "you" : "You"
      : this.players.find(p => p.id === id)?.name ?? "someone");
  }
}
