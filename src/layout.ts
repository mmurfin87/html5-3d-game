import { turns, occupies, turnKey, directions, type Landing } from "./staircase.ts";
import { turretEntry, faces, wallKey, fittings, slots, wallBlocked } from "./walls.ts";
import {
  decks,
  tile,
  links,
  stairKey,
  stairsFor, interiorStairs,
  flightAt,
  upperZ,
  baseTile,
  type StairLink,
  open,
  original,
  destinations,
  type Layout,
  type Position,
} from "./ship.ts";
import { blocked } from "./furniture.ts";

export function levelName(d: number) {
  return "Level " + (d + 1) + " · " + decks[d];
}
export class CellError extends Error {
  readonly cell: Position;
  constructor(d: number, x: number, z: number, reason: string) {
    super(
      levelName(d) +
        " · column " +
        (x + 6) +
        ", row " +
        (z + 8) +
        " · " +
        reason,
    );
    this.cell = { deck: d, x, z };
  }
}

export const tools = {
  floor: "Clear",
  platform: "Platform",
  wall: "Partition",
  bed: "Bed",
  table: "Table",
  locker: "Locker",
  counter: "Counter",
  plant: "Plant",
  crop: "Crop",
  engine: "Machine",
};
export function editable(d: number, x: number, z: number) {
  return (
    Number.isInteger(d) &&
    d >= 0 &&
    d <= 2 &&
    Number.isInteger(x) &&
    Math.abs(x) <= (d === 1 ? 4 : 3) &&
    Number.isInteger(z) &&
    Math.abs(z) <= 7 &&
    !turretEntry(d, x, z) &&
    !(d === 0 && z === -7) &&
    !(d === 2 && z === 7) &&
    !(d === 1 && x === 0 && z === 0) &&
    Object.hasOwn(tools, original(d, x, z))
  );
}
export function validPosition(p: Position, plan: Layout) {
  return (
    !wallBlocked(p, 0.2, plan) &&
    !blocked(p, 0.2) &&
    [-0.2, 0.2].every((a) =>
      [-0.2, 0.2].every((b) =>
        open(p.deck, Math.round(p.x + a), Math.round(p.z + b), plan),
      ),
    )
  );
}

export type StairMode = "up" | "down" | "through";

// The selected cell is a tread, not the platform. Through starts on
// the aft tread in Habitat. Both tread columns stay clear on all decks.
export function proposed(
  d: number,
  x: number,
  z: number,
  mode: StairMode,
): StairLink {
  return {
    x,
    z: z + 1,
    from: mode === "up" ? d : d - 1,
    to: mode === "down" ? d : d + 1,
  };
}
function clearance(plan: Layout, l: StairLink, others: StairLink[]) {
  if (l.from < 0 || l.to > 2 || l.from >= l.to)
    throw Error("Choose a direction within the three decks.");
  for (let d = l.from; d <= l.to; d++) {
    for (let z = l.z; z >= upperZ(l); z--) {
      if (!flightAt(d, l.x, z, [l])) continue;

      const end = z === l.z || z === upperZ(l);
      // The spawn must stay walkable. A landing keeps the full cell clear.
      if (!editable(d, l.x, z) && !(end && d === 1 && l.x === 0 && z === 0))
        throw new CellError(d, l.x, z, "Outside editable floor.");
      if (turns(plan).some(s => occupies(s,d,l.x,z)))
        throw new CellError(d,l.x,z,"A switchback is here.");
      const other = flightAt(d, l.x, z, others);
      // Only an incoming and an outgoing flight can share a platform.
      if (
        other &&
        !(
          end &&
          ((d === l.from && other.to === d && upperZ(other) === z) ||
            (d === l.to && other.from === d && other.z === z))
        )
      )
        throw new CellError(d, l.x, z, "Another staircase is here.");
      const kind = baseTile(d, l.x, z, plan);
      if (kind !== "floor" && !(end && kind === "platform"))
        throw new CellError(d, l.x, z, "Clear " + kind + " first.");
    }
  }
}
export function allLevels(plan: Layout, d: number, x: number, z: number) {
  const middle = z + 2 * (d - 1);
  let next = plan;
  for (const l of [
    { from: 0, to: 1, x, z: middle + 2 },
    { from: 1, to: 2, x, z: middle },
  ]) {
    if (!stairsFor(next).some((other) => stairKey(other) === stairKey(l)))
      next = changeFlight(next, l, true);
  }
  checkMiddleExit(next, x, middle);
  return next;
}
function checkMiddleExit(plan: Layout, x: number, z: number) {
  if (!open(1, x - 1, z, plan) && !open(1, x + 1, z, plan))
    throw new CellError(
      1,
      x,
      z,
      "Clear a cell beside the Habitat platform for an exit.",
    );
}
export function changeFlight(plan: Layout, l: StairLink, add: boolean) {
  const key = stairKey(l);
  if (add) clearance(plan, l, stairsFor(plan));
  const next = { ...plan };
  const builtIn = links.some((a) => stairKey(a) === key);
  if (add === builtIn) delete next[key];
  else next[key] = add ? "add" : "remove";
  return next;
}
// Keep the selected tread under the pointer. On the top deck it is the
// forward tread of a through flight, keeping the upper platform in place.
export function cycleStair(plan: Layout, d: number, x: number, z: number) {
  const list = stairsFor(plan);
  const old = flightAt(d, x, z, list);
  const middle = old && (old.from === 1 ? old.z : upperZ(old));
  const pair = old && old.to - old.from === 1
    ? list.filter(l => l.x === x && ((l.from === 1 && l.z === middle) ||
        (l.to === 1 && upperZ(l) === middle)))
    : [];
  const shared = pair.length === 2 && (d !== 1 || z === middle);
  if (old && (z === old.z || z === upperZ(old)) && !(shared && d === 1))
    throw Error("Tap a tread to change the connection.");
  const modes: (StairMode | "all")[] = d === 1
    ? ["up", "down", "through", "all"]
    : [d === 0 ? "up" : "down", "through", "all"];
  const current = shared ? "all" : old
    ? old.to - old.from === 2 ? "through" : old.from === d ? "up" : "down"
    : undefined;
  const remove = shared ? pair : old ? [old] : [];
  const base = remove.reduce((p, l) => changeFlight(p, l, false), plan);
  const start = current ? modes.indexOf(current) + 1 : 0;
  let obstruction: unknown;
  for (let i = 0; i < modes.length - (old ? 1 : 0); i++) {
    const mode = modes[(start + i) % modes.length];
    try {
      if (mode === "all") {
        // Keep the outer tread under the pointer. On Habitat the same
        // cell becomes the shared platform so another tap cycles onward.
        const habitat = z + d - 1;
        const next = allLevels(base, 1, x, habitat);
        const flight = { from: 0, to: 1, x, z: habitat + 2 };
        return { mode, flight, plan: next };
      }
      const flight =
        mode === "through"
          ? proposed(1, x, z + (d === 2 ? 1 : 0), mode)
          : proposed(d, x, z, mode);
      return { mode, flight, plan: changeFlight(base, flight, true) };
    } catch (error) {
      obstruction ??= error;
    }
  }
  throw obstruction;
}
export function addTurn(plan: Layout, start: Landing, path: string) {
  const next = { ...plan, [turnKey(start, path)]: "add" };
  validateTurns(next);
  return next;
}

// A highlighted turn must leave enough space for the remaining flights.
export function turnOptions(plan: Layout, start: Landing, prefix: string) {
  const headings = Object.keys(directions);
  function fits(path: string): boolean {
    if (path.length < 3) return headings.some((h) => fits(path + h));
    try {
      addTurn(plan, start, path);
      return true;
    } catch (e) {
      if (e instanceof CellError) return false;
      throw e;
    }
  }
  return headings.filter((h) => fits(prefix + h));
}

function validateTurns(plan: Layout) {
  const used = new Set<string>();
  const list = stairsFor(plan);
  for (const s of turns(plan)) {
    const low = s.landings[0],
      high = s.landings.at(-1)!;

    for (const endpoint of [low, high]) {
      const d = endpoint.deck;
      for (const { x, z } of [...s.shaft, endpoint]) {
        const key = [d, x, z].join();
        if (!editable(d, x, z)) throw new CellError(d, x, z, "Outside editable floor.");
        if (used.has(key) || flightAt(d, x, z, list))
          throw new CellError(d, x, z, "Staircases cannot overlap.");
        used.add(key);
        const kind = baseTile(d, x, z, plan);
        if (kind !== "floor" && !(kind === "platform" && x === endpoint.x && z === endpoint.z))
          throw new CellError(d, x, z, "Clear " + kind + " first.");
      }
    }
  }
}

function validateFlights(plan: Layout) {
  for (const [key, value] of Object.entries(plan)) {
    if (!key.startsWith("stair,")) continue;
    const [, from, to, x, z] = key.split(",").map(Number);
    const builtin = links.some((l) => stairKey(l) === key);
    if (
      ![from, to, x, z].every(Number.isSafeInteger) ||
      key !== stairKey({ from, to, x, z }) ||
      value !== (builtin ? "remove" : "add")
    )
      throw Error("Invalid staircase.");
  }
  const list = stairsFor(plan);
  for (const l of list) {
    if (
      l.from === 1 &&
      destinations({ deck: 1, x: l.x, z: l.z }, list).length === 2
    )
      checkMiddleExit(plan, l.x, l.z);
  }
  for (const l of list)
    clearance(
      plan,
      l,
      list.filter((a) => a !== l),
    );
}

// Check the three interior decks together. Engineering also connects through
// the side walkways, and stairs may be the only route between two rooms.
export function validateLayout(plan: Layout, p?: Position) {
  if (!plan || typeof plan !== "object" || Array.isArray(plan))
    throw Error("Invalid layout.");
  validateFlights(plan);
  validateTurns(plan);
  const paths = interiorStairs(plan);
  for (const [key, value] of Object.entries(plan)) {
    if (key.startsWith("wall,")) {
      const face = faces.find(f => wallKey(f) === key);
      if (!face || typeof value !== "string" || value.split(",").length !== 3 ||
          value.split(",").some((v, i) => !Object.hasOwn(fittings, v) || (v === "desk" && i !== 0)))
        throw Error("Invalid Habitat wall at " + key);
      continue;
    }
    if (key.startsWith("stair,") || key.startsWith("turn,")) continue;
    const [d, x, z] = key.split(",").map(Number);
    if (
      key !== [d, x, z].join() ||
      !editable(d, x, z) ||
      (value === "floor" && !!flightAt(d, x, z, links)) ||
      typeof value !== "string" ||
      !Object.hasOwn(tools, value)
    )
      throw Error("Invalid tile or protected cell at " + key);
  }
  for (const face of faces) {
    const { x, z } = face;
    const kind = tile(1, x, z, plan, paths);
    // Beds fit below the middle third. Other floor furniture clears the top third.
    const occupied = kind === "floor" || kind === "platform" ? 0
      : kind === "bed" ? 1 : kind === "stairs" || kind === "landing" ? 3 : 2;
    if (slots(face, plan).slice(0, occupied).some(v => fittings[v]))
      throw new CellError(1, x, z, "Clear the floor or remove the wall furniture.");
  }
  if (p && !validPosition(p, plan)) throw Error("Leave room for the player.");
  const seen = new Set<string>();
  const todo: Position[] = [{ deck: 1, x: 0, z: 0 }];
  while (todo.length) {
    const point = todo.pop()!;
    const { deck: d, x, z } = point;
    const key = [d, x, z].join();
    if (
      d < 0 ||
      d > 2 ||
      Math.abs(x) > 5 ||
      Math.abs(z) > 7 ||
      seen.has(key) ||
      !open(d, x, z, plan, paths)
    )
      continue;
    seen.add(key);
    for (const offset of [-1, 1])
      todo.push({ deck: d, x: x + offset, z }, { deck: d, x, z: z + offset });
    for (const s of paths) {
      const low = s.landings[0], high = s.landings.at(-1)!;
      if (low.deck === d && low.x === x && low.z === z) todo.push(high);
      if (high.deck === d && high.x === x && high.z === z) todo.push(low);
    }
  }
  for (let d = 0; d <= 2; d++)
    for (let z = -7; z <= 7; z++)
      for (let x = -5; x <= 5; x++) {
        if (open(d, x, z, plan, paths) && !seen.has([d, x, z].join()))
          throw new CellError(d, x, z, "This area is unreachable.");
      }
}
