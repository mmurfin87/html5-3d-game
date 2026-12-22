import type { Layout } from "./ship.ts";
import type { Room } from "./thermal.ts";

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
export type Definition = {
  readonly id: "homeship" | "scratch" | "van" | "semi";
  readonly name: string;
  readonly doors: readonly Door[];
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

const homeship: Definition = { id: "homeship", name: "Homeship", doors: [
  ...cab, ...bow,
  { name: "Greenhouse", deck: 2, x: 0, z: 7.5, axis: "z", slide: -1, room: "Greenhouse" },
  side("Port fore", -4.5, -5), side("Port mid", -4.5, 0), side("Port aft", -4.5, 5),
  side("Starboard mid", 4.5, 0), side("Starboard aft", 4.5, 5),
] };
// Built up from the bare chassis, without the catwalks and rear gangway that
// the other homeship doors open onto.
const scratch: Definition = { id: "scratch", name: "Custom homeship", doors: [...cab, ...bow] };
const titles = { Patio: "Starboard", Cockpit: "Living area" };
const van: Definition = { id: "van", name: "Camper van", doors: cab, titles };
const semi: Definition = { id: "semi", name: "Semi", doors: cab, titles };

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
