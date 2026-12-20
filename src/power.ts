import { connectedCircuits, solarFraction } from "./electrical.ts";
import { select, type Target } from "./furniture.ts";
import type { Walker } from "./ship.ts";
// A game hour lasts ten seconds at normal simulation speed.
export class Journey {
  #sun?: {hours:number; irradiance:number};
  #snowCover=0;
  get snowCover(){ return this.#snowCover; }
  setSun(sun: {hours:number; irradiance:number},snowCover=0) {
    this.#sun=sun;
    this.#snowCover=snowCover;
  }
  get sunrise() { return 12-(this.#sun?.hours ?? 12)/2; }
  get sunset() { return 24-this.sunrise; }
  circuits = connectedCircuits();
  hour = 14;
  day = 1;
  charge = 52;
  distance = 0;
  extension = 1;
  requested = true;
  speed = 0;
  stairLift = 0;
  stepsRequestedUp = false;
  get stepsUp() {
    return this.stepsRequestedUp && this.stairLift === 1;
  }
  get canToggleSteps() {
    return !this.speed && !this.autopilot && !this.throttle;
  }
  toggleSteps() {
    if (this.canToggleSteps) this.stepsRequestedUp = !this.stepsRequestedUp;
  }
  autopilot = false;
  odometer = 0;
  cruise = 5;
  throttle = 0;
  manual(value: number) {
    if (!this.stepsUp || !this.circuits.traction) return;
    this.throttle = Math.max(-1, Math.min(1, value));
    if (this.throttle) this.autopilot = false;
  }
  get batteryLabel() {
    return this.charge > 0 && this.charge < 1
      ? "<1"
      : String(Math.round(this.charge));
  }
  get draw() {
    // Rolling resistance plus aerodynamic drag. Both consume energy in reverse.
    const v = Math.abs(this.speed);
    return v * (0.06 + 0.08 * (v / 5) ** 2);
  }
  get efficiency() {
    return this.speed ? (Math.abs(this.speed) * 1.8) / this.draw : 0;
  }
  operate(walker: Walker, overview: boolean, target?: Target) {
    if (overview || walker.route) return;
    const control = select(walker.p, undefined, target);
    if (control === "solar" || control === "nav") this.command(control);
  }
  command(control: "nav" | "solar" | "stop") {
    if (control !== "solar") this.throttle = 0;
    if (control === "stop") {
      this.autopilot = false;
      this.speed = 0;
    }
    if (control === "solar") this.requested = !this.requested;
    if (control === "nav" && this.circuits.traction && this.stepsUp) this.autopilot = !this.autopilot;
  }
  get daylight() {
    return this.hour >= this.sunrise && this.hour < this.sunset;
  }
  get solar() {
    return this.extension === 1 && this.daylight
      ? (this.#sun ? this.#sun.irradiance / 1000 : Math.sin(((this.hour - 6) * Math.PI) / 12)) * 1.6 * solarFraction(this.circuits) * (1-this.#snowCover)
      : 0;
  }
  get state() {
    if (!this.circuits.traction) return "Traction isolated";
    if (!this.charge) return "Battery empty";
    if (!this.stepsUp) {
      if (this.stepsRequestedUp) return "Raising steps";
      return this.stairLift ? "Lowering steps" : "Raise steps to drive";
    }
    if (this.autopilot) return "Cruising";
    if (this.throttle) return this.throttle > 0 ? "Forward" : "Reverse";
    if (this.speed) return "Braking";
    return this.solar && this.charge < 100 ? "Charging" : "Parked";
  }
  step(dt: number) {
    this.hour += dt / 10;
    if (this.hour >= 24) {
      this.hour -= 24;
      this.day++;
    }
    if (!this.circuits.traction || !this.charge || !this.stepsUp) this.command("stop");
    const target = this.autopilot
      ? Math.max(0.5, Math.min(5, this.cruise))
      : this.throttle * 5;
    const braking =
      this.speed * target < 0 || Math.abs(target) < Math.abs(this.speed);
    const delta = (braking ? 3 : 1.5) * dt;
    this.speed += Math.max(-delta, Math.min(delta, target - this.speed));
    this.stairLift = Math.min(
      1,
      Math.max(0, this.stairLift + (this.stepsRequestedUp ? 1 : -1) * dt * 1.5),
    );
    this.extension = Math.max(
      0,
      Math.min(1, this.extension + ((this.requested ? 1 : -1) * dt) / 3),
    );
    // Limit the last stride to the energy remaining in this tick.
    const net = this.draw - this.solar;
    const poweredTime = net > 0 ? Math.min(dt, this.charge / net) : dt;
    this.distance += this.speed * poweredTime;
    this.odometer += Math.abs(this.speed) * poweredTime;
    this.charge = Math.min(100, Math.max(0, this.charge - net * dt));
    if (!this.charge) this.command("stop");
  }
}
