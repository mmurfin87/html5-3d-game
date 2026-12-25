import * as T from "three";
import type { Ground } from "./ground.ts";
import type { Emit } from "./events.ts";
import { definitionOf } from "./definitions.ts";
import { Gunner, down, foes, up, type Foe, type Raider } from "./gunner.ts";
import { stationName, truckGuns, withinReach, type GunSite } from "./gunSites.ts";
import { isPlayer, type Player } from "./player.ts";
import type { Rider } from "./riders.ts";
import type { Seat } from "./seats.ts";
import { roadHeight } from "./exterior.ts";
import { roofDeck, type Walker } from "./ship.ts";
import type { Vehicle } from "./vehicle.ts";
import type { Moved } from "./ground.ts";
import { Weapon } from "./weapons.ts";

// What a shot can do to whatever is outside.
export type Range = {
  gunshot(source: { x: number; z: number }): void;
  hit(start: T.Vector3, end: T.Vector3, scale?: number, ago?: number): unknown;
  airburst?(path: T.Line3, radius: number): boolean;
  blast?(center: T.Vector3, radius: number): void;
  readonly voices?: readonly Foe[];
  readonly raiders?: readonly Raider[];
};
export const pivot = 1.08; // How far above its base a gun turns.
const kick = 0.34; // How far it slides back per second left before the next shot.
const flakRange = 40, flakRadius = 5;

// Where each barrel is, across the gun and then forward of its pivot.
export function barrels({ aa, twin, paired }: Weapon) {
  const across = aa === "quad" ? [-.36, -.15, .15, .36] : aa ? [-.23, .23] : twin ? [-.135, .135] : paired ? [-.14, .14] : [0];
  return across.map((x) => new T.Vector3(x, -0.185, aa ? -1.67 : -1.17));
}
// A round's place in the sight frame frozen at the instant of firing. It loses the
// barrel offset over the first 12 units, then follows the sight ray.
export function tracerPoint(out: T.Vector3, muzzle: T.Vector3, travel: number) {
  const offset = Math.max(0, 1 - travel / 12);
  return out.set(muzzle.x * offset, muzzle.y * offset, muzzle.z - travel);
}

const blank: Range = { gunshot() {}, hit: () => false };
const upward = new T.Vector3(0, 1, 0);
// One gun mount. Its angles are relative to the way it faces at rest.
export class Station {
  readonly index: number;
  readonly site: GunSite;
  readonly seat: Seat;
  readonly weapon: Weapon;
  readonly aim = new T.Euler(0, 0, 0, "YXZ");
  readonly post;
  readonly barrels: T.Vector3[];
  // One that stands in a building has no place until that building is near.
  readonly emplaced: boolean;
  placed = true;
  // Where a player has stood it since, or who is carrying it. Nothing while it is where it was drawn.
  moved?: Moved | { by: string };
  slide = 0; // How far the last shot has pushed it back.
  gunner?: Gunner; // Crew assigned to it, though someone may have relieved them.
  constructor(site: GunSite, index: number, emplaced = false) {
    this.emplaced = emplaced;
    this.placed = !emplaced;
    this.site = site;
    this.index = index;
    this.seat = `gun:${index}`;
    const paired = site.deck === 0 && site.z < -8;
    const weapon = this.weapon = new Weapon(site.deck === 1, site.deck === roofDeck ? site.z > 0 ? "quad" : "flak" : undefined, paired);
    if (weapon.aa) this.aim.x = .48;
    this.barrels = barrels(weapon);
    this.post = { origin: new T.Vector3(site.x, site.y + pivot, site.z), yaw: site.yaw, weapon,
      // The patio mount hangs over the rail, to cover the foot of the front steps.
      down: paired ? -1.05 : down };
  }
  // Put one that stands on the ground where it now is from the vehicle.
  move(at: GunSite) {
    Object.assign(this.site, at);
    this.post.origin.set(at.x, at.y + pivot, at.z);
    this.post.yaw = at.yaw;
  }
  // Which way it points.
  turn(out: T.Quaternion) {
    return out.setFromAxisAngle(upward, this.site.yaw).multiply(new T.Quaternion().setFromEuler(this.aim));
  }
  // Swing it, as far as it goes.
  train(yaw: number, pitch: number) {
    const { aim, weapon: { aa }, post } = this, arc = Math.PI / 2;
    aim.y = aa ? yaw % (2 * Math.PI) : T.MathUtils.clamp(yaw, -arc, arc);
    aim.x = T.MathUtils.clamp(pitch, aa ? .065 : post.down, aa ? arc : up);
  }
}

// A round in the air. `muzzle` and `travel` are in the frame of the sight that fired it.
export class Shot {
  walls?: Pick<Ground, "sight">; // The buildings around, which a round cannot pass through.
  readonly origin = new T.Vector3();
  readonly turn = new T.Quaternion();
  readonly muzzle = new T.Vector3();
  live = false;
  own = false; // Fired by this browser's own player, on a copy of a server's world.
  travel = 0;
  flak = false;
  #shooter?: Gunner;
  #ago = 0; // How far behind whoever fired it sees its targets.
  readonly #path = new T.Line3();
  launch(s: Station, shooter: Gunner | undefined, range: Range, burst: (at: T.Vector3) => void, ago = 0) {
    this.#ago = ago;
    this.origin.copy(s.post.origin);
    s.turn(this.turn);
    this.flak = s.weapon.aa === "flak";
    this.#shooter = shooter;
    if (shooter) shooter.shots++;
    if (s.weapon.aa === "quad") {
      const angle = Math.random() * 2 * Math.PI, spread = Math.sqrt(Math.random()) * .023;
      this.turn.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.sin(angle) * spread));
      this.turn.multiply(new T.Quaternion().setFromAxisAngle(upward, Math.cos(angle) * spread));
    }
    this.muzzle.copy(s.barrels[s.weapon.barrel]);
    this.muzzle.z += s.slide;
    this.live = true;
    this.#path.start.copy(this.muzzle).applyQuaternion(this.turn).add(this.origin);
    this.travel = 0;
    this.advance(0, range, burst);
  }
  advance(dt: number, range: Range, burst: (at: T.Vector3) => void) {
    if (!this.live) return;
    const { flak } = this, path = this.#path;
    this.travel += dt * (flak ? 54 : 95);
    if (flak) this.travel = Math.min(flakRange, this.travel);
    if (this.travel > 100) {
      this.live = false;
      return;
    }
    tracerPoint(path.end, this.muzzle, this.travel + 2).applyQuaternion(this.turn).add(this.origin);
    // The wall of a building stops it, once anything in front of the wall has been hit.
    const length = path.distance(), free = this.walls?.sight(path.start, path.end) ?? length, stopped = free < length - 1e-6;
    if (stopped) path.at(free / length, path.end);
    if (flak) {
      if (this.travel >= flakRange || stopped || range.airburst?.(path, 3.4)) {
        if (this.travel < flakRange) this.#score();
        this.live = false;
        burst(path.end);
        return;
      }
    } else if (range.hit(path.start, path.end, 1, this.#ago)) {
      this.#score();
      this.live = false;
      return;
    } else if (stopped) {
      this.live = false;
      return;
    }
    path.start.copy(path.end);
  }
  #score() { if (this.#shooter) this.#shooter.hits++; }
}

// The guns fixed to one vehicle, whoever is using them, and the rounds they fire.
// With them go the guns that stand in buildings on the map it drives through, which
// anyone travelling with it can use while they are there.
export class Battery {
  readonly stations: Station[] = truckGuns.map((site, index) => new Station(site, index));
  readonly shots = Array.from({ length: 96 }, () => new Shot());
  #land?: Pick<Ground, "sight" | "post" | "stand" | "emplace">;
  // The ground around: walls that stop rounds, and where the guns in buildings stand.
  set land(ground: Pick<Ground, "sight" | "post" | "stand" | "emplace"> | undefined) {
    this.#land = ground;
    for (const shot of this.shots) shot.walls = ground;
  }
  // Follow the guns in buildings as the vehicle moves past them.
  #settle() {
    for (const s of this.stations) if (s.emplaced) {
      // One whose bearer has gone goes back to where it was drawn.
      if (s.moved && "by" in s.moved && !this.#riders.some((r) => r.player.id === (s.moved as { by: string }).by)) s.moved = undefined;
      const m = s.moved, at = !m ? this.#land?.post(s.index - truckGuns.length) : "by" in m ? undefined : this.#land?.stand(m);
      s.placed = !!at;
      if (at) s.move(at);
      else if (this.#craft.seats.occupant(s.seat)) this.#craft.seats.vacate(this.#craft.seats.occupant(s.seat)!);
    }
  }
  readonly #craft: Vehicle;
  readonly #riders: readonly Rider[];
  readonly #range: Range;
  readonly #emit: Emit;
  #next = 0;
  // `emplaced` is how many guns stand in buildings on the map.
  constructor(craft: Vehicle, riders: readonly Rider[], range: Range, emit: Emit = () => {}, emplaced = 0) {
    for (let n = 0; n < emplaced; n++) this.stations.push(new Station({ deck: -2, x: 0, y: 0, z: 0, yaw: 0 }, this.stations.length, true));
    this.#craft = craft;
    this.#riders = riders;
    this.#range = range;
    this.#emit = emit;
  }
  fitted(s: Station) { return s.emplaced ? s.placed : definitionOf(this.#craft.structure.plan).guns.includes(s.site); }
  // Close enough to take hold of it. One in a building is taken from behind, on its own storey.
  reach({ p, lift }: Pick<Walker, "p" | "lift">, s: Station) {
    if (!this.fitted(s) || !withinReach(p, s.site)) return false;
    const { x, y, z, yaw } = s.site;
    return !s.emplaced || Math.abs(roadHeight + lift - y) < 1 && (p.x - x) * Math.sin(yaw) + (p.z - z) * Math.cos(yaw) > 0;
  }
  // The gun from a building that a player is carrying.
  carried({ id }: Pick<Player, "id">) { return this.stations.find((s) => s.moved && "by" in s.moved && s.moved.by === id); }
  // One that someone on foot could pick up: within reach on their storey, from any side, with nobody on it.
  loose({ p, route, lift }: Pick<Walker, "p" | "lift" | "route">) {
    if (route) return;
    return this.stations.find((s) => s.emplaced && this.fitted(s) && withinReach(p, s.site) && Math.abs(roadHeight + lift - s.site.y) < 1 && !this.#craft.seats.occupant(s.seat));
  }
  // Take one up, to stand it somewhere else.
  carry(walker: Pick<Walker, "p" | "lift" | "route">, player: Pick<Player, "id">) {
    const s = this.carried(player) || this.held(player) ? undefined : this.loose(walker);
    if (!s) return false;
    s.moved = { by: player.id };
    s.placed = false;
    return true;
  }
  // Stand the one they carry where they are, turned to `yaw`.
  emplace(walker: Pick<Walker, "p" | "lift" | "afoot" | "footing">, player: Pick<Player, "id">, yaw: number) {
    const s = this.carried(player);
    if (!s || !this.#land || !walker.afoot) return false;
    s.moved = this.#land.emplace(walker.p, walker.footing.storey, walker.lift, yaw);
    this.#settle();
    return true;
  }
  // The gun a player is using.
  held({ id }: Pick<Player, "id">) { return this.stations.find((s) => this.#craft.seats.occupant(s.seat) === id); }
  // The crew member on this gun. A player who takes it relieves them.
  manned(s: Station) { return s.gunner && this.#craft.seats.occupant(s.seat) === s.gunner.name ? s.gunner : undefined; }
  // A gun this player could take now.
  near({ p, route, lift }: Walker, { id }: Pick<Player, "id">) {
    if (!route) return this.stations.find((s) => this.reach({ p, lift }, s) && !this.#craft.seats.taken(s.seat, id));
  }
  // Crew see every station except those players are using.
  posts(limit = 6, approaching: readonly Foe[] = []) {
    const { voices = [], raiders } = this.#range;
    return this.stations.flatMap((s) => !this.fitted(s) || isPlayer(this.#craft.seats.occupant(s.seat)) ? [] : [{
      index: s.index, site: s.site, name: stationName(s.site), aa: !!s.weapon.aa,
      gunner: this.manned(s),
      threats: foes(s.post, voices, raiders, limit).length,
      // Still out of range, but headed this way.
      incoming: s.weapon.aa ? 0 : foes(s.post, approaching, undefined, limit, 60).length,
    }]);
  }
  crew(index: number, gunner: Gunner) {
    const s = this.stations[index];
    if (this.#craft.seats.take(s.seat, gunner.name)) s.gunner = gunner;
  }
  relieve(gunner: Gunner) {
    for (const s of this.stations) if (s.gunner === gunner) {
      s.gunner = undefined;
      this.#craft.seats.leave(s.seat, gunner.name);
    }
  }
  // A point down the barrel, for turning the gunner's body.
  sight(index: number) {
    const s = this.stations[index], back = new T.Vector3(0, 0, 1).applyQuaternion(s.turn(new T.Quaternion()));
    return { x: s.site.x - back.x * 3, z: s.site.z - back.z * 3, pitch: s.aim.x };
  }
  // Show a gun going off somewhere else, and then its rounds in the air. They hit
  // nothing here.
  echo(gun: number, barrel: number) {
    const s = this.stations[gun];
    s.weapon.barrel = barrel;
    s.weapon.cooldown = .1;
    const shot = this.shots[this.#next++ % this.shots.length];
    shot.own = false;
    shot.launch(s, undefined, blank, () => {});
  }
  // `mine` is the gun this browser's own player is on, which goes off here first.
  coast(dt: number, mine?: Station, firing = false) {
    this.#settle();
    const burst = (at: T.Vector3) => { this.#emit({ is: "blast", at: at.clone(), by: "flak" }); };
    for (const shot of this.shots) shot.advance(dt, blank, shot.own ? burst : () => {});
    for (const s of this.stations) {
      if (s === mine) {
        this.#work(s, dt, firing, undefined, blank, burst, true);
        continue;
      }
      s.weapon.cooldown = Math.max(0, s.weapon.cooldown - dt);
      s.slide = s.weapon.cooldown * kick;
    }
  }
  #work(s: Station, dt: number, firing: boolean, gunner: Gunner | undefined, range: Range, burst: (at: T.Vector3) => void, own = false, ago = 0) {
    const { weapon: w } = s;
    if (w.step(dt, firing)) {
      this.#emit({ is: "fired", gun: s.index, barrel: w.barrel });
      range.gunshot(s.site);
      const shot = this.shots[this.#next++ % this.shots.length];
      shot.own = own;
      shot.launch(s, gunner, range, burst, ago);
    }
    s.slide = w.cooldown * kick;
  }
  step(dt: number) {
    this.#settle();
    const range = this.#range, { voices = [], raiders } = range;
    const burst = (at: T.Vector3) => {
      this.#emit({ is: "blast", at: at.clone(), by: "flak" });
      range.blast?.(at, flakRadius);
    };
    for (const shot of this.shots) shot.advance(dt, range, burst);
    for (const s of this.stations) {
      const gunner = this.manned(s), who = this.#craft.seats.occupant(s.seat);
      const player = this.#riders.find((r) => r.player.id === who)?.player;
      const firing = player ? player.controls.trigger
        : !!gunner && this.fitted(s) && gunner.step(dt, s.post, s.aim, voices, raiders);
      this.#work(s, dt, firing, gunner, range, burst, false, player?.lag);
    }
  }
}
