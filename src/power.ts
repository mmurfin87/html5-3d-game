import { select, type Target } from "./furniture.ts";
import type { Walker } from "./ship.ts";
// A game hour lasts ten seconds at normal simulation speed.
export class Journey {
  hour = 14;
  day = 1;
  charge = 52;
  distance = 0;
  extension = 1;
  requested = true;
  speed = 0;
  stairLift = 0;
  autopilot = false;
  waitingForCrew = false;
  operate(walker: Walker, overview: boolean, target?: Target) {
    if (overview || walker.route) return;
    const control = select(walker.p, undefined, target);
    if (control === "solar" || control === "nav") this.command(control);
  }
  command(control: "nav" | "solar" | "stop") {
    if (control === "stop") {
      this.autopilot = false;
      this.speed = 0;
    }
    if (control === "solar") this.requested = !this.requested;
    if (control === "nav") this.autopilot = !this.autopilot;
  }
  get daylight() {
    return this.hour >= 6 && this.hour < 18;
  }
  get solar() {
    return this.extension === 1 && this.daylight
      ? Math.sin(((this.hour - 6) * Math.PI) / 12) * 1.6
      : 0;
  }
  get state() {
    if (this.waitingForCrew) return "Awaiting return";
    if (this.extension > 0 && this.extension < 1)
      return this.requested ? "Deploying" : "Retracting";
    if ((!this.autopilot || this.requested) && this.speed > 0) return "Braking";
    if (this.extension === 1)
      return this.daylight
        ? this.charge >= 100
          ? "Fully charged"
          : "Charging"
        : "Retract to drive";
    if (this.speed > 0) return this.daylight ? "Braking" : "In transit";
    if (!this.charge) return "Battery empty";
    return this.daylight
      ? "Parked"
      : this.autopilot
        ? "Starting"
        : "Autopilot off";
  }
  step(dt: number, offboard = false) {
    this.hour += dt / 10;
    if (this.hour >= 24) {
      this.hour -= 24;
      this.day++;
    }
    const canDrive =
      this.autopilot &&
      !this.daylight &&
      !this.requested &&
      this.extension === 0 &&
      this.charge > 0;
    this.waitingForCrew = canDrive && offboard;
    const depart = canDrive && !offboard;
    if (depart) this.stairLift = Math.min(1, this.stairLift + dt * 1.5);
    else if (!this.speed)
      this.stairLift = Math.max(0, this.stairLift - dt * 1.5);
    this.speed =
      depart && this.stairLift === 1
        ? Math.min(5, this.speed + dt * 1.5)
        : Math.max(0, this.speed - dt * 3);
    if (!this.speed)
      this.extension = Math.max(
        0,
        Math.min(1, this.extension + ((this.requested ? 1 : -1) * dt) / 3),
      );
    this.distance += this.speed * dt;
    this.charge = Math.min(
      100,
      Math.max(0, this.charge + (this.solar - this.speed * 0.14) * dt),
    );
  }
}
