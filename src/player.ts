import type { Controls } from "./commands.ts";
import type { Seat } from "./seats.ts";
import type { Position } from "./ship.ts";
import type { Struggle } from "./struggle.ts";
import type { VehicleId } from "./voyage.ts";
import type { Loadout } from "./weapons.ts";

// Names a player in bonds and memories. Display names can change or repeat,
// but an ID stays with one player for the life of the world.
export type PlayerId = `p${number}`;
export type Player = {
  readonly id: PlayerId;
  name: string;
  // The vehicle that will not leave without them: the first they board, then
  // whichever they last sat down to drive.
  home?: VehicleId;
  // Not playing just now. Their place is kept, but nobody waits for them.
  away?: boolean;
  // The bed they last slept in, or were given when they first came aboard. They
  // wake there after something gets the better of them.
  bed?: Seat;
  // What they carry, and whatever has hold of them.
  loadout: Loadout;
  readonly struggle: Struggle;
  // What they are doing with their hands and feet.
  readonly controls: Controls;
  // How many seconds late they see the world, when it runs on a server.
  lag?: number;
};
// Where a player stands. Crew and animals go by `name`, so an ID stands in for
// one here.
export type Presence = Position & { name: PlayerId };

export function isPlayer(name: string | undefined): name is PlayerId {
  return !!name && /^p[1-9]\d*$/.test(name);
}

// Saves from before IDs called their only player "Player", or "you" in sentences.
// Rename them in everything that crew, pets and birds remember.
export function namePlayer<T>(memories: T, id: PlayerId): T {
  const text = (s: string) => s
    .replace(/\bPlayer\b/g, id)
    .replace(/\bSaw you save\b/g, "Saw a rescue")
    .replace(/(^| \/ )You saved /g, "$1" + id + " saved ")
    .replace(/ said you had saved /g, " said " + id + " had saved ")
    .replace(/( door open| had broken a lockdown) for you$/, "$1 for " + id);
  function visit(value: unknown): unknown {
    if (typeof value === "string") return text(value);
    if (Array.isArray(value)) return value.map(visit);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [text(key), visit(v)]));
  }
  return visit(memories) as T;
}
