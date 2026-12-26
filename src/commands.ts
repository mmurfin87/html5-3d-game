import { bedOf, bedsBeside, bedSeat } from "./beds.ts";
import { definitionOf } from "./definitions.ts";
import { develop, forDevelopers, type DeveloperCommand, type Lab } from "./developer.ts";
import { doorReach } from "./doors.ts";
import { select } from "./furniture.ts";
import { truckGuns, withinReach } from "./gunSites.ts";
import { nearbySofa } from "./lounge.ts";
import type { Company } from "./company.ts";
import { atStation, operate, steer, type PanelCommand } from "./panels.ts";
import type { Navigator } from "./navigator.ts";
import type { Player } from "./player.ts";
import type { Journey } from "./power.ts";
import { refit, type Yard } from "./refit.ts";
import { sofaSeat, type Seat } from "./seats.ts";
import type { Layout, Walker } from "./ship.ts";
import type { Voyage } from "./voyage.ts";
import type { Flip, Supplies } from "./supply.ts";
import type { Handheld } from "./weapons.ts";

// What a player is looking at: the game, the whole vehicle from outside, a panel
// that covers the screen, or the main menu, which pauses a world once everyone
// there has it open.
export type Attention = "ship" | "overview" | "menu" | "pause";

// Everything a player can do aboard. Keys, buttons and touches
// all turn into these, and so will messages from other players' browsers.
export type Command =
  // These four last until the next one of the same kind.
  // Directions are in the vehicle's frame. `held` means the camera has turned since.
  | { do: "move"; x: number; z: number; held: boolean; run: boolean; effort: number; dig: boolean }
  // At a gun, the angles are relative to its mount. On foot they are the view, and
  // `auto` leaves finding a target to the weapon.
  | { do: "aim"; yaw: number; pitch: number; auto: boolean }
  | { do: "trigger"; held: boolean }
  | { do: "attend"; to: Attention }
  | { do: "launch" }
  | { do: "reload" }
  | { do: "draw"; weapon?: Handheld }
  | { do: "sit"; seat: Seat }
  // Start or stop a building's generator, throw one of its breakers, or put its doors in
  // Auto or in lockdown, from in front of the controls.
  | { do: "power"; flip: Flip }
  // Open the door of a building that they are standing at.
  | { do: "push" }
  // Pick up the gun from a building that they are beside, and set it down again, turned that way.
  | { do: "carry" }
  | { do: "emplace"; yaw: number }
  | { do: "stand" }
  | { do: "door"; name: string }
  | { do: "doors"; auto: boolean }
  // Fight off whatever has hold of them, or of someone else.
  | { do: "resist" }
  | { do: "pull"; from: string }
  | { do: "pet"; name: string }
  | { do: "talk"; to: string }
  // Call the dogs and cats, or tell the crew to hold fire or not.
  | { do: "call" }
  | { do: "holdFire"; on: boolean }
  // Rebuild the vehicle, from anywhere aboard and even on the move.
  | { do: "layout"; plan: Layout }
  // Speed up time for everyone in the world.
  | { do: "pace"; fast: boolean }
  // Let enemies come after everyone aboard, or not.
  | { do: "enemies"; on: boolean }
  | DeveloperCommand
  | PanelCommand;
export type Send = (command: Command) => void;

// The commands that last, as a player last gave them.
export class Controls {
  move = { x: 0, z: 0, held: false, run: false, effort: 1, dig: false };
  look = { yaw: 0, pitch: 0, auto: false };
  trigger = false;
  steering = false; // Pushing on the driving controls.
  attention: Attention = "ship";
  halt() { this.move = { ...new Controls().move, effort: this.move.effort }; }
}

// The guns and hand weapons this player can reach through a command.
export type Arms = {
  // Whether someone could take hold of a gun that stands in a building. Its number counts on from the vehicle's own.
  emplaced?(walker: Walker, gun: number): boolean;
  // Pick up a gun that stands in a building, and stand it where they are now.
  carry?(walker: Walker): void;
  emplace?(walker: Walker, yaw: number): void;
  train(yaw: number, pitch: number): void;
  trigger(held: boolean): void;
  launch(): void;
  reload(): void;
};
export type Body = { readonly player: Player; readonly walker: Walker; readonly arms: Arms;
  readonly journey: Journey;
  readonly ship: Pick<Voyage, "id" | "muster" | "threaten" | "ground">;
  readonly navigator: Pick<Navigator, "go" | "clear">;
  readonly yard: Yard;
  readonly world: { fast: boolean; readonly supplies: Supplies };
  // Only a developer has one. See `developer.ts`.
  readonly lab?: Lab;
  readonly company: Pick<Company, "call" | "pet" | "talk" | "pull" | "order" | "vacant"> };

// Is this seat close enough to get into?
export function canReach(walker: Walker, seat: Seat, arms?: Arms) {
  const { p, route, structure: { plan } } = walker;
  if (route) return false;
  if (seat === "driver") return select(p, undefined, "seat") === "seat";
  if (seat.startsWith("gun:")) {
    const gun = Number(seat.slice(4)), site = truckGuns[gun];
    if (gun >= truckGuns.length) return !!arms?.emplaced?.(walker, gun);
    return !!site && definitionOf(plan).guns.includes(site) && withinReach(p, site);
  }
  if (seat.startsWith("bed:")) return bedsBeside(p, plan).some((bed) => bedSeat(bed) === seat);
  const sofa = nearbySofa(p, plan);
  return !!sofa && sofaSeat(sofa) === seat;
}

// The doors are all worked from the security panel, which the driver can reach too.
const atDoorPanel = (body: Body) => atStation(body, "solar");

// Carry out one player's command, or ignore it if they cannot do that now. The
// sender finds out by looking at the world, never from here: it may be far away.
export function perform(body: Body, command: Command) {
  const { player, walker, arms, company } = body, { controls, struggle } = player;
  const { seats, doors } = walker.vehicle, who = { ...walker.p, name: player.id };
  if (forDevelopers(command)) {
    if (body.lab) develop(body.lab, command);
    return;
  }
  switch (command.do) {
    case "attend":
      controls.attention = command.to;
      return;
    case "move": {
      const { x, z, held, run, effort, dig } = command;
      if (![x, z, effort].every(Number.isFinite)) return;
      controls.move = { x, z, held, run, effort: Math.max(0, Math.min(1, effort)), dig };
      return;
    }
    case "aim": {
      const { yaw, pitch, auto } = command;
      if (![yaw, pitch].every(Number.isFinite)) return;
      if (seats.seat(player.id)?.startsWith("gun:")) arms.train(yaw, pitch);
      else controls.look = { yaw, pitch, auto };
      return;
    }
    case "call":
      return company.call(who);
    case "holdFire":
      return company.order(who, command.on);
    case "resist":
      return struggle.press();
    case "pace":
      body.world.fast = command.fast === true;
      return;
    case "enemies":
      return body.ship.threaten(command.on === true, player.id);
    case "layout":
      return refit(body.yard, command.plan);
    case "steer":
      return steer(body, command.throttle, command.steering);
    case "stand":
      if (seats.seat(player.id) === "driver") steer(body, 0, 0);
      controls.trigger = false;
      return seats.vacate(player.id);
    case "trigger":
      if (command.held && struggle.helpless) return;
      return arms.trigger(command.held);
  }
  // The rest take free hands.
  if (struggle.helpless) return;
  switch (command.do) {
    case "pull":
      return company.pull(who, command.from);
    case "pet":
      return company.pet(who, command.name);
    case "talk":
      return company.talk(who, command.to);
    case "launch":
      return arms.launch();
    case "reload":
      return arms.reload();
    case "draw": {
      const seat = seats.seat(player.id);
      if (seat === "driver" || seat?.startsWith("gun:")) return;
      controls.trigger = false;
      player.loadout.drawn = command.weapon;
      return;
    }
    case "sit": {
      const bed = bedOf(command.seat, walker.structure.plan);
      if (!canReach(walker, command.seat, arms) || bed && !company.vacant(bed) || !seats.take(command.seat, player.id)) return;
      if (bed) player.bed = command.seat;
      if (command.seat === "driver") player.home = body.ship.id;
      controls.trigger = false;
      controls.halt();
      return;
    }
    case "carry": return void arms.carry?.(walker);
    case "emplace": return void arms.emplace?.(walker, command.yaw);
    case "power": {
      const at = walker.afoot && !walker.route ? body.ship.ground?.control(walker.p, walker.footing.storey) : undefined, plan = at?.site.power;
      // The generator is worked at its own switch, and everything else at the panel.
      if (!at || !plan || at.panel === (command.flip === "generator")) return;
      body.world.supplies.of(at.site.id, plan)!.flip(command.flip);
      return;
    }
    case "push": {
      const at = walker.afoot && !walker.route ? body.ship.ground?.doorway(walker.p, walker.footing.storey) : undefined;
      at?.site.press(at.door);
      return;
    }
    case "door": {
      const door = doors.leaf(command.name), p = walker.doorPosition;
      if (!door) return;
      const near = !walker.route && door.deck === p.deck && Math.hypot(door.x - p.x, door.z - p.z) < doorReach;
      if (near || atDoorPanel(body)) door.press();
      return;
    }
    case "doors":
      if (!atDoorPanel(body)) return;
      if (command.auto) doors.setAuto(true);
      else doors.lockdown();
      return;
    default:
      operate(body, command);
  }
}
