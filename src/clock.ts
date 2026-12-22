import { secondsPerHour } from "./electrical.ts";

// The time of day, the same for everything in a world.
export class Clock {
  hour = 14;
  day = 1;
  // Hours of daylight, which follow the season.
  dayLength = 12;
  get sunrise() { return 12 - this.dayLength / 2; }
  get sunset() { return 24 - this.sunrise; }
  get daylight() { return this.hour >= this.sunrise && this.hour < this.sunset; }
  // Call once per tick, however many vehicles there are.
  advance(dt: number) {
    this.hour += dt / secondsPerHour;
    if (this.hour >= 24) {
      this.hour -= 24;
      this.day++;
    }
  }
}
