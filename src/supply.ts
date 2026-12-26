import { fit } from "./doors.ts";
import type { Ground } from "./ground.ts";
import type { Point } from "./outline.ts";
import type { Site } from "./site.ts";

// The electricity of a building that makes its own: a generator, a main breaker, and
// a breaker for each part of the building. The mains are long dead.
//
// With the generator running, the emergency lights are on everywhere. Each closed
// breaker adds the load of its part. More than the generator can carry opens the main
// breaker, which leaves only the emergency lights until someone sheds load and closes it.
//
// It also works the doors of the locked rooms. Those that have power are all in Auto,
// where each opens for anything that comes up to it, or all in lockdown, where each
// waits for a press.
export type PowerPlan = {
  capacity: number; // What the generator can carry, in kilowatts.
  standby: number; // What the emergency lights take.
  hours: number; // How long a full tank lasts at full load.
  breakers: { name: string; load: number }[];
};
export type Flip = number | "generator" | "main" | "auto" | "lockdown";
export type SupplyRecord = { running: boolean; main: boolean; closed: boolean[]; fuel: number; plan: PowerPlan;
  auto: boolean;
  doors: [open: number, hold: number][]; // How far open each is, and the seconds it stays that way.
};
const leaf = () => fit({}, true);

export class Supply {
  readonly plan: PowerPlan;
  running = false;
  main = true; // The main breaker is closed.
  closed: boolean[]; // Each breaker in turn.
  fuel: number; // Hours of running at full load that are left.
  auto = true;
  readonly doors: ReturnType<typeof leaf>[] = []; // In the order the building has them.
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
  // Have this many doors.
  fit(count: number) {
    while (this.doors.length < count) this.#set(this.doors[this.doors.push(leaf()) - 1]);
    this.doors.length = count;
  }
  // In lockdown a door is one that the crew of a vehicle have locked: a press opens it
  // for long enough to walk through.
  #set(door: Supply["doors"][number]) {
    door.setMode(this.auto ? "Auto" : "Manual");
    door.secured = this.auto ? undefined : "Auto";
  }
  // Start or stop the generator, throw a breaker, or say how the doors are to work.
  flip(what: Flip) {
    if (what === "generator") this.running = !this.running && this.fuel > 0;
    else if (what === "main") this.main = !this.main;
    else if (what === "auto" || what === "lockdown") {
      this.auto = what === "auto";
      for (const door of this.doors) {
        this.#set(door);
        // Asking for lockdown again also shuts doors that were pressed since.
        door.hold = 0;
      }
    } else if (what >= 0 && what < this.closed.length) this.closed[what] = !this.closed[what];
    this.#trip();
  }
  restore({ running, main, closed, fuel, auto, doors }: Omit<SupplyRecord, "plan">) {
    Object.assign(this, { running, main, closed: [...closed], fuel, auto });
    // An older save has none, and they begin shut.
    this.fit(Math.max(doors.length, this.doors.length));
    this.doors.forEach((door, n) => {
      this.#set(door);
      [door.open, door.hold] = doors[n] ?? [0, 0];
    });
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
  // Join each building that is loaded to its supply, which its doors go by.
  energise(sites: { site(id: string): Pick<Site, "energise"> | undefined }) {
    for (const [id, supply] of this.#all) sites.site(id)?.energise(supply);
  }
  // Once everything has moved: tell the doors what is near them, then slide each one once.
  // `movers` are in the frame of the vehicle that `ground` lies around.
  tend(dt: number, around: readonly { ground?: Ground; movers: readonly Mover[] }[]) {
    for (const id of this.#all.keys()) {
      let found: Site | undefined;
      for (const voyage of around) {
        const { ground } = voyage, site = ground?.obstacles.site(id);
        if (!site) continue;
        found ??= site;
        for (const { x, z, dx, dz, storey } of voyage.movers) site.sense(ground!.map({ x: x - dx, z: z - dz }), ground!.map({ x, z }), storey);
      }
      found?.slide(dt);
    }
  }
  // How far open the doors of each building are.
  ajar(site: string, open: readonly number[]) {
    this.#all.get(site)?.doors.forEach((door, n) => { door.open = open[n] ?? door.open; });
  }
  get sites() { return [...this.#all.keys()]; }
  record(): Record<string, SupplyRecord> {
    return Object.fromEntries([...this.#all].map(([site, { running, main, closed, fuel, plan, auto, doors }]) =>
      [site, { running, main, closed: [...closed], fuel, plan, auto, doors: doors.map(({ open, hold }) => [open, hold]) }]));
  }
  // The buildings that are loaded hold on to their supplies, so each stays the same object.
  restore(record: Record<string, SupplyRecord> = {}) {
    for (const [site, supply] of this.#all) if (!record[site]) {
      supply.restore({ ...new Supply(supply.plan), doors: [] });
      this.#all.delete(site);
    }
    for (const [site, past] of Object.entries(record)) this.of(site, past.plan)!.restore(past);
  }
}
// Something on foot near a building, and the step it has just taken.
export type Mover = Point & { dx: number; dz: number; storey: number };
