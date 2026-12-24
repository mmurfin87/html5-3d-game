import { isPlayer } from "./player.ts";
import type { Position } from "./ship.ts";

// The driver's seat, a gun by its place in the vehicle's definition, a sofa or a bed.
export type Seat = "driver" | `gun:${number}` | `sofa:${string}` | `bed:${string}`;
export function sofaSeat({ deck, x, z }: Position): Seat {
  return `sofa:${deck},${x},${z}`;
}

// Who is using what aboard one vehicle. People go by player ID or crew name.
// Nobody is in two seats, and each seat holds one person.
export class Seats {
  private readonly people = new Map<string, Seat>();
  occupant(seat: Seat) {
    for (const [who, at] of this.people) if (at === seat) return who;
  }
  seat(who: string) { return this.people.get(who); }
  // Is this seat out of reach because another player has it?
  taken(seat: Seat, who: string) {
    const there = this.occupant(seat);
    return there !== who && isPlayer(there);
  }
  // A player relieves crew, but nobody can turn a player out.
  take(seat: Seat, who: string) {
    if (this.taken(seat, who)) return false;
    const there = this.occupant(seat);
    if (there) this.people.delete(there);
    this.people.set(who, seat);
    return true;
  }
  // Does nothing if they have already moved to another seat.
  leave(seat: Seat, who: string) {
    if (this.people.get(who) === seat) this.people.delete(who);
  }
  // Everyone but the driver gets up.
  clear() {
    for (const [who, seat] of this.people) if (seat !== "driver") this.people.delete(who);
  }
  // Everyone in a seat, and putting them there on a copy of this vehicle.
  get taking(): [string, Seat][] { return [...this.people]; }
  set taking(people: readonly [string, Seat][]) {
    this.people.clear();
    for (const [who, seat] of people) this.people.set(who, seat);
  }
  vacate(who: string) { this.people.delete(who); }
}
