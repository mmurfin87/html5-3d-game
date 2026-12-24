import type { FlockSound } from "./chickens.ts";
import type { PlayerId } from "./player.ts";
import type { Strike } from "./severe.ts";
import type { Position } from "./ship.ts";
import type { Speech } from "./voices.ts";

// What happened, for whoever draws it, plays it or reacts to it. Each browser
// decides which of these its own player sees and hears.
export type WorldEvent =
  // `distance` is where the vehicle was on its road at that moment.
  | { is: "strike"; strike: Strike; distance: number }
  // Worth a line on screen. `minor` ones never cover up another. Text names
  // players by ID, for World.describe.
  | { is: "notice"; about: "pets" | "crew"; text: string; seconds: number; minor?: boolean }
  | { is: "speech"; speech: Speech }
  // Pets go by number.
  | { is: "cry"; pet: number } // Its bark or meow.
  | { is: "shake"; pet: number }
  | { is: "print"; at: Position; yaw: number; wet: number; cat: boolean }
  | { is: "poultry"; sound: FlockSound; at: Position; strength: number }
  // Something has just caught hold of, or bitten, one of the crew or an animal.
  | { is: "caught"; at: Position; by: "skitter" | "zombie" }
  | { is: "bite"; at: Position }
  // A player's own doing, once it has worked.
  | { is: "petted"; who: PlayerId; name: string }
  | { is: "talked"; who: PlayerId }
  | { is: "pulled"; who: PlayerId };
export type Emit = (event: WorldEvent) => void;
