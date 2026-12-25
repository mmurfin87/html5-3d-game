import * as T from "three";
import { Flock, type Eagle, type Quarry } from "./birds.ts";
import { everyEnemy, type EnemySettings } from "./enemySettings.ts";
import type { Emit } from "./events.ts";
import type { Ground } from "./ground.ts";
import type { CarSurface } from "./highway.ts";
import { horde, type Horde } from "./horde.ts";
import type { Household } from "./household.ts";
import { elevation } from "./model.ts";
import type { Obstacles } from "./obstacles.ts";
import type { Journey } from "./power.ts";
import type { Rider } from "./riders.ts";
import { alignedRoad, pavementLift, roadFrame, roadMotion } from "./route.ts";
import type { GroundTracks } from "./groundTracks.ts";
import { Snatch } from "./snatch.ts";
import type { SnowStats } from "./snowpack.ts";
import { captor, stepStruggles } from "./struggle.ts";
import type { Vehicle } from "./vehicle.ts";
import type { Weather } from "./weather.ts";
import { horizontalScale } from "./worldScale.ts";

// The enemies to start with. Leave them out for a world without any.
export type Enemies = { readonly settings: EnemySettings; on: boolean;
  readonly seed?: number; // What the horde does by chance follows from this.
  readonly most?: number; // Zombies and skitters at once.
  // See `horde`.
  readonly thrifty?: boolean;
  readonly strained?: () => boolean;
  readonly herds?: number };
type Scenery = { readonly mapped: boolean; readonly obstacles?: Obstacles; readonly tracks?: GroundTracks; readonly cars?: CarSurface[] };

const driving = ({ player, walker }: Rider) => walker.vehicle.seats.seat(player.id) === "driver";
const busy = ({ player, walker }: Rider) => !!walker.route || player.controls.attention === "menu" || player.controls.attention === "pause";

// The birds and enemies around one vehicle, and what they do to the players aboard.
export class Outdoors {
  readonly flock: Flock;
  readonly horde: Horde;
  // How the ground moved under the vehicle in the last tick, if that is known.
  motion?: T.Matrix4;
  readonly #craft: Vehicle;
  readonly #journey: Journey;
  readonly #riders: readonly Rider[];
  readonly #household: Household;
  readonly #ground: Scenery;
  readonly #land?: Ground;
  readonly #settings: EnemySettings;
  readonly #emit: Emit;
  #road?: ReturnType<typeof roadFrame>;
  constructor(craft: Vehicle, journey: Journey, riders: readonly Rider[], household: Household, ground: Scenery, emit: Emit, enemies?: Enemies, land?: Ground) {
    const { settings, on, seed = Math.floor(Math.random() * 2 ** 32), most, thrifty, strained, herds }: Enemies = enemies ?? { settings: everyEnemy(), on: false };
    this.#craft = craft;
    this.#journey = journey;
    this.#riders = riders;
    this.#household = household;
    this.#ground = ground;
    this.#land = land;
    this.#settings = settings;
    this.#emit = emit;
    this.flock = new Flock(settings.eagles);
    this.horde = horde(craft.structure, on ? undefined : [], (source) => household.gunshot(source), this.flock.eagles, settings, emit, { seed, most, thrifty, strained, herds });
    this.enable(on);
  }
  #on = false;
  // Which kinds come, and in what numbers. The consoles change these.
  get settings() { return this.#settings; }
  get on() { return this.#on; }
  // On a copy of a server's world, which says when this changes.
  set on(on) { this.#on = on; }
  // Turn enemies on or off, or take up changes to the settings.
  enable(on: boolean) {
    this.#on = on;
    for (const { player: { struggle } } of this.#riders)
      if (struggle.attacker && (!on || !this.#settings[`${captor(struggle.attacker)}s`].enabled)) struggle.step(0, this.horde.voices, false);
    this.horde.setEnemies(on);
  }
  // Note where the vehicle is before it moves.
  mark() { this.#road = roadFrame(this.#journey, this.#ground.mapped); }
  #slid() {
    const { mapped } = this.#ground, motion = this.#road && roadMotion(this.#road, this.#journey, mapped);
    if (motion && mapped) {
      motion.elements[12] *= horizontalScale;
      motion.elements[14] *= horizontalScale;
    }
    return motion;
  }
  // Creatures move in the vehicle's frame, and the scenery is registered on the map.
  #scenery() {
    const { mapped, obstacles } = this.#ground, j = this.#journey, scale = mapped ? horizontalScale : 1;
    if (!obstacles) return;
    const toRoad = roadFrame(j, mapped).view.invert(), point = new T.Vector3();
    const pavement = mapped ? pavementLift(alignedRoad(j), j.distance - j.spurOrigin) : 0;
    return (x: number, z: number) => {
      point.set(x / scale, 0, z / scale).applyMatrix4(toRoad);
      return obstacles.stops(point.x, point.z - (mapped ? 0 : j.distance), .25 / scale, pavement);
    };
  }
  // `travel` is how far the vehicle moved this tick, in its own units.
  step(dt: number, travel: number, { local: { surface, gust, funnel } }: Weather, timings?: SnowStats) {
    const j = this.#journey, { doors, snow } = this.#craft, storm = { funnel, distance: j.distance };
    const motion = this.motion = this.#slid();
    if (motion) for (const { walker } of this.#riders) walker.slide(motion);
    this.#birds(dt, motion, storm);
    // In the driver's seat, climbing stairs or in a menu, there is nobody to pounce on.
    // Nobody can follow them upstairs in a building, unless it is one whose stairs the dead can find.
    // A gun is no shelter, and nor is a landing, where one of them stands.
    const people = this.#riders.map((rider) => ({ rider, available: !rider.player.struggle.lost && !busy(rider) && !driving(rider) && !(rider.walker.upstairs && !rider.walker.site?.climbed) }));
    this.horde.step(dt, travel, j.stairLift === 0 && j.speed === 0, this.#ground.tracks, snow.deposits, timings,
      // Nothing takes any more interest in the dead.
      people.filter(({ rider }) => !rider.player.struggle.lost).map(({ rider: { player: { id, struggle }, walker }, available }) =>
        ({ ...walker.p, id, guarded: !available || struggle.active || struggle.cooldown > 0, storey: walker.footing.storey, rise: walker.lift })),
      j.speed, doors, {
        ...storm, cars: this.#ground.cars ?? [], gust: { east: surface.east * gust, forward: surface.forward * gust },
        impact: (x) => this.#emit({ is: "impact", x }),
      }, motion, this.#household.prey, this.#scenery(), this.#land);
    if (people.some(({ rider }) => rider.player.lag)) this.horde.remember(dt);
    stepStruggles(dt, this.horde.voices, people.map(({ rider: { player: { id, struggle }, walker }, available }) =>
      ({ id, struggle, at: walker.p, available, doors, rise: walker.lift })));
    // Whatever has caught a gunner drags them off the gun.
    for (const { player: { id, struggle, controls } } of this.#riders) if (struggle.helpless) {
      this.#craft.seats.vacate(id);
      controls.halt();
    }
    for (const rider of this.#riders) this.#lose(rider, dt);
    for (const { attacker, victim } of this.horde.blows) {
      const hurt = people.find(({ rider: { player }, available }) => player.id === victim && available && !player.struggle.active)?.rider;
      this.#emit({ is: "blow", at: { x: attacker.x, z: attacker.z }, hit: !!victim, dazed: hurt?.player.id });
      // Knocked back a step by the blow, unless there is a gun to hold on to.
      if (!hurt || this.#craft.seats.seat(hurt.player.id)?.startsWith("gun:")) continue;
      const { walker } = hurt, { p } = walker, push = .5 / Math.max(.1, Math.hypot(attacker.x - p.x, attacker.z - p.z));
      walker.shove((p.x - attacker.x) * push, (p.z - attacker.z) * push);
    }
  }
  // See to someone who did not get loose.
  #lose({ player: { id, struggle: { lost } }, walker }: Rider, dt: number) {
    if (!lost) return;
    if (!lost.elapsed) {
      if (lost.raptor) lost.flight = new Snatch(lost.raptor as Eagle, walker.p, 0);
      this.#emit({ is: "lost", who: id, by: lost.by });
    }
    lost.flight?.step(dt);
    lost.elapsed += dt;
  }
  #birds(dt: number, motion: T.Matrix4 | undefined, storm: Parameters<Flock["step"]>[3]) {
    const { flock } = this, riders = this.#riders;
    const event = flock.step(dt, [
      ...riders.filter((r) => r.walker.exposed && !driving(r) && !r.player.struggle.helpless).map((r): Quarry => ({
        victim: r.walker.p, kind: "player", feet: new T.Vector3(r.walker.p.x, elevation(r.walker.height) + r.walker.lift, r.walker.p.z),
        guarded: r.player.struggle.cooldown > 0 || busy(r),
      })),
      ...this.#household.quarries,
    ], motion, storm);
    let who: Rider | undefined;
    for (const eagle of flock.eagles.live) {
      const caught = eagle.clutching && riders.find((r) => r.walker.p === eagle.catch!.victim);
      if (!caught || caught.player.struggle.attacker === eagle) continue;
      caught.player.struggle.seize(eagle);
      who = caught;
    }
    if (event === "call") this.#emit({ is: "scream" });
    if (event === "latch") this.#emit({ is: "latch", who: who?.player.id });
    if (event === "peck") for (const { player, walker } of riders)
      if (flock.pecked.has(walker.p)) this.#emit({ is: "pecked", who: player.id });
  }
}
