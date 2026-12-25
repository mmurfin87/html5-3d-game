import { devices } from "./devices.ts";
import { menace, plight } from "./menace.ts";
import { routeNews } from "./route.ts";
import type { MovedGun } from "./records.ts";
import type { World } from "./world.ts";

// What everyone sees that a save has no need of, because the next tick would work
// it out again. A server sends this beside the save, and `Mirror` puts it back.

const tenth = (n: number) => Math.round(n * 10) / 10;
type Voyage = World["voyages"][number];

function residents({ henhouse, pack, crew, voices }: Voyage["household"]) {
  return {
    speech: voices.now,
    crew: crew.members.map(({ name }, i) => {
      const { job, waypoint, moving, arrived, paused, facing, choices } = crew.tasks[i];
      return {
        name, waypoint, moving, arrived: Number(arrived > 0), paused, facing,
        job: job && { id: job.id, kind: job.kind, label: job.label, critical: job.critical, seconds: job.seconds, face: job.face },
        choices: choices.map(({ label, score }) => ({ label, score: tenth(score) })),
      };
    }),
    pets: pack.tasks.map((t) => ({
      action: t.action, target: t.target, pet: t.pet, moving: t.moving, waiting: t.waiting, defending: t.defending, shelter: t.shelter,
      goal: t.goal, waypoint: t.waypoint, facing: t.facing, delight: t.delight, display: t.display, displayUntil: t.displayUntil,
      rival: t.rival, challenger: t.challenger, shakeSnow: t.shakeSnow, shakeWater: t.shakeWater, noticed: t.noticed,
      arrived: Number(t.arrived > 0), choices: t.choices.map((c) => ({ ...c, score: tenth(c.score) })), reaction: t.weather.reaction,
      // When things happened, or null for never.
      began: tenth(pack.time - t.age), climbedAt: t.climbedAt, shakeStart: t.shakeStart,
      lastBite: t.lastBite, lastBark: t.lastBark, lastPet: t.lastPet,
    })),
    birds: {
      roosting: henhouse.roosting, crowUntil: henhouse.crowUntil, pets: [...henhouse.pets],
      reactions: henhouse.reactions.map((r) => r.reaction ?? null),
    },
  };
}

function vehicle(voyage: Voyage) {
  const { id, craft, journey, household, battery, arsenal, outdoors } = voyage;
  const { doors, seats, consoles: { siren, monitors } } = craft;
  return {
    id,
    doors: doors.leaves.map(({ open, mode, manualOpen, secured, ajar }) => ({ open, mode, manualOpen, secured, ajar })),
    seats: seats.taking,
    guns: battery.stations.map(({ weapon: { cooldown, barrel } }) => [cooldown, barrel]) as [number, number][] | undefined, // Missing from older servers.
    aims: battery.stations.map(({ aim }) => [aim.y, aim.x]),
    // Guns from buildings that players have moved. Missing from older servers.
    moved: battery.stations.flatMap((s) => s.moved ? [{ gun: s.index, ...s.moved }] : []) as MovedGun[] | undefined,
    journey: journey.passing,
    // Where the autopilot is taking it. Missing from older servers.
    route: (routeNews(journey) ?? null) as ReturnType<typeof routeNews> | null | undefined,
    silenced: siren.acknowledged,
    monitors: { time: tenth(monitors.time), alerts: monitors.alerts, latest: monitors.latest, warning: monitors.warning,
      units: monitors.units.map(({ powered, advance, revision }) => ({ powered, advance, revision })) },
    rounds: arsenal.rounds.map(({ by, p, v, scale, age, spent }) => ({ by, p: { ...p }, v: { ...v }, scale, age, spent })),
    menace: menace(voyage),
    // What a developer has set from the consoles.
    enemies: outdoors.settings, faults: devices.filter((d) => !journey.healthy[d]), freePower: journey.infinitePower,
    ...residents(household),
  };
}

export function live(world: World) {
  const { band, voyages, players, climateRate } = world;
  return {
    band: { time: band.time, event: band.event },
    climateRate,
    supplies: world.supplies.record() as ReturnType<World["supplies"]["record"]> | undefined, // Missing from older servers.
    vehicles: voyages.map(vehicle),
    players: players.map((player) => {
      const { id, controls: { move, look, attention }, loadout: { drawn, pump, bolt, cooldown, loading, loadingFor } } = player;
      return { id, move, look, attention, hands: { drawn, pump, bolt, cooldown, loading, loadingFor }, plight: plight(player) };
    }),
  };
}
export type Live = ReturnType<typeof live>;
