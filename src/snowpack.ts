import { sweepPanels } from "./eaveSnow.ts";
import { solarPose } from "./solarGeometry.ts";
import { applySnow, newSnow, snowSample, type Deposit, type SnowSample } from "./snow.ts";
import type { Precipitation } from "./weather.ts";

export type SnowStats = { snowPhysicsMs: number; snowTicks: number };

const rounded = (sample: SnowSample) => Object.fromEntries(Object.entries(sample).map(([k, v]) =>
  [k, typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v])) as SnowSample;
// The snow lying on one vehicle and on the ground around it.
export class Snowpack {
  deposits = newSnow();
  #pending: SnowSample[] = [];
  // What has fallen, while a server wants to know. It is rounded, as it will be sent.
  fallen?: SnowSample[][];
  // Settle what the weather dropped this tick, given how far this vehicle's
  // wings extend. At 8× four climate seconds share one pass.
  fall(readings: Precipitation[], extension: number, rate: number, climateRate: number, stats?: SnowStats) {
    const group = rate === 8 ? 4 : 1;
    if (group === 1 || !climateRate) this.flush(stats);
    for (const { air, powder } of readings) {
      const sample = snowSample(air, extension, powder);
      this.#pending.push(this.fallen ? rounded(sample) : sample);
      if (this.#pending.length === group) this.flush(stats);
    }
  }
  flush(stats?: SnowStats) {
    if (!this.#pending.length) return;
    const start = stats ? performance.now() : 0;
    applySnow(this.deposits, this.#pending);
    this.fallen?.push([...this.#pending]);
    this.#pending.length = 0;
    if (stats) {
      stats.snowPhysicsMs += performance.now() - start;
      stats.snowTicks++;
    }
  }
  retract(before: number, after: number) {
    // Pending climate samples must not repopulate an already swept strip.
    const slide = solarPose(after).slide;
    for (const sample of this.#pending) sample.panelSlide = Math.min(sample.panelSlide, slide);
    sweepPanels(this.deposits, before, after);
  }
  // A save captures any partial group without changing live simulation timing.
  snapshot() {
    const copy = structuredClone(this.deposits);
    applySnow(copy, this.#pending);
    return copy;
  }
  restore(deposits: Deposit[]) {
    this.#pending.length = 0;
    this.deposits = deposits;
  }
}
