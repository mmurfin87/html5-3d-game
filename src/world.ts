import { Clock } from "./clock.ts";

// What every vehicle and player shares.
export class World {
  readonly clock = new Clock();
}
