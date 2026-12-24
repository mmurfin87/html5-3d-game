import type { FlockSound } from "./chickens.ts";
import type { PlayerId } from "./player.ts";
import type { Strike } from "./severe.ts";
import type { Position } from "./ship.ts";
import type { Speech } from "./voices.ts";
import type { VehicleId } from "./voyage.ts";

type Point3 = { readonly x: number; readonly y: number; readonly z: number };
// What happened, for whoever draws it, plays it or reacts to it. Each browser
// decides which of these its own player sees and hears.
export type WorldEvent =
  // `distance` is where the vehicle was on its road at that moment.
  | { is: "strike"; strike: Strike; distance: number }
  // Worth a line on screen. `minor` ones never cover up another. Text names
  // players by ID, for World.describe.
  | { is: "notice"; about: "pets" | "crew"; text: string; seconds: number; minor?: boolean }
  // Someone tried to drive off without these players.
  | { is: "overboard"; vehicle: VehicleId; missing: PlayerId[] }
  | { is: "speech"; speech: Speech }
  // Pets go by number.
  | { is: "cry"; pet: number } // Its bark or meow.
  | { is: "shake"; pet: number }
  | { is: "print"; at: Position; yaw: number; wet: number; cat: boolean }
  | { is: "poultry"; sound: FlockSound; at: Position; strength: number }
  // Something has just caught hold of, or bitten, one of the crew or an animal.
  | { is: "caught"; at: Position; by: "skitter" | "zombie" }
  | { is: "bite"; at: Position }
  // Spray from a wound, or splinters from wreckage. One with a `size` throws pieces
  // that big, and a `limb` stays whole where it lands.
  | { is: "burst"; at: Point3; dir: Point3; count: number; size?: Point3; color: number; limb: boolean }
  // Lightning throws up a ring of earth.
  | { is: "erupt"; x: number; z: number }
  // Wreckage hits the vehicle, this far to starboard.
  | { is: "impact"; x: number }
  // A zombie's club comes down. `dazed` is a player it caught
  // unprotected.
  | { is: "blow"; at: { x: number; z: number }; hit: boolean; dazed?: PlayerId }
  // A player did not get loose in time.
  | { is: "lost"; who: PlayerId; by: "eagle" | "skitter" | "zombie" }
  // An eagle screams before it dives, then lands on someone. Its Crows peck players.
  | { is: "scream" }
  | { is: "latch"; who?: PlayerId }
  | { is: "pecked"; who: PlayerId }
  // A mounted gun goes off, by number, from one of its barrels.
  | { is: "fired"; gun: number; barrel: number }
  // A player fires a weapon in their hands, or launches a grenade from anywhere.
  | { is: "shot"; who: PlayerId; weapon: "shotgun" | "rifle" | "grenade" }
  | { is: "blast"; at: Point3; by: "flak" | "grenade" }
  // A player's own doing, once it has worked.
  | { is: "petted"; who: PlayerId; name: string }
  | { is: "talked"; who: PlayerId }
  | { is: "pulled"; who: PlayerId };
export type Emit = (event: WorldEvent) => void;
