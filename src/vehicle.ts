import { Consoles } from "./consoles.ts";
import { CabDoors } from "./doors.ts";
import { Seats } from "./seats.ts";
import type { Structure } from "./ship.ts";
import { Snowpack } from "./snowpack.ts";

// One vehicle in the world. Everyone aboard shares it.
export class Vehicle {
  readonly structure: Structure;
  readonly doors: CabDoors;
  readonly snow = new Snowpack();
  readonly seats = new Seats();
  readonly consoles: Consoles;
  constructor(structure: Structure) {
    this.structure = structure;
    this.doors = new CabDoors(structure);
    this.consoles = new Consoles(structure);
  }
}
