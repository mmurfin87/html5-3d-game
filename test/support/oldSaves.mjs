import { length, roads } from "../../src/route.ts";
import { decode as read } from "../../src/saves.ts";

// Version 1 saves, as the game last wrote them. Only tests still make these.
export function capture(j, w, weather, settings, dogs, flock, crew) {
  return {
    version: 1, perimeterStairs: true, westboundExpress: true, savedAt: Date.now(),
    map: { length, count: roads.length, street: roads[j.street]?.key, destination: roads[j.destinationRoad]?.key ?? "" },
    layout: { ...w.structure.plan },
    journey: { ...j, switches: { ...j.switches }, lights: structuredClone(j.lights), controls: structuredClone(j.controls), rooms: { ...j.rooms },
      frost: { ...j.frost }, trips: { ...j.trips }, circuits: { ...j.circuits }, throttle: 0, steering: 0, hour: j.clock.hour, day: j.clock.day },
    weather: { ...weather, tuning: { ...weather.tuning }, snow: w.vehicle.snow.snapshot(), strike: { ...weather.strike }, cells: structuredClone(weather.cells) },
    settings,
    ...(flock ? { flock } : {}), ...(dogs ? { dogs } : {}), ...(crew ? { crew } : {}),
    player: { ...w.p },
    ...(w.afoot ? { afoot: { storey: w.footing.storey, raised: w.footing.raised ?? 0 } } : {}),
    route: w.route ? structuredClone(w.route) : null,
    autoDoors: w.doors.auto,
    openDoors: w.doors.auto ? [] : w.doors.leaves
      .filter((d) => d.secured === "Open" || (!d.secured && d.manualOpen && !d.ajar)).map((d) => d.name),
    stamina: w.stamina, exhausted: w.exhausted, recoveryDelay: w.recoveryDelay,
  };
}

// Lay a save out as version 1 did, so tests can compare what went in with what
// came back.
export function flatten({ savedAt, world, vehicles: [v], players: [p], view }) {
  const { length, count } = world.roads;
  return {
    version: 1, perimeterStairs: true, westboundExpress: true, savedAt,
    map: { length, count, ...v.roads },
    layout: v.layout, journey: { ...v.journey, ...world.clock }, weather: { ...world.weather, snow: v.snow },
    settings: { overview: view.overview, fast: world.fast, run: view.run, seated: p.driving, channel: v.channel, headlights: v.headlights,
      cabLight: v.journey.lights.cab !== "Off", yaw: view.yaw, pitch: view.pitch,
      ...(p.ammo ? { ammo: p.ammo } : {}), ...(view.radioSound ? { radioSound: view.radioSound } : {}) },
    ...(v.flock ? { flock: v.flock } : {}), ...(v.dogs ? { dogs: v.dogs } : {}), ...(v.crew ? { crew: v.crew } : {}),
    player: p.at, ...(p.afoot ? { afoot: p.afoot } : {}), route: p.route, autoDoors: v.doors.auto, openDoors: v.doors.open,
    stamina: p.stamina, exhausted: p.exhausted, recoveryDelay: p.recoveryDelay,
  };
}
export const decode = (raw) => flatten(read(raw));
