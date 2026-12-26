import { bedCells } from "./beds.ts";
import { tune, type RadioSound } from "./radio.ts";
import { region } from "./region.ts";
import type { Rider } from "./riders.ts";
import { clearRoute, length, mapPose, roads } from "./route.ts";
import { Structure, Walker } from "./ship.ts";
import { Vehicle } from "./vehicle.ts";
import type { Surroundings, Voyage } from "./voyage.ts";
import { capacity, type Ammo } from "./weapons.ts";
import type { Supplies } from "./supply.ts";
import type { Moved } from "./ground.ts";
import type { World } from "./world.ts";
import { cellMetres } from "./worldScale.ts";

// What a save holds, and how to put it back. This works without a browser.

// How one browser was looking at the world. Only a game alone keeps this.
export type View = { overview: boolean; run: boolean; yaw: number; pitch: number; radioSound?: RadioSound };

function recordVehicle({ id, craft, journey: j, household, battery, surroundings }: Voyage, snowy: boolean) {
  const { structure, doors, snow, consoles: { channel, radar, mount, monitors } } = craft;
  return {
    id,
    layout: { ...structure.plan },
    // Where that is on the map, in its own units. The journey still decides
    // where a vehicle is, and an older save leaves this out.
    pose: mapPose(j, surroundings.mapped) as ReturnType<typeof mapPose> | undefined,
    journey: { ...j, switches: { ...j.switches }, lights: structuredClone(j.lights), controls: structuredClone(j.controls),
      rooms: { ...j.rooms }, frost: { ...j.frost }, trips: { ...j.trips }, circuits: { ...j.circuits }, throttle: 0, steering: 0 },
    // Road numbers can change with the map, so keep the names of those in use.
    roads: { street: roads[j.street]?.key ?? "", destination: roads[j.destinationRoad]?.key ?? "" },
    headlights: j.headlights,
    snow: snowy ? snow.snapshot() : [],
    // Doors standing open only matter while automatic opening is off.
    doors: { auto: doors.auto, open: doors.auto ? [] : doors.leaves
      .filter((d) => d.secured === "Open" || (!d.secured && d.manualOpen && !d.ajar)).map((d) => d.name) },
    channel,
    // These two are missing from older saves.
    ...{
      screens: { radar: { ...radar }, camera: { yaw: mount.yaw, pitch: mount.pitch, zoom: mount.zoom },
        monitors: monitors.units.map(({ mode, feed }) => ({ mode, feed })) },
      guns: battery.stations.map(({ weapon: { cans, heat, overheated } }) => ({ cans: structuredClone(cans), heat, overheated })),
      // The guns from buildings that players have moved, by number: where each stands, or who carries it.
      moved: battery.stations.flatMap((s) => s.moved ? [{ gun: s.index, ...structuredClone(s.moved) }] : []),
    } as { screens?: Screens; guns?: Gun[]; moved?: MovedGun[] },
    ...household.save() as Partial<ReturnType<typeof household.save>>,
  };
}
type Consoles = Vehicle["consoles"];
type Screens = { radar: Consoles["radar"]; camera: { yaw: number; pitch: number; zoom: number };
  monitors: Pick<Consoles["monitors"]["units"][number], "mode" | "feed">[] };
export type MovedGun = { gun: number } & (Moved | { by: string });
type Gun = { cans: { rounds: number; reload: number }[]; heat: number; overheated: boolean };

function recordPlayer({ player, walker: w }: Rider, vehicle: Voyage["id"]) {
  const { id, name, loadout } = player;
  return {
    id, name,
    // Everyone is aboard something so far. `at` is in that vehicle's cells.
    vehicle,
    // Missing from the first saves of this version.
    home: player.home as typeof player.home | undefined,
    // The last bed they slept in. Older saves have none.
    bed: player.bed as typeof player.bed | undefined,
    ...(player.away ? { away: true } : {}) as { away?: true },
    at: { ...w.p },
    // The storey of the building they are in, and any bridge they are standing on.
    ...(w.afoot ? { afoot: { storey: w.footing.storey, raised: w.footing.raised ?? 0 } } : {}) as { afoot?: { storey: number; raised: number } },
    route: w.route ? structuredClone(w.route) : null,
    // Anyone at a gun or lying down gets up.
    driving: w.vehicle.seats.seat(id) === "driver",
    stamina: w.stamina, exhausted: w.exhausted, recoveryDelay: w.recoveryDelay,
    ammo: { ...loadout.ammo } as Ammo | undefined,
  };
}
export type VehicleRecord = ReturnType<typeof recordVehicle>;
export type PlayerRecord = ReturnType<typeof recordPlayer>;

// A server tells of the snow in its own way, and leaves it out here.
export function record(world: World, view?: View, snowy = true) {
  const { clock, weather, voyages, fast, keepsRunning } = world;
  return {
    version: 2 as const,
    savedAt: Date.now(),
    world: {
      map: region as string,
      // How many metres a cell was. Saves from when it was half a metre leave this out.
      cell: cellMetres as number | undefined,
      // How many cells long a bed aboard was. Saves from when it was one leave this out.
      bed: bedCells as number | undefined,
      roads: { length, count: roads.length },
      clock: { hour: clock.hour, day: clock.day },
      weather: { ...weather, tuning: { ...weather.tuning }, strike: { ...weather.strike }, visibleStrike: { ...weather.visibleStrike }, cells: structuredClone(weather.cells) },
      fast, keepsRunning,
      supplies: world.supplies.record() as ReturnType<Supplies["record"]> | undefined, // Missing from older saves.
    },
    vehicles: voyages.map((v) => recordVehicle(v, snowy)),
    players: voyages.flatMap((v) => [...v.riders, ...v.resting].map((r) => recordPlayer(r, v.id))),
    ...(view ? { view } : {}),
  };
}
export type Save = ReturnType<typeof record>;

// Put a world back as `decode` read it. Vehicles and players already in it stay
// the same objects, so whatever is drawing them can carry on. Any others are added.
export function restore(world: World, save: Save, surroundings: Surroundings) {
  const { world: past, vehicles, players } = structuredClone(save);
  if (world.voyages.some((v) => !vehicles.some((r) => r.id === v.id)) || world.players.some((p) => !players.some((r) => r.id === p.id)))
    throw Error("That save belongs to a different world.");
  Object.assign(world.clock, past.clock);
  world.fast = past.fast;
  world.keepsRunning = past.keepsRunning;
  world.supplies.restore(past.supplies);
  world.weather.clearBoltTails();
  Object.assign(world.weather, past.weather);
  for (const r of vehicles) restoreVehicle(world, r, surroundings);
  world.take(); // Nothing from before the save happened.
  world.refresh();
  for (const { id } of players) for (const v of world.voyages) v.craft.seats.leave("driver", id);
  for (const r of players) restorePlayer(world, r);
  for (const { craft, aboard } of world.voyages) craft.doors.settle(aboard.map((w) => w.doorPosition));
}

function restoreVehicle(world: World, r: VehicleRecord, surroundings: Surroundings) {
  const voyage = world.voyages.find((v) => v.id === r.id) ?? world.launch(new Vehicle(new Structure(r.layout)), surroundings, r.id);
  const { craft: { snow, doors, consoles }, journey: j, household, battery, surroundings: { mapped } } = voyage;
  voyage.install(r.layout);
  clearRoute(j);
  Object.assign(j, r.journey);
  j.headlights = r.headlights;
  if (j.destinationRoad >= 0 && j.destinationBeatty !== mapped) {
    clearRoute(j);
    j.command("stop");
  }
  if (!mapped) Object.assign(j, { airportRoad: false, street: 0, turnStart: 0, spurOrigin: 0, longitudinal: 0 });
  snow.restore(r.snow);
  household.restore(r, world.clock.hour, world.weather.strike);
  doors.setAuto(r.doors.auto);
  for (const door of doors.leaves) door.manualOpen = r.doors.open.includes(door.name);
  consoles.channel = tune(r.channel);
  if (r.screens) {
    const { radar, camera, monitors } = r.screens, { count } = consoles.monitors;
    Object.assign(consoles.radar, radar);
    Object.assign(consoles.mount, camera);
    monitors.forEach(({ mode, feed }, side) => consoles.monitors.set(side, mode, feed < count ? feed : undefined));
  }
  for (const s of battery.stations) s.moved = undefined;
  for (const { gun, ...moved } of r.moved ?? []) if (battery.stations[gun]?.emplaced) battery.stations[gun].moved = structuredClone(moved);
  for (const { index, weapon } of battery.stations) {
    const { cans = [], heat = 0, overheated = false } = r.guns?.[index] ?? {};
    Object.assign(weapon, { heat, overheated });
    weapon.cans.forEach((can, i) => Object.assign(can, cans[i] ?? { rounds: capacity, reload: 0 }));
  }
}

function restorePlayer(world: World, r: PlayerRecord) {
  const player = world.players.find((p) => p.id === r.id) ?? world.join(r.name, r.id), voyage = world.voyages.find((v) => v.id === r.vehicle)!;
  player.name = r.name;
  player.home = r.home ?? r.vehicle;
  player.away = !!r.away;
  player.bed = r.bed;
  player.struggle.lost = undefined;
  let rider = [...voyage.riders, ...voyage.resting].find((x) => x.player === player);
  for (const { riders, resting } of world.voyages) for (const list of [riders, resting]) {
    const i = list.findIndex((x) => x.player === player);
    if (i >= 0) list.splice(i, 1);
  }
  if (!rider) {
    rider = voyage.board(player, new Walker({ ...r.at }, voyage.craft));
    voyage.riders.pop();
  }
  (r.away ? voyage.resting : voyage.riders).push(rider);
  const { walker } = rider;
  Object.assign(walker.p, r.at);
  walker.route = r.route ?? undefined;
  walker.trailerAngle = voyage.journey.trailerAngle;
  Object.assign(walker, { stamina: r.stamina, exhausted: r.exhausted, recoveryDelay: r.recoveryDelay });
  walker.arrive(r.afoot?.storey, r.afoot?.raised);
  walker.resetInput();
  if (r.driving) voyage.craft.seats.take("driver", r.id);
  voyage.arsenal.restore(player, r.ammo);
  voyage.bunk(player);
}
