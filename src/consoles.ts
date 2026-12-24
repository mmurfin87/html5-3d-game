import { pens } from "./pen.ts";
import { factoryBody, isVan, levelCount, type Structure } from "./ship.ts";
import { WarningLamp } from "./warningLamp.ts";

// What everyone aboard sees on one vehicle's shared screens. Volume, squelch and
// which picture someone has opened full screen are their own business.
export class Consoles {
  channel = 1; // The radio's.
  readonly radar: Radar = { view: "rain", range: 6000 };
  readonly siren = new WarningLamp();
  readonly mount = new CameraMount();
  readonly monitors: Monitors;
  constructor(structure: Structure) { this.monitors = new Monitors(structure); }
}
export const radarViews = ["rain", "wind"] as const;
export const radarRanges = [6000, 1500] as const; // Metres.
export type Radar = { view: typeof radarViews[number]; range: typeof radarRanges[number] };

// Where the roof camera points when no warning is steering it.
const degree = Math.PI / 180;
export class CameraMount {
  yaw = 0;
  pitch = 0;
  zoom = 1;
  // Each of these is one press: -1, 0 or 1.
  turn(pan: number, tilt: number, magnify: number) {
    this.yaw -= pan * (12 / this.zoom * degree);
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + tilt * (8 / this.zoom * degree)));
    this.zoom = Math.max(1, Math.min(16, this.zoom * 2 ** magnify));
  }
}

export const feedModes = ["Stay", "Tour", "Motion"] as const;
export type FeedMode = typeof feedModes[number];
export const tourSeconds = 8;
export const tornadoWarning = "Tornado warning";
// The fixed cameras come first, then one for each pet, then the roof.
const greenhouse = 2, pen = 3, firstPet = 4;
type Unit = {
  mode: FeedMode;
  feed: number;
  powered: boolean;
  advance: number; // When a tour moves on.
  revision: number; // Goes up whenever the picture is chosen again.
};

// The pair of camera monitors over the windshield.
export class Monitors {
  pets = 0;
  time = 0; // Seconds.
  alerts = 0; // Goes up whenever the monitors on Motion turn to something new.
  roof = true; // Whether the roof camera is among the feeds.
  // The last thing worth watching, and the weather warning that outranks it.
  latest?: { feed: number; partner?: number; title: string; until: number };
  warning?: string;
  readonly units: readonly Unit[] = ([["Tour", 0], ["Motion", pen]] as const).map(([mode, feed]) =>
    ({ mode, feed, powered: true, advance: tourSeconds, revision: 0 }));
  private readonly structure: Structure;
  constructor(structure: Structure) { this.structure = structure; }
  get roofFeed() { return firstPet + this.pets; }
  get count() { return this.roofFeed + Number(this.roof); }
  available(feed: number) {
    const { plan } = this.structure;
    if (feed === this.roofFeed) return this.roof && factoryBody(plan) && !isVan(plan);
    if (feed === greenhouse) return levelCount(plan) > 2;
    if (feed === pen) return pens(plan).length > 0;
    return feed < this.roofFeed;
  }
  tune(unit: Unit, feed = unit.feed) {
    unit.feed = feed;
    unit.advance = this.time + tourSeconds;
    unit.revision++;
  }
  // On Motion, a warning or the latest activity chooses the picture.
  set(side: number, mode: FeedMode, feed = this.units[side].feed) {
    const unit = this.units[side];
    unit.mode = mode;
    this.tune(unit, mode !== "Motion" ? feed : this.warning ? this.roofFeed : this.latest?.feed ?? feed);
  }
  power(unit: Unit, on: boolean) {
    unit.powered = on;
    if (on) this.tune(unit, unit.mode === "Motion" && this.warning ? this.roofFeed : unit.feed);
  }
  private jump(feed: number) {
    this.alerts++;
    for (const unit of this.units) if (unit.powered && unit.mode === "Motion") this.tune(unit, feed);
  }
  activity(title: string, pet?: number, partner?: number) {
    const feed = pet === undefined ? pen : firstPet + pet;
    if (feed >= this.count) return;
    this.latest = { feed, title, partner, until: this.time + 10 };
    if (!this.warning) this.jump(feed);
  }
  warn(title?: string) {
    if (title === this.warning) return;
    this.warning = title;
    const { alerts } = this;
    this.jump(title ? this.roofFeed : this.latest?.feed ?? pen);
    if (!title) this.alerts = alerts; // An all-clear is nothing to look at.
  }
  step(dt: number) {
    const now = this.time += dt;
    if (this.latest && now >= this.latest.until) {
      this.latest.title = "";
      this.latest.partner = undefined;
    }
    for (const unit of this.units) {
      if (!unit.powered || unit.mode !== "Tour" || now < unit.advance) continue;
      let feed = unit.feed;
      do feed = (feed + 1) % this.count; while (!this.available(feed));
      this.tune(unit, feed);
    }
  }
  // After the vehicle is rebuilt or a save is loaded.
  reset() {
    this.latest = this.warning = undefined;
    for (const unit of this.units) this.tune(unit, unit.mode === "Motion" ? pen : unit.feed);
  }
}
