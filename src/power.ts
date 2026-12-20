import { instruments } from "./devices.ts";
import { sectionCount } from "./solarGeometry.ts";
import { balance, capacityKWh, connectedCircuits, kwPerPercentPerSecond, secondsPerHour, solarFraction } from "./electrical.ts";
import { select, type Target } from "./furniture.ts";
import type { Walker } from "./ship.ts";
// A game hour lasts ten seconds at normal simulation speed.
export class Journey {
  #sun?: {hours:number; irradiance:number};
  #healthy = instruments();
  get healthy() { return this.#healthy; }
  #cover = Array<number>(2 * sectionCount).fill(0);
  #snowCover=0;
  get snowCover(){ return this.#snowCover; }
  setSun(sun: {hours:number; irradiance:number},snowCover: number | readonly number[]=0) {
    this.#sun=sun;
    let total = 0;
    for (let i = 0; i < this.#cover.length; i++) {
      this.#cover[i] = typeof snowCover === "number" ? snowCover : snowCover[i];
      total += this.#cover[i];
    }
    this.#snowCover = total / this.#cover.length;
  }
  get sunrise() { return 12-(this.#sun?.hours ?? 12)/2; }
  get sunset() { return 24-this.sunrise; }
  circuits = connectedCircuits();
  hour = 14;
  day = 1;
  charge = 52;
  reserve = false;
  #accelerationKW = 0;
  distance = 0;
  airportRoad = false;
  reversed = false;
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
  steering = 0;
  lateral = 0;
  longitudinal = 0;
  blocked = false;
  yaw = 0;
  turnStart = 0;
  spurOrigin = 0;
  manual(value: number, steering = 0) {
    if (!this.stepsUp || !this.circuits.traction) return;
    this.throttle = Math.max(-1, Math.min(1, value));
    this.steering = Math.max(-1, Math.min(1, steering));
    if (this.throttle || this.steering) this.autopilot = false;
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
    if (control !== "solar") this.steering = this.throttle = 0;
    if (control === "stop") {
      this.autopilot = false;
      this.speed = 0;
      this.#accelerationKW = 0;
    }
    if (control === "solar") this.requested = !this.requested;
    if (control === "nav" && this.circuits.traction && this.stepsUp) this.autopilot = !this.autopilot;
  }
  get daylight() {
    return this.hour >= this.sunrise && this.hour < this.sunset;
  }
  get solar() {
    return this.extension === 1 && this.daylight
      ? (this.#sun ? this.#sun.irradiance / 1000 : Math.sin(((this.hour - 6) * Math.PI) / 12)) * 1.6 * solarFraction(this.circuits, this.#cover)
      : 0;
  }
  get storedKWh() { return capacityKWh * this.charge / 100; }
  get generationKW() { return this.solar * kwPerPercentPerSecond; }
  get driveKW() { return this.draw * kwPerPercentPerSecond + this.#accelerationKW; }
  get bus() {
    return balance(this.circuits, this.healthy, this.storedKWh, this.generationKW,
      this.driveKW, this.extension !== Number(this.requested), this.reserve);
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
    return this.bus.battery > 0 ? "Charging" : "Parked";
  }
  step(dt: number) {
    this.hour += dt / secondsPerHour;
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
    const previousSpeed = this.speed;
    this.speed += Math.max(-delta, Math.min(delta, target - this.speed));
    // Cost follows the increase in kinetic energy, with no regenerative braking.
    this.#accelerationKW = dt > 0 ? Math.max(0, this.speed ** 2 - previousSpeed ** 2) / dt : 0;
    this.stairLift = Math.min(
      1,
      Math.max(0, this.stairLift + (this.stepsRequestedUp ? 1 : -1) * dt * 1.5),
    );
    const bus = this.bus;
    // Manual backup prevents stranding an empty truck with its wings folded.
    this.reserve = !bus.auxiliary;
    const travel = bus.powered ? 3 : 15;
    this.extension = Math.max(
      0,
      Math.min(1, this.extension + ((this.requested ? 1 : -1) * dt) / travel),
    );
    // Limit the last stride to the energy remaining in this tick.
    const poweredTime = Math.min(dt, bus.runtime * secondsPerHour);
    this.distance += this.speed * poweredTime;
    this.odometer += Math.abs(this.speed) * poweredTime;
    const energy = this.storedKWh + bus.battery * dt / secondsPerHour;
    this.charge = 100 * Math.min(capacityKWh, Math.max(0, energy)) / capacityKWh;
    if (!this.charge) this.command("stop");
  }
}
