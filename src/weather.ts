// Storm fronts use simulation time. Flashes have a separate real-time cooldown.
export class Weather {
  elapsed = 0;
  climateTime = 0;
  seed = Math.floor(Math.random() * 4294967296);
  stormSeed = this.seed;
  private random() {
    this.stormSeed = (Math.imul(this.stormSeed, 1664525) + 1013904223) >>> 0;
    return this.stormSeed / 4294967296;
  }
  clearFor = 38 + this.random() * 42;
  duration = 0;
  age = 0;
  severe = false;
  direction = 1;
  drift = 0;
  flash = 0;
  private nextStrike = 0;
  get strength() {
    return Math.max(
      0,
      Math.min(1, this.age / 5, (this.duration - this.age) / 6),
    );
  }
  get hail() {
    return this.severe && this.age > 8 && this.age < this.duration - 8;
  }
  get wind() {
    return (
      this.direction *
      this.strength *
      (13 + 5 * Math.sin(this.elapsed * 1.6) + 3 * Math.sin(this.elapsed * 3.2))
    );
  }
  get report() {
    return this.strength
      ? (this.hail ? "Hail" : "Rain") +
          " · " +
          (this.wind > 0 ? "→" : "←") +
          " " +
          Math.round(Math.abs(this.wind) * 3.6) +
          " km/h"
      : "Clear";
  }
  step(dt: number, rate: number, climateRate = 1) {
    const sim = dt * rate;
    this.elapsed += sim;
    this.climateTime += sim * climateRate;
    this.flash = Math.max(0, this.flash - dt * 4);
    this.nextStrike -= dt;
    if (this.duration === 0) {
      this.clearFor -= sim;
      if (this.clearFor > 0) return;
      this.duration = 28 + this.random() * 18;
      this.severe = this.random() < 0.45;
      this.direction = this.random() < 0.5 ? -1 : 1;
      this.age = 0;
    }
    this.age += sim;
    this.drift += this.wind * dt;
    if (this.strength > 0.7 && this.nextStrike <= 0) {
      this.flash = 1;
      this.nextStrike = 6 + (this.seed % 801) / 100;
    }
    if (this.age >= this.duration) {
      this.duration = 0;
      this.clearFor = 85 + this.random() * 130;
    }
  }
}
