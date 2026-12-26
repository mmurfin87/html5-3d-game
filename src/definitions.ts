import { truckGuns, type GunSite } from "./gunSites.ts";
import type { Layout } from "./ship.ts";
import type { Room } from "./thermal.ts";
import { truckTires, type Tire } from "./tires.ts";
import { pin } from "./trailer.ts";
import { camperSize, roomy, semiSize } from "./worldScale.ts";

// What each type of vehicle has. Plain data, so a server can load it too.
// Ask the definition what is there instead of which vehicle it is.
export type Door = {
  readonly name: string;
  readonly deck: number;
  readonly x: number;
  readonly z: number;
  // The direction of travel. The leaf slides one cell along the other axis,
  // toward `slide`, into the adjoining wall.
  readonly axis: "x" | "z";
  readonly slide: 1 | -1;
  readonly room: Room;
  readonly to?: Room; // Only inside doors lead to another room.
};
// Outside dimensions in the vehicle's own units. The front faces -z.
export type Body = {
  readonly width: number;
  readonly length: number;
  readonly center: number; // The middle of its length along z.
  // From the road to the roof. Left out when it depends on how many decks are built.
  readonly height?: number;
  // The metres to one of those units along the ground and up, for what is drawn larger than the world around it.
  readonly metres?: { readonly cell: number; readonly tall: number };
  // Narrow enough to drive in one lane rather than along the middle of the road.
  readonly keepsLane: boolean;
  // `pin` is where the trailer pivots.
  readonly trailer?: { readonly front: number; readonly length: number; readonly pin: number };
};
export type Definition = {
  readonly id: "homeship" | "scratch" | "van" | "semi";
  readonly name: string;
  readonly doors: readonly Door[];
  readonly guns: readonly GunSite[];
  readonly body: Body;
  // Where tires meet the road, to press snow and crush whatever is underneath.
  readonly tires: readonly Tire[];
  // Powered steps at the front, which must be up before driving.
  readonly steps: boolean;
  // Signs that differ from the door's own name.
  readonly titles?: Readonly<Record<string, string>>;
};

// Every vehicle shares the same cab.
const cab: readonly Door[] = [
  { name: "Port", deck: 0, x: -3.5, z: -8, axis: "x", slide: -1, room: "Cab" },
  { name: "Patio", deck: 0, x: 0.5, z: -8, axis: "x", slide: -1, room: "Cab" },
  { name: "Cockpit", deck: 0, x: 0, z: -7.5, axis: "z", slide: -1, room: "Cab", to: "Storage" },
];
const bow: readonly Door[] = [
  { name: "Engineering", deck: -1, x: 0, z: -9.54, axis: "z", slide: -1, room: "Engineering" },
  { name: "Port bow", deck: 0, x: -4, z: -7.5, axis: "z", slide: 1, room: "Storage" },
  { name: "Main patio", deck: 0, x: 3, z: -7.5, axis: "z", slide: -1, room: "Storage" },
];
const side = (name: string, x: number, z: number): Door =>
  ({ name, deck: 0, x, z, axis: "x", slide: -1, room: "Storage" });

const truck: Body = { width: 10, length: 22, center: 0, keepsLane: false };

const homeship: Definition = { id: "homeship", name: "Homeship", body: truck, steps: true, tires: truckTires, guns: truckGuns, doors: [
  ...cab, ...bow,
  { name: "Greenhouse", deck: 2, x: 0, z: 7.5, axis: "z", slide: -1, room: "Greenhouse" },
  side("Port fore", -4.5, -5), side("Port mid", -4.5, 0), side("Port aft", -4.5, 5),
  side("Starboard mid", 4.5, 0), side("Starboard aft", 4.5, 5),
] };
// Built up from the bare chassis, without the catwalks and rear gangway that
// the other homeship doors open onto.
const scratch: Definition = { id: "scratch", name: "Custom homeship", body: truck, steps: true, tires: truckTires, guns: [], doors: [...cab, ...bow] };
const titles = { Patio: "Starboard", Cockpit: "Living area" };
// The van and semi still press snow and crush zombies where the homeship's
// tires would be. Their models have smaller wheels in other places.
const van: Definition = { id: "van", name: "Camper van", doors: cab, guns: [], titles, steps: false, tires: truckTires,
  body: { width: camperSize.width, length: camperSize.length, center: 0, height: camperSize.height, metres: roomy, keepsLane: true } };
const semi: Definition = { id: "semi", name: "Semi", doors: cab, guns: [], titles, steps: false, tires: truckTires,
  body: { width: semiSize.width, length: 9.5 - semiSize.front, center: (9.5 + semiSize.front) / 2, height: semiSize.height, metres: roomy, keepsLane: true,
    // The closed gate stands .22 behind the box.
    trailer: { front: semiSize.trailerFront, length: semiSize.trailerLength + .22, pin } } };

export const definitions = { homeship, scratch, van, semi };

export function definitionOf(plan: Layout): Definition {
  if (plan.vehicle === "semi") return semi;
  if (plan.vehicle === "van") return van;
  return plan.levels === undefined ? homeship : scratch;
}
// Saves can name a door that their vehicle no longer has.
export function knownDoor(name: unknown) {
  return Object.values(definitions).some(v => v.doors.some(d => d.name === name));
}
