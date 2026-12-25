// The electricity of a building that makes its own: a generator, a main breaker, and
// a breaker for each part of the building. The mains are long dead.
//
// With the generator running, the emergency lights are on everywhere. Each closed
// breaker adds the load of its part. More than the generator can carry opens the main
// breaker, which leaves only the emergency lights until someone sheds load and closes it.
export type PowerPlan = {
  capacity: number; // What the generator can carry, in kilowatts.
  standby: number; // What the emergency lights take.
  hours: number; // How long a full tank lasts at full load.
  breakers: { name: string; load: number }[];
};
export type Flip = number | "generator" | "main";
export type SupplyRecord = { running: boolean; main: boolean; closed: boolean[]; fuel: number; plan: PowerPlan };

export class Supply {
  readonly plan: PowerPlan;
  running = false;
  main = true; // The main breaker is closed.
  closed: boolean[]; // Each breaker in turn.
  fuel: number; // Hours of running at full load that are left.
  constructor(plan: PowerPlan) {
    this.plan = plan;
    this.closed = plan.breakers.map(() => false);
    this.fuel = plan.hours;
  }
  // What the closed breakers ask of the generator.
  get demand() { return this.plan.standby + this.plan.breakers.reduce((sum, b, n) => sum + (this.closed[n] ? b.load : 0), 0); }
  // What it is carrying now.
  get load() { return !this.running ? 0 : this.main ? this.demand : this.plan.standby; }
  get emergency() { return this.running; }
  // Whether the part of the building on a breaker has power.
  lit(breaker: number) { return this.running && this.main && !!this.closed[breaker]; }
  // Start or stop the generator, or throw a breaker.
  flip(what: Flip) {
    if (what === "generator") this.running = !this.running && this.fuel > 0;
    else if (what === "main") this.main = !this.main;
    else if (what >= 0 && what < this.closed.length) this.closed[what] = !this.closed[what];
    this.#trip();
  }
  #trip() { if (this.running && this.main && this.demand > this.plan.capacity) this.main = false; }
  // `hours` of the world's time go by.
  step(hours: number) {
    if (!this.running) return;
    this.fuel = Math.max(0, this.fuel - hours * this.load / this.plan.capacity);
    if (!this.fuel) this.running = false;
  }
}

// Every building's supply, by the building's id. One is made when someone first comes to its controls.
export class Supplies {
  readonly #all = new Map<string, Supply>();
  of(site: string, plan?: PowerPlan) {
    let supply = this.#all.get(site);
    if (!supply && plan) this.#all.set(site, supply = new Supply(plan));
    return supply;
  }
  step(hours: number) { for (const supply of this.#all.values()) supply.step(hours); }
  // Tell the buildings that are loaded which of their breakers are live.
  energise(sites: { site(id: string): { energise(live: readonly boolean[]): void } | undefined }) {
    for (const [id, supply] of this.#all) sites.site(id)?.energise(supply.closed.map((_, n) => supply.lit(n)));
  }
  record(): Record<string, SupplyRecord> {
    return Object.fromEntries([...this.#all].map(([site, { running, main, closed, fuel, plan }]) => [site, { running, main, closed: [...closed], fuel, plan }]));
  }
  restore(record: Record<string, SupplyRecord> = {}) {
    this.#all.clear();
    for (const [site, { plan, ...state }] of Object.entries(record)) Object.assign(this.of(site, plan)!, { ...state, closed: [...state.closed] });
  }
}
