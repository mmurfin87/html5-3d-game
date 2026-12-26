import * as T from "three";
import { clearRange, nearestTarget } from "./autoAim.ts";
import { Battery } from "./battery.ts";
import { clearFlight } from "./birds.ts";
import { spots } from "./bodies.ts";
import type { Arms, Controls } from "./commands.ts";
import type { Emit } from "./events.ts";
import { roadHeight } from "./exterior.ts";
import type { Ground } from "./ground.ts";
import type { Horde } from "./horde.ts";
import { bodyScale, elevation, eyeScale, ridgeRise, rise } from "./model.ts";
import type { Player } from "./player.ts";
import type { Rider } from "./riders.ts";
import { open } from "./ship.ts";
import { eyes } from "./stance.ts";
import type { Vehicle } from "./vehicle.ts";
import { Loadout, type Ammo, type Handheld, type Source } from "./weapons.ts";

export type Targets = Pick<Horde, "voices" | "raiders" | "gunshot" | "hit" | "shove" | "blast" | "airburst">;
type Holder = Pick<Rider, "player" | "walker">;
const floors = [0, rise, 2 * rise, 2 * rise + ridgeRise];
const radius = 4;
const pellets = 20, pelletSpread = .036;
const shoveReach = 2 / 1.8; // Two metres, in road units.
const forward = new T.Vector3(0, 0, -1);
// How many each player can have in the air. Two rapid magazines can still be airborne after a reload.
export const most = 16;
const fading = .39; // Seconds a blast stays in the air.

// A grenade in flight, and then its blast, `age` seconds on from either start.
export type Round = { readonly by: string; readonly p: T.Vector3; readonly v: T.Vector3; readonly scale: number;
  readonly land?: Pick<Ground, "sight">; // With walls it can land against, if thrown from the ground.
  age: number; spent: boolean };

export const handheld = (from?: Source): Handheld | undefined => from === "shotgun" || from === "rifle" ? from : undefined;
// In first person, zombies are drawn larger to stay level with people.
const sizeFor = (look: Controls["look"]) => look.auto ? bodyScale : eyeScale;

// The weapons players carry, and the grenades they launch by hand or from a gun mount.
export class Arsenal {
  readonly rounds: Round[] = [];
  readonly #craft: Vehicle;
  readonly #battery: Battery;
  #targets: Targets;
  readonly #emit: Emit;
  readonly #riders: readonly Holder[];
  constructor(craft: Vehicle, riders: readonly Holder[], battery: Battery, targets: Targets, emit: Emit = () => {}) {
    this.#craft = craft;
    this.#riders = riders;
    this.#battery = battery;
    this.#targets = targets;
    this.#emit = emit;
  }
  // On a copy of a server's world, shots only look and sound like it. The server
  // decides what they do.
  disarm() {
    const real = this.#targets;
    this.#targets = { get voices() { return real.voices; }, get raiders() { return real.raiders; },
      gunshot() {}, hit: () => false, shove() {}, blast() {}, airburst: () => false };
  }
  // What this player would fire or load. `free` is whether their hands are free
  // for the weapon they carry.
  source(player: Player, free: boolean): Source | undefined {
    const station = this.#battery.held(player);
    if (station?.weapon.aa) return;
    if (station) return station.weapon.twin ? station.site.x < 0 ? "port" : "starboard" : "rail";
    if (free) return player.loadout.drawn;
  }
  // The same, judged by what they are really doing.
  supply(player: Player) { return this.source(player, this.#ready(player)); }
  #ready({ controls, struggle, id }: Player) {
    return controls.attention === "ship" && !struggle.helpless && this.#craft.seats.seat(id) !== "driver";
  }
  // Where a player's shot starts and which way it goes. From above, their weapon
  // finds its own target.
  sight({ player, walker }: Holder, look = player.controls.look) {
    const origin = new T.Vector3(), aim = new T.Quaternion(), station = this.#battery.held(player);
    if (station) return { origin: origin.copy(station.post.origin), aim: station.turn(aim), target: undefined };
    aim.setFromEuler(new T.Euler(look.pitch, look.yaw, 0, "YXZ"));
    if (!look.auto) return { origin: origin.copy(eyes(walker, player.id) as T.Vector3), aim, target: undefined };
    origin.set(walker.p.x, elevation(walker.height) + walker.lift + .75, walker.p.z);
    let target = nearestTarget(origin, walker, this.#targets.voices);
    if (walker.exposed) for (const raider of this.#targets.raiders) {
      const range = origin.distanceTo(raider.p);
      if (raider.hp && range < (target ? origin.distanceTo(target) : 32) && clearFlight(origin, raider.p) && clearRange(origin, raider.p, walker) >= range)
        target = raider.p;
    }
    if (target) aim.setFromUnitVectors(forward, new T.Vector3().subVectors(target, origin).normalize());
    return { origin, aim, target };
  }
  // What this player's commands do.
  arms(holder: Holder): Arms {
    const { player } = holder, station = () => this.#battery.held(player);
    return {
      emplaced: (walker, gun) => {
        const s = this.#battery.stations[gun];
        return !!s?.emplaced && !walker.route && this.#battery.reach(walker, s);
      },
      carry: (walker) => { this.#battery.carry(walker, player); },
      emplace: (walker, yaw) => { this.#battery.emplace(walker, player, yaw); },
      train: (yaw, pitch) => { station()?.train(yaw, pitch); },
      // Holding the trigger keeps the rifle firing. A mounted gun fires in its own step.
      trigger: (held) => {
        const { controls } = player;
        if (!held || station()) {
          controls.trigger = held;
          return;
        }
        const weapon = handheld(this.supply(player));
        controls.trigger = weapon === "rifle";
        if (weapon) this.#discharge(holder, weapon);
      },
      launch: () => this.#launch(holder),
      reload: () => {
        const from = this.supply(player);
        station()?.weapon.replaceCan();
        if (from) player.loadout.reload(from);
      },
    };
  }
  #discharge(holder: Holder, weapon: Handheld) {
    const { player, walker } = holder, { look } = player.controls, targets = this.#targets, scale = sizeFor(look);
    if (!player.loadout.shoot(weapon)) return;
    const { origin, aim } = this.sight(holder);
    targets.gunshot(origin);
    this.#emit({ is: "shot", who: player.id, weapon });
    // Fire one ray from the sight, turned aside by a small slope.
    const bullet = (angle: number, spread: number, range: number) => {
      const direction = new T.Vector3(Math.cos(angle) * spread, Math.sin(angle) * spread, -1).applyQuaternion(aim).normalize();
      const along = (distance: number) => origin.clone().addScaledVector(direction, distance), end = along(range);
      targets.hit(origin, look.auto ? along(clearRange(origin, end, walker)) :
        walker.afoot && walker.ground ? along(walker.ground.sight(origin, end)) : end, scale,
        // A weapon that finds its own target needs no allowance.
        look.auto ? 0 : player.lag);
    };
    if (weapon === "rifle") {
      const angle = Math.random() * 2 * Math.PI, spread = .01 * Math.sqrt(Math.random());
      return bullet(angle, spread, 60);
    }
    for (let i = 0; i < pellets; i++) bullet(i * 2.4, pelletSpread * Math.sqrt(i), 32);
    // The blast does not carry through walls and closed doors.
    targets.shove(origin, forward.clone().applyQuaternion(aim), shoveReach,
      (p) => clearRange(origin, p, walker) >= origin.distanceTo(p), scale);
  }
  #launch(holder: Holder) {
    const { player, walker } = holder, from = this.supply(player);
    if (!from || this.rounds.filter((r) => r.by === player.id).length >= most || !player.loadout.launch(from)) return;
    const { origin, aim, target } = this.sight(holder), v = new T.Vector3();
    if (target) {
      const time = Math.max(.1, origin.distanceTo(target) / 14);
      v.subVectors(target, origin).divideScalar(time);
      v.y += 6 * time;
    } else {
      v.copy(forward).applyQuaternion(aim).multiplyScalar(from === "rifle" ? 24 : 33);
      v.y += from === "rifle" ? 2 : 1;
    }
    this.rounds.push({ by: player.id, land: walker.afoot ? walker.ground : undefined, p: origin.clone(), v, scale: handheld(from) ? sizeFor(player.controls.look) : 1, age: 0, spent: false });
    this.#emit({ is: "shot", who: player.id, weapon: "grenade" });
    this.#targets.gunshot(origin);
  }
  step(dt: number, scroll: number) {
    for (const holder of this.#riders) this.handle(holder, dt);
    this.fly(dt, scroll);
  }
  // Load what a player holds, and keep it firing.
  handle(holder: Holder, dt: number) {
    const { player } = holder, from = this.supply(player);
    player.loadout.step(dt, from);
    if (this.#battery.held(player)) return;
    if (from !== "rifle") player.controls.trigger = false;
    if (player.controls.trigger) this.#discharge(holder, "rifle");
  }
  // Move the grenades in the air. On a copy of a server's world, only those of `mine`
  // go off by themselves.
  fly(dt: number, scroll: number, mine?: string) {
    const { plan } = this.#craft.structure, targets = this.#targets;
    for (const r of [...this.rounds]) {
      r.age += dt;
      if (mine && r.by !== mine) {
        if (r.spent) continue;
        r.v.y -= 12 * dt;
        r.p.addScaledVector(r.v, dt);
        continue;
      }
      if (r.spent) {
        if (r.age >= fading) this.rounds.splice(this.rounds.indexOf(r), 1);
        continue;
      }
      const { p, v } = r, oldY = p.y, from = p.clone();
      v.y -= 12 * dt;
      p.addScaledVector(v, dt);
      if (p.y < 0) p.z += scroll;
      // It lands against the walls of buildings, but flies in through their windows.
      const landed = p.y <= roadHeight || !!r.land && r.land.sight(from, p) < from.distanceTo(p) - 1e-6 || floors.some((y, d) =>
        oldY >= y && p.y <= y && open(d, Math.round(p.x), Math.round(p.z), plan));
      if (!landed && r.age < 3 && !targets.voices.some((a) => !a.delay &&
        a.centers[0].distanceToSquared(p) < 16 && spots(a, r.scale).some((c) => c.distanceToSquared(p) < .24))) continue;
      r.spent = true;
      r.age = 0;
      this.#emit({ is: "blast", at: p.clone(), by: "grenade" });
      targets.blast(p, radius);
      targets.gunshot(p);
    }
  }
  // As a save left a player: nothing drawn, and nothing in the air.
  restore(player: Player, ammo?: Ammo) {
    player.controls.trigger = false;
    player.loadout = new Loadout();
    if (ammo) player.loadout.ammo = { ...ammo };
    this.rounds.length = 0;
  }
}
