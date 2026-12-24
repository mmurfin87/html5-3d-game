import type { Crew } from "./crew.ts";
import type { Pack } from "./dogs.ts";
import type { CabDoors } from "./doors.ts";
import type { Hunt } from "./hunt.ts";
import { isPlayer, type Presence } from "./player.ts";
import type { Position } from "./ship.ts";

type Flock = { pet(who: Presence, name: string, doors: CabDoors): boolean };

// Everything players do to the crew and animals. Each goes by name, and each
// request is checked here, because the one asking may be behind the times.
export class Company {
  // What came of it, for whoever should see or hear it.
  onPet?: (who: Presence, name: string) => void;
  onTalk?: (who: Presence, name: string) => void;
  onPull?: (who: Presence, name: string) => void;
  onOrder?: (who: Presence, holdFire: boolean) => void;
  private readonly pack: Pack;
  private readonly flock: Flock;
  private readonly crew: Crew;
  private readonly hunt: Hunt;
  constructor(pack: Pack, flock: Flock, crew: Crew, hunt: Hunt) {
    this.pack = pack;
    this.flock = flock;
    this.crew = crew;
    this.hunt = hunt;
  }
  // Whether none of the crew is asleep in this bed.
  vacant(bed: Position) {
    return !this.crew.members.some((_, i) => {
      const b = this.crew.asleep(i) && this.crew.bed(i);
      return b && b.deck === bed.deck && b.x === bed.x && b.z === bed.z;
    });
  }
  // Nobody aboard hears a call from the road.
  call(who: Presence) {
    if (who.deck >= -1) this.pack.sound("Call", 1, undefined, who.name);
  }
  pet(who: Presence, name: string) {
    const i = this.pack.dogs.findIndex((d) => d.name === name);
    if (i < 0 ? this.flock.pet(who, name, this.pack.doors) : this.pack.pet(who, i)) this.onPet?.(who, name);
  }
  talk(who: Presence, name: string) {
    const i = this.member(name);
    if (!this.crew.canTalk(who, i)) return;
    this.crew.talk(who, i);
    this.onTalk?.(who, name);
  }
  // Haul at whatever has hold of another player, one of the crew or an animal.
  pull(who: Presence, name: string) {
    if (this.haul(who, name)) this.onPull?.(who, name);
  }
  private haul(who: Presence, name: string) {
    const { crew } = this;
    if (isPlayer(name)) {
      if (!crew.aidable(who).some((p) => p.id === name)) return false;
      crew.aid(who, name);
      return true;
    }
    const i = this.member(name);
    if (i >= 0) {
      if (!crew.canRescue(who, i)) return false;
      crew.rescue(who, i);
      return true;
    }
    const hold = this.hunt.within(who, this.pack.doors).find((h) => h.victim.name === name);
    hold?.loosen(0.2, who.name);
    return !!hold;
  }
  order(who: Presence, holdFire: boolean) {
    if (this.crew.holdFire === holdFire) return;
    this.crew.holdFire = holdFire;
    this.onOrder?.(who, holdFire);
  }
  private member(name: string) { return this.crew.members.findIndex((m) => m.name === name); }
}
