import {isVan, type Structure} from "./ship.ts";
import { condition, thermostats } from "./hvac.ts";
import { temperatures, zeros } from "./thermal.ts";
import { mainRating, motorDemand, motorRating, newTrips, strikeCircuit, type Priority } from "./protection.ts";
import { devices, instruments } from "./devices.ts";
import { sectionCount, solarPose } from "./solarGeometry.ts";
import { auxiliaryAvailable, feed, balance, capacityKWh, connectedCircuits, kwPerPercentPerSecond, secondsPerHour, solarFraction } from "./electrical.ts";
import type { CabLight, Headlights } from "./panels.ts";
import type { Clock } from "./clock.ts";
export class Journey {
  // Private, so copying a journey into a save leaves the layout and world out.
  #structure: Structure;
  #clock: Clock;
  constructor(structure: Structure, clock: Clock) {
    this.#structure = structure;
    this.#clock = clock;
  }
  // The world's time. A vehicle only reads it.
  get clock() { return this.#clock; }
  rooms = temperatures();
  frost = zeros();
  controls = thermostats();
  lights = {cab:"Off" as CabLight, ceiling:false, kitchen:false, bunks:[] as string[]};
  // Private, because a save keeps it beside the journey.
  #headlights: Headlights = "Auto";
  get headlights() { return this.#headlights; }
  set headlights(to: Headlights) { this.#headlights = to; }
  #outside = 15;
  get climatePaused() { return this.#accelerationKW > 0 && this.driveKW > 35; }
  get air() {
    return condition(this.rooms,this.controls,this.#outside,
      !this.climatePaused && this.auxiliaryFeed("hvac"));
  }
  #sun?: {irradiance:number};
  #healthy = instruments();
  get healthy() { return this.#healthy; }
  #cover = Array<number>(2 * sectionCount).fill(0);
  #snowCover=0;
  get snowCover(){ return this.#snowCover; }
  setSun(sun: {irradiance:number},snowCover: number | readonly number[]=0) {
    this.#sun=sun;
    let total = 0;
    for (let i = 0; i < this.#cover.length; i++) {
      this.#cover[i] = typeof snowCover === "number" ? snowCover : snowCover[i];
      total += this.#cover[i];
    }
    this.#snowCover = total / this.#cover.length;
  }
  switches = instruments();
  get enabled() {
    const enabled = { ...this.healthy };
    for (const id of devices) enabled[id] &&= this.switches[id];
    if(isVan(this.#structure.plan)) enabled.cameraLeft=enabled.cameraRight=false;
    return enabled;
  }
  circuits = connectedCircuits();
  trips = newTrips();
  firstShed: Priority = "radar";
  shedding = false;
  peakFaultKW = 0;
  #snowLoad = 0;
  #gust = 0;
  setWingLoad(snowKgM2: number, gustKmh: number) {
    this.#snowLoad = snowKgM2;
    this.#gust = gustKmh;
  }
  // What a save leaves out because the next tick works it out again. A browser
  // following someone else's world never runs that tick.
  get passing() {
    return { outside: this.#outside, acceleration: this.#accelerationKW, load: this.#snowLoad, gust: this.#gust, throttle: this.throttle, steering: this.steering };
  }
  set passing({ outside, acceleration, load, gust, throttle, steering }) {
    this.#outside = outside;
    this.#accelerationKW = acceleration;
    this.setWingLoad(load, gust);
    this.throttle = throttle;
    this.steering = steering;
  }
  get motorKW() {
    return motorDemand(this.#snowLoad, this.#gust, this.extension);
  }
  lightning(target: string) {
    const id = strikeCircuit(target);
    if (id && this.circuits[id]) this.trips[id] = "surge";
  }
  get mainOnline() { return this.circuits.main && !this.trips.main; }
  get driveOnline() { return this.mainOnline && this.circuits.traction; }
  get motorOnline() { return this.mainOnline && this.circuits.actuator && !this.trips.actuator; }
  // The crank is mechanical, so it winds the wings in past a tripped motor
  // breaker whatever the charge. It never pushes them out against snow or wind,
  // and an isolated circuit still holds them where they are.
  get cranked() {
    return !this.requested && this.extension > 0 && this.mainOnline && this.circuits.actuator && !!this.trips.actuator;
  }
  auxiliaryFeed(id:string) {
    return auxiliaryAvailable(this.mainOnline,this.storedKWh,this.reserve) &&
      this.circuits[id] && !this.trips[id] && !(this.shedding && this.firstShed===id);
  }
  get effective() {
    const feeds = { ...this.circuits };
    for (const id in feeds) if (!this.mainOnline || this.trips[id]) feeds[id] = false;
    if (this.shedding) feeds[this.firstShed] = false;
    return feeds;
  }
  breakerState(id: string, auxiliary: boolean) {
    if (this.trips[id]) return "Tripped";
    if (!this.circuits[id]) return "Isolated";
    if (!this.mainOnline) return "Bus open";
    if (id.includes(".pv.") && !this.circuits.solar) return "Feed open";
    if (id === "lamps" || id === "dome" || id === "hvac" || id === "radar" || id === "weather" || id === "radio" || id === "cameras") {
      if (!auxiliary || (this.shedding && this.firstShed === id)) return "Shed";
      if (devices.some(d => feed(d) === id && !this.healthy[d])) return "Device fault";
    }
    return "Connected";
  }
  toggleBreaker(id: string) {
    this.circuits[id] = !this.circuits[id];
    if (!this.driveOnline) this.command("stop");
  }
  get motorBlocked() {
    return this.motorKW >= motorRating && this.extension !== Number(this.requested);
  }
  resetBreaker(id: string) {
    if (!this.trips[id]) return;
    if (id === "actuator" && this.motorBlocked) return;
    this.trips[id] = "";
  }
  get faultAlert() {
    if (this.trips.main) return "Main bus tripped";
    if (this.trips.actuator) return "Wing motors tripped";
    return Object.values(this.trips).some(Boolean) ? "Breaker tripped" : "";
  }
  charge = 52;
  #infinitePower=false;
  get infinitePower(){return this.#infinitePower;}
  set infinitePower(enabled:boolean){
    this.#infinitePower=enabled;
    if(enabled) this.charge=100;
  }
  reserve = false;
  #accelerationKW = 0;
  distance = 0;
  airportRoad = false;
  street = 0;
  destinationRoad = -1;
  destinationAt = 0;
  destinationBeatty = false;
  arrived = false;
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
    return !this.speed && !this.throttle && (!this.autopilot || this.pilotWaiting);
  }
  get stepsWaiting() {
    return this.autopilot && !this.stepsUp;
  }
  // Only the homeship has wings wide enough to hold the pilot back.
  get panelsWaiting() {
    return this.autopilot && (this.requested || this.extension > 0) && !isVan(this.#structure.plan);
  }
  // Engaged, but holding still until the front steps are up and the panels are in.
  get pilotWaiting() {
    return this.stepsWaiting || this.panelsWaiting;
  }
  // The pilot itself needs attention until the panels are told to retract.
  get pilotAlert() {
    return this.stepsWaiting || (this.panelsWaiting && this.requested);
  }
  toggleSteps() {
    if (this.canToggleSteps) this.stepsRequestedUp = !this.stepsRequestedUp;
  }
  autopilot = false;
  odometer = 0;
  cruise = 5;
  throttle = 0;
  trailerAngle = 0;
  steering = 0;
  lateral = 0;
  longitudinal = 0;
  blocked = false;
  clearance = 0;
  yaw = 0;
  turnStart = 0;
  spurOrigin = 0;
  manual(value: number, steering = 0) {
    if (!this.stepsUp || !this.driveOnline) return;
    this.throttle = Math.max(-1, Math.min(1, value));
    this.steering = Math.max(-1, Math.min(1, steering));
    if (this.throttle || this.steering) {
      this.autopilot = this.arrived = false;
      this.destinationRoad = -1;
    }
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
  command(control: "nav" | "solar" | "stop") {
    if (control !== "solar") this.steering = this.throttle = 0;
    if (control === "stop") {
      this.autopilot = false;
      this.speed = 0;
      this.#accelerationKW = 0;
    }
    if (control === "solar") this.requested = !this.requested;
    if (control === "nav" && this.driveOnline) {
      if(this.arrived) {
        this.destinationRoad=-1;
        this.arrived=false;
      }
      this.autopilot = !this.autopilot;
    }
  }
  get solar() { return this.solarOutput(); }
  private solarOutput(section?: string) {
    // Stowed wings keep their top sections in the sun. The rest join in as they slide clear.
    return this.clock.daylight
      ? (this.#sun ? this.#sun.irradiance / 1000 : Math.sin(((this.clock.hour - 6) * Math.PI) / 12)) * 1.6 *
        solarFraction(this.effective, this.#cover, solarPose(this.extension).slide, section)
      : 0;
  }
  get storedKWh() { return capacityKWh * this.charge / 100; }
  sectionKW(id: string) { return this.solarOutput(id) * kwPerPercentPerSecond; }
  get generationKW() { return this.solar * kwPerPercentPerSecond; }
  get driveKW() { return this.draw * kwPerPercentPerSecond + this.#accelerationKW; }
  get bus() {
    const air=this.air;
    const bus=balance(this.effective, this.enabled, this.storedKWh, this.generationKW,
      this.driveKW, this.extension !== Number(this.requested) ? this.motorKW : 0, this.reserve, air.kw,
      this.lights.cab==="White" ? .024 : this.lights.cab==="Red" ? .006 : 0,
      (this.lights.ceiling ? .12 : 0)+(this.lights.kitchen ? .04 : 0)+this.lights.bunks.length*.005);
    return {...bus,air};
  }
  get state() {
    if (!this.mainOnline) return this.trips.main ? "Main breaker tripped" : "Main isolated";
    if (!this.driveOnline) return "Traction isolated";
    if (!this.charge) return "Battery empty";
    if (!this.stepsUp) {
      if (this.stepsRequestedUp) return "Raising steps";
      return this.stairLift ? "Lowering steps" : "Raise steps to drive";
    }
    if (this.panelsWaiting) {
      if (!this.motorOnline && !this.cranked) return "Wing drive offline";
      return this.requested ? "Retract solar panels" : "Retracting solar panels";
    }
    if (this.autopilot) return "Cruising";
    if (this.throttle) return this.throttle > 0 ? "Forward" : "Reverse";
    if (this.speed) return "Braking";
    return this.bus.battery > 0 ? "Charging" : "Parked";
  }
  step(dt: number, routeLimit=Infinity, outside=15) {
    this.#outside=outside;
    if (!this.driveOnline || !this.charge) this.command("stop");
    else if (!this.stepsUp) {
      const engaged = this.autopilot;
      this.command("stop");
      this.autopilot = engaged;
    }
    const target = this.pilotWaiting ? 0 : this.autopilot
      ? Math.min(routeLimit,Math.max(0.5, Math.min(5, this.cruise)))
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
    this.shedding = this.storedKWh < (this.shedding ? 7 : 5);
    const moving = this.extension !== Number(this.requested);
    if (moving && this.motorOnline && this.charge > 0 && this.motorKW >= motorRating)
      this.trips.actuator = "motor";
    // Branch protection opens first. Only actual remaining loads reach the bus.
    let bus = this.bus;
    if (bus.load > mainRating) {
      this.peakFaultKW = bus.load;
      this.trips.main = "overload";
      this.command("stop");
      bus = this.bus;
    }
    // Manual backup prevents stranding an empty truck with its wings folded,
    // or a buried one with them out.
    if (this.mainOnline) this.reserve = !bus.auxiliary;
    const cranked = this.cranked;
    const travel = bus.powered && !cranked ? 3 : 15;
    if (this.motorOnline || cranked) this.extension = Math.max(
      0,
      Math.min(1, this.extension + ((this.requested ? 1 : -1) * dt) / travel),
    );
    // Limit the last stride to the energy remaining in this tick.
    const poweredTime = this.infinitePower ? dt : Math.min(dt, bus.runtime * secondsPerHour);
    this.distance += this.speed * poweredTime;
    this.odometer += Math.abs(this.speed) * poweredTime;
    const energy = this.storedKWh + bus.battery * dt / secondsPerHour;
    this.charge = this.infinitePower ? 100 : 100 * Math.min(capacityKWh, Math.max(0, energy)) / capacityKWh;
    if (!this.charge) this.command("stop");
    return bus.air.output;
  }
}
