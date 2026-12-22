import { CabDoors } from "./doors.ts";
import type { Structure } from "./ship.ts";

// One vehicle in the world. Everyone aboard shares it.
export class Vehicle {
  readonly structure: Structure;
  readonly doors: CabDoors;
  constructor(structure: Structure) {
    this.structure = structure;
    this.doors = new CabDoors(structure);
  }
}
