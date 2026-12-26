import { headingOf } from "./beds.ts";
import { feedModes, radarRanges, radarViews, type FeedMode, type Radar } from "./consoles.ts";
import { definitionOf } from "./definitions.ts";
import type { Device } from "./devices.ts";
import { select, type Target } from "./furniture.ts";
import { modes } from "./hvac.ts";
import type { Navigator } from "./navigator.ts";
import type { Player } from "./player.ts";
import type { Journey } from "./power.ts";
import { channels } from "./radio.ts";
import { priorities, type Priority } from "./protection.ts";
import type { Voyage } from "./voyage.ts";
import { tile, type Layout, type Walker } from "./ship.ts";
import { directions } from "./staircase.ts";
import { roomAt, type Room } from "./thermal.ts";

// What the switches and dials around a vehicle do. Each command gives the setting
// it wants, so two people who press the same switch at once agree on the result.
export type PanelCommand =
  // Lasts until the next one. The driver's controls, or the sliders beside them.
  | { do: "steer"; throttle: number; steering: number }
  | { do: "stop" }
  | { do: "pilot"; on: boolean }
  | { do: "steps"; up: boolean }
  | { do: "panels"; out: boolean }
  | { do: "cruise"; speed: number }
  | { do: "headlights"; to: Headlights }
  | { do: "cabLight"; to: CabLight }
  // The ceiling, the kitchen, or a reading lamp by its bed's "x,z".
  | { do: "light"; name: string; on: boolean }
  // An instrument, the radio or a camera monitor.
  | { do: "device"; id: Device; on: boolean }
  | { do: "breaker"; id: string; closed: boolean }
  | { do: "resetBreaker"; id: string }
  | { do: "shedFirst"; id: Priority }
  | { do: "climate"; room: Room; target?: number; mode?: typeof modes[number]; vent?: boolean }
  // The screens everyone shares.
  | { do: "tune"; channel: number }
  | { do: "radar"; view?: Radar["view"]; range?: Radar["range"] }
  | { do: "silence" }
  // Set the left (0) or right (1) camera monitor, or nudge the roof camera.
  | { do: "monitor"; side: 0 | 1; mode: FeedMode; feed?: number }
  | { do: "roofCamera"; pan: number; tilt: number; zoom: number }
  | { do: "destination"; road: number; at: number }
  | { do: "clearDestination" };

export const headlightSettings = ["Auto", "On", "Off"] as const;
export type Headlights = typeof headlightSettings[number];
export const cabLights = ["Off", "White", "Red"] as const;
export type CabLight = typeof cabLights[number];
// The setting after this one, starting again at the end.
export function next<T>(settings: readonly T[], now: T) {
  return settings[(settings.indexOf(now) + 1) % settings.length];
}

// Where each room's thermostat hangs, and how far away it can be used.
export const thermostatSites: Readonly<Record<Room, { deck: number; x: number; z: number }>> = {
  Engineering: { deck: -1, x: -1.6, z: -9.21 },
  Cab: { deck: 0, x: -1, z: -7.65 },
  Storage: { deck: 0, x: -2, z: -7.36 },
  Habitat: { deck: 1, x: -2, z: -7.36 },
  Greenhouse: { deck: 2, x: -2, z: -7.36 },
};
export const thermostatReach = 2.2;

// The Habitat's light switches. A player sees them from up to `lightReach` away.
export const lightSites = {
  main: { x: -.52, z: -7.43 },
  kitchen: { x: .52, z: -7.43 },
  hall: { x: -.85, z: -1.92 },
};
export const lightReach = 2.05;
export const hasHallSwitch = (plan: Layout) => tile(1, -1, -2, plan) === "wall";

type At = { x: number; z: number };
const within = (a: At, b: At, reach: number) => Math.hypot(a.x - b.x, a.z - b.z) <= reach;

type Operator = { readonly player: Player; readonly walker: Walker; readonly journey: Journey;
  readonly ship: Pick<Voyage, "muster">;
  readonly navigator: Pick<Navigator, "go" | "clear"> };

// The driver reaches every panel in the cab without getting up.
export function atStation({ player, walker }: Pick<Operator, "player" | "walker">, ...stations: Target[]) {
  return !walker.route && (walker.vehicle.seats.occupant("driver") === player.id ||
    stations.some((id) => select(walker.p, undefined, id) === id));
}
export function atSwitchboard({ p, route, side }: Walker) {
  return !route && !side && p.deck === -1 && p.z >= -9.5 && p.z < -7.5;
}
function atThermostat(walker: Walker, room: Room) {
  if (atSwitchboard(walker)) return true;
  return !walker.route && roomAt(walker.snowPosition) === room &&
    within(walker.p, thermostatSites[room], thermostatReach);
}
function atLight({ p, route, structure: { plan } }: Walker, name: string) {
  if (route || p.deck !== 1) return false;
  const sites: At[] = [];
  if (name === "ceiling") sites.push(lightSites.main, ...hasHallSwitch(plan) ? [lightSites.hall] : []);
  else if (name === "kitchen") sites.push(lightSites.kitchen);
  else {
    const [x, z] = name.split(",").map(Number);
    const heading = name === x + "," + z && headingOf(tile(1, x, z, plan));
    // To the right of the reading lamp, seen from the foot of the bed.
    if (heading) {
      const { x: dx, z: dz } = directions[heading];
      sites.push({ x: x + .39 * dx + .21 * dz, z: z + .39 * dz - .21 * dx });
    }
  }
  // Half a switch wider than the view reaches.
  return sites.some((at) => within(p, at, lightReach + .15));
}

// Move the driving controls, or let go of them. Whoever pushed them can always let
// go, even after being dragged away.
export function steer(who: Operator, throttle: number, steering: number) {
  const { player: { id, controls, struggle }, walker, journey } = who;
  if (![throttle, steering].every(Number.isFinite)) return;
  let pushing = !!(throttle || steering);
  const allowed = !struggle.helpless && atStation(who, "nav") && !walker.vehicle.seats.taken("driver", id);
  if (!allowed && (pushing || !controls.steering)) return;
  if (pushing && !who.ship.muster()) {
    pushing = false;
    throttle = steering = 0;
  }
  controls.steering = pushing;
  journey.manual(throttle, steering);
}

// Work a switch or dial, or do nothing if this player cannot reach it.
export function operate(who: Operator, command: Exclude<PanelCommand, { do: "steer" }>) {
  const { walker, journey: j, navigator } = who, { consoles } = walker.vehicle;
  switch (command.do) {
    case "stop":
      if (atStation(who, "nav", "map")) j.command("stop");
      return;
    case "pilot":
      if (atStation(who, "nav", "map") && command.on !== j.autopilot &&
        (!command.on || who.ship.muster())) j.command("nav");
      return;
    case "steps":
      if (atStation(who, "nav", "map") && definitionOf(walker.structure.plan).steps &&
        command.up !== j.stepsRequestedUp) j.toggleSteps();
      return;
    case "panels":
      if (atStation(who, "solar") && command.out !== j.requested) j.command("solar");
      return;
    case "cruise":
      if (atStation(who, "nav") && Number.isFinite(command.speed)) j.cruise = Math.max(.5, Math.min(5, command.speed));
      return;
    case "headlights":
      if (atStation(who, "dash") && headlightSettings.includes(command.to)) j.headlights = command.to;
      return;
    case "cabLight":
      if (atStation(who, "dash") && cabLights.includes(command.to)) j.lights.cab = command.to;
      return;
    case "light": {
      const { name, on } = command, { lights } = j;
      if (!atLight(walker, name)) return;
      if (name === "ceiling" || name === "kitchen") lights[name] = on;
      else lights.bunks = [...lights.bunks.filter((id) => id !== name), ...on ? [name] : []];
      return;
    }
    case "device": {
      const { id, on } = command;
      const station = id === "radio" || id === "cameraLeft" || id === "cameraRight" ? "radio" : "weather";
      if (Object.hasOwn(j.switches, id) && atStation(who, station)) j.switches[id] = on;
      return;
    }
    case "breaker":
      if (atSwitchboard(walker) && Object.hasOwn(j.circuits, command.id) && command.closed !== j.circuits[command.id])
        j.toggleBreaker(command.id);
      return;
    case "resetBreaker":
      if (atSwitchboard(walker) && Object.hasOwn(j.trips, command.id)) j.resetBreaker(command.id);
      return;
    case "shedFirst":
      if (atSwitchboard(walker) && priorities.includes(command.id)) j.firstShed = command.id;
      return;
    case "climate": {
      const { room, target, mode, vent } = command;
      if (!Object.hasOwn(thermostatSites, room) || !atThermostat(walker, room)) return;
      const zone = j.controls[room];
      if (target !== undefined && Number.isFinite(target)) zone.target = Math.max(5, Math.min(30, Math.round(target)));
      if (mode !== undefined && modes.includes(mode)) zone.mode = mode;
      if (vent !== undefined) zone.vent = vent;
      return;
    }
    case "tune": {
      const { channel } = command;
      if (atStation(who, "radio") && Number.isInteger(channel) && channel >= 1 && channel <= channels) consoles.channel = channel;
      return;
    }
    case "radar": {
      const { view, range } = command, { radar } = consoles;
      if (!atStation(who, "weather")) return;
      if (view !== undefined && radarViews.includes(view)) radar.view = view;
      if (range !== undefined && radarRanges.includes(range)) radar.range = range;
      return;
    }
    case "silence":
      if (atStation(who, "weather")) consoles.siren.clear();
      return;
    case "monitor": {
      const { side, mode, feed } = command, { monitors } = consoles;
      if (!atStation(who, "radio") || side !== 0 && side !== 1 || !feedModes.includes(mode)) return;
      if (feed !== undefined && !(Number.isInteger(feed) && feed >= 0 && feed < monitors.count)) return;
      monitors.set(side, mode, feed);
      return;
    }
    case "roofCamera": {
      const { pan, tilt, zoom } = command, { monitors, mount } = consoles, { roofFeed } = monitors;
      if (!atStation(who, "radio") || ![pan, tilt, zoom].every((n) => n === -1 || n === 0 || n === 1)) return;
      // Someone has to be watching it, and a warning steers it instead.
      if (monitors.warning || !monitors.available(roofFeed) || !monitors.units.some((u) => u.feed === roofFeed)) return;
      if (j.auxiliaryFeed("cameras")) mount.turn(pan, tilt, zoom);
      return;
    }
    case "destination":
      if (atStation(who, "map")) void navigator.go({ road: command.road, at: command.at });
      return;
    case "clearDestination":
      if (atStation(who, "map")) navigator.clear();
  }
}
