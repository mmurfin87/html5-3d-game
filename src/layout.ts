import { straight, type Heading, type Staircase, turns, occupies, turnKey, directions, type Landing } from "./staircase.ts";
import { bedAt, bedKind, bedKinds, footOf, headingOf, isBedKind, type Bed } from "./beds.ts";
import { crossesWall, turretEntry, faces, wallKey, fittings, slots } from "./walls.ts";
import {
  decks, isVan, vanCell, buildCell, levelCount,
  fitsFloor,
  tile,
  links,
  stairKey,
  stairsFor, interiorStairs,
  flightAt,

  baseTile,
  type StairLink,
  open,
  original,
  destinations,
  type Layout,
  type Position,
} from "./ship.ts";

export function levelName(d: number) {
  if (d === -1) return "Engineering";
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
  floor: "Floor",
  void: "Erase",
  room: "Walled floor",
  platform: "Platform",
  wall: "Partition",
  bed: "Bed",
  sofa: "Sofa",
  table: "Table",
  locker: "Locker",
  counter: "Counter",
  plant: "Plant",
  pillow: "Dog bed",
  tree: "Cat tree",
  crop: "Crop",
  pen: "Chicken pen",
  engine: "Machine",
};
// What a layout can put in a cell. The bed tool puts down two of these at once.
const kinds = new Set([...Object.keys(tools).filter(k => k !== "bed"), ...bedKinds]);
export function editable(d: number, x: number, z: number, plan: Layout = {}) {
  if (plan.levels !== undefined) return d < levelCount(plan) && buildCell(d,x,z) && (!isVan(plan) || vanCell(d,x,z));
  return (
    buildCell(d, x, z) &&
    !turretEntry(d, x, z) &&
    !(d === 2 && z === 7) &&
    !(d === 1 && x === 0 && z === 0) &&
    kinds.has(original(d, x, z))
  );
}
export function validPosition(p: Position, plan: Layout) {
  return fitsFloor(p, plan);
}
// A server rounds what it sends to four decimals, which can put someone pressed up
// against a rail or a wall a hair inside it. Move them back out.
const hair = 1e-4;
export function unround(p: Position, plan: Layout) {
  if (validPosition(p, plan)) return;
  for (const [x, z] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const near = { deck: p.deck, x: p.x + x * hair, z: p.z + z * hair };
    if (validPosition(near, plan)) return void Object.assign(p, near);
  }
}

export type StairMode = "up" | "down" | "through";

export const clockwise: Record<Heading, Heading> = { N: "E", E: "S", S: "W", W: "N" };

function offset(x: number, z: number, heading: Heading, steps: number) {
  const dir = directions[heading];
  return { x: x + steps * dir.x, z: z + steps * dir.z };
}
function oriented(heading: Heading) {
  return heading === "N" ? {} : { heading };
}

export function proposed(
  d: number,
  x: number,
  z: number,
  mode: StairMode,
  heading: Heading = "N",
): StairLink {
  return {
    ...offset(x, z, heading, -1),
    ...oriented(heading),
    from: mode === "up" ? d : d - 1,
    to: mode === "down" ? d : d + 1,
  };
}
function clearance(plan: Layout, l: StairLink, others: StairLink[]) {
  if (l.from < 0 || l.to > 2 || l.from >= l.to)
    throw Error("Choose a direction within the three decks.");
  const stairs = straight(l);
  for (let d = l.from; d <= l.to; d++) {
    for (const { x, z } of [...stairs.shaft, ...stairs.landings.filter(p => p.deck === d)]) {
      const end = stairs.landings.some(p => p.deck === d && p.x === x && p.z === z);
      // The spawn must stay walkable. A landing keeps the full cell clear.
      if (!editable(d, x, z, plan) && !(end && d === 1 && x === 0 && z === 0))
        throw new CellError(d, x, z, "Outside editable floor.");
      if (turns(plan).some(s => occupies(s,d,x,z)))
        throw new CellError(d,x,z,"A switchback is here.");
      const overlaps = others.filter(other => flightAt(d, x, z, [other]));
      // Only an incoming and an outgoing flight can share a platform.
      const shared = end && overlaps.length === 1 &&
        destinations({ deck: d, x, z }, overlaps).some(target => d === l.from ? target < d : target > d);
      if (overlaps.length && !shared)
        throw new CellError(d, x, z, "Another staircase is here.");
      const kind = baseTile(d, x, z, plan);
      if (kind !== "floor" && !(end && kind === "platform"))
        throw new CellError(d, x, z, "Clear " + kind + " first.");
    }
  }
}
export function allLevels(plan: Layout, d: number, x: number, z: number, heading: Heading = "N") {
  const middle = offset(x, z, heading, 2 * (1 - d));
  let next = plan;
  for (const l of [
    { from: 0, to: 1, ...offset(middle.x, middle.z, heading, -2), ...oriented(heading) },
    { from: 1, to: 2, ...middle, ...oriented(heading) },
  ]) {
    if (!stairsFor(next).some((other) => stairKey(other) === stairKey(l)))
      next = changeFlight(next, l, true);
  }
  checkMiddleExit(next, middle.x, middle.z);
  return next;
}
function checkMiddleExit(plan: Layout, x: number, z: number) {
  if (!Object.values(directions).some(v => open(1, x + v.x, z + v.z, plan)))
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
function connected(list: StairLink[], old: StairLink) {
  if (old.to - old.from === 2) return [old];
  const middle = straight(old).landings.find(p => p.deck === 1)!;
  return list.filter(l => destinations(middle, [l]).length);
}

export function rotateStair(plan: Layout, d: number, x: number, z: number) {
  const list = stairsFor(plan);
  const old = flightAt(d, x, z, list);
  if (!old) throw Error("Tap a stair tread or platform to rotate.");
  const group = connected(list, old);
  let next = group.reduce((p, l) => changeFlight(p, l, false), plan);
  for (const l of group) {
    const heading = clockwise[l.heading ?? "N"];
    next = changeFlight(next, { from:l.from, to:l.to, x:x-(l.z-z), z:z+(l.x-x), ...oriented(heading) }, true);
  }
  return next;
}

export function cycleStair(plan: Layout, d: number, x: number, z: number, facing: Heading = "N") {
  const list = stairsFor(plan);
  const old = flightAt(d, x, z, list);
  const heading = old ? old.heading ?? "N" : facing;
  const pair = old ? connected(list, old) : [];
  const landing = old && destinations({deck:d,x,z}, [old]).length;
  const shared = pair.length === 2 && (d !== 1 || !!landing);
  if (landing && !(shared && d === 1))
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
        const habitat = offset(x, z, heading, 1 - d);
        const next = allLevels(base, 1, habitat.x, habitat.z, heading);
        const flight = { from: 0, to: 1, ...offset(x, z, heading, -1-d), ...oriented(heading) };
        return { mode, flight, plan: next };
      }
      const tread = offset(x, z, heading, mode === "through" && d === 2 ? -1 : 0);
      const flight = proposed(mode === "through" ? 1 : d, tread.x, tread.z, mode, heading);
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
        if (!editable(d, x, z, plan)) throw new CellError(d, x, z, "Outside editable floor.");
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

export function checkExits(plan: Layout, list: StairLink[]) {
  for (const l of list) {
    if (
      l.from === 1 &&
      destinations({ deck: 1, x: l.x, z: l.z }, list).length === 2
    )
      checkMiddleExit(plan, l.x, l.z);
  }
}

function validateFlights(plan: Layout) {
  for (const [key, value] of Object.entries(plan)) {
    if (!key.startsWith("stair,")) continue;
    const [, from, to, x, z] = key.split(",").map(Number);
    const heading = key.split(",")[5] as Heading | undefined;
    const builtin = links.some((l) => stairKey(l) === key);
    if (
      ![from, to, x, z].every(Number.isSafeInteger) ||
      (heading !== undefined && !Object.hasOwn(directions, heading)) ||
      key !== stairKey({ from, to, x, z, heading }) ||
      value !== (builtin ? "remove" : "add")
    )
      throw Error("Invalid staircase.");
  }
  const list = stairsFor(plan);
  checkExits(plan, list);
  for (const l of list)
    clearance(
      plan,
      l,
      list.filter((a) => a !== l),
    );
}

// Check the three interior decks together. Cockpit also connects through
// the side walkways, and stairs may be the only route between two rooms.
export function validateLayout(plan: Layout, p?: Position) {
  if (!plan || typeof plan !== "object" || Array.isArray(plan))
    throw Error("Invalid layout.");
  const custom = Object.hasOwn(plan,"levels");
  if (custom && (typeof plan.levels !== "string" || !/^[0-3]$/.test(plan.levels)))
    throw Error("Invalid level count.");
  if (Object.hasOwn(plan,"vehicle") && (!isVan(plan) || plan.levels !== "1"))
    throw Error("Invalid vehicle.");
  validateFlights(plan);
  validateTurns(plan);
  const paths = interiorStairs(plan);
  for (const [key, value] of Object.entries(plan)) {
    if (key === "levels" || key === "vehicle") continue;
    if (isVan(plan) && (key.startsWith("wall,") || value === "void" || value === "room"))
      throw Error("The camper has a fixed shell and floor.");
    if (key.startsWith("wall,")) {
      const face = faces.find(f => wallKey(f) === key);
      if (!face || typeof value !== "string" || value.split(",").length !== 3 ||
          value.split(",").some((v, i) => !Object.hasOwn(fittings, v) || (v === "desk" && i !== 0)))
        throw Error("Invalid " + (decks[Number(key.split(",")[1])] ?? "deck") + " wall at " + key);
      continue;
    }
    if (key.startsWith("stair,") || key.startsWith("turn,")) continue;
    const [d, x, z] = key.split(",").map(Number);
    if (
      key !== [d, x, z].join() ||
      !editable(d, x, z, plan) ||
      (!custom && value === "floor" && !!flightAt(d, x, z, links)) ||
      typeof value !== "string" ||
      !kinds.has(value)
    )
      throw Error("Invalid tile or protected cell at " + key);
  }
  for (const face of faces) {
    const { x, z } = face;
    const kind = tile(face.deck, x, z, plan, paths);
    if (kind === "void") continue;
    // Beds fit below the middle third. Other floor furniture clears the top third.
    const occupied = kind === "floor" || kind === "room" || kind === "platform" ? 0
      : isBedKind(kind) || kind === "pillow" ? 1 : kind === "stairs" || kind === "landing" ? 3 : 2;
    if (slots(face, plan).slice(0, occupied).some(v => fittings[v]))
      throw new CellError(face.deck, x, z, "Clear the floor or remove the wall furniture.");
  }
  checkBeds(plan, paths);
  if (p && !validPosition(p, plan)) throw Error("Leave room for the player.");
  checkReach(plan, paths);
}
// Every bed has both its ends, and shares neither.
function checkBeds(plan: Layout, paths: Staircase[]) {
  const feet = new Set<string>();
  for (let d = 0; d <= 2; d++)
    for (let z = -7; z <= 7; z++)
      for (let x = -4; x <= 4; x++) {
        const kind = tile(d, x, z, plan, paths), heading = headingOf(kind);
        if (heading) {
          const foot = footOf({ deck: d, x, z, heading }), key = [foot.x, foot.z, d].join();
          if (tile(d, foot.x, foot.z, plan, paths) !== "foot" || feet.has(key))
            throw new CellError(d, x, z, "This bed has no foot.");
          feet.add(key);
        } else if (kind === "foot" && !bedAt({ deck: d, x, z }, plan))
          throw new CellError(d, x, z, "This bed has no head.");
      }
}
// Everywhere anyone can stand has a way to it.
export function checkReach(plan: Layout, paths = interiorStairs(plan)) {
  const custom = Object.hasOwn(plan,"levels");
  const seen = new Set<string>();
  const todo: Position[] = [custom ? { deck: 0, x: 0, z: -7 } : { deck: 1, x: 0, z: 0 }];
  if (!custom && !open(1,0,0,plan,paths)) throw Error("Keep the Habitat spawn clear.");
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
      for (const next of [{ deck: d, x: x + offset, z }, { deck: d, x, z: z + offset }])
        if (!crossesWall(point, next.x, next.z) && !crossesWall(next, x, z)) todo.push(next);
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

function named(kind: string) { return isBedKind(kind) ? "the bed" : kind; }
// Put one kind of thing in a cell. A layout leaves out whatever was there to begin with.
function put(plan: Layout, { deck: d, x, z }: Position, kind: string) {
  const key = [d, x, z].join();
  if (kind === (isVan(plan) ? "floor" : plan.levels === undefined ? original(d, x, z) : "void")) delete plan[key];
  else plan[key] = kind;
}
function clearBed(plan: Layout, bed: Bed) {
  const next = { ...plan };
  for (const cell of [bed, footOf(bed)]) put(next, cell, "floor");
  return next;
}
// Paint one cell. Anything over one end of a bed takes the whole bed away.
export function paintCell(plan: Layout, d: number, x: number, z: number, kind: string) {
  const cell = { deck: d, x, z }, bed = bedAt(cell, plan), next = bed ? clearBed(plan, bed) : { ...plan };
  put(next, cell, kind);
  return next;
}
function placeBed(plan: Layout, bed: Bed) {
  const next = { ...plan };
  for (const cell of [bed, footOf(bed)]) {
    const { deck: d, x, z } = cell, kind = tile(d, x, z, plan);
    if (!editable(d, x, z, plan)) throw new CellError(d, x, z, "Outside editable floor.");
    if (kind !== "floor" && kind !== "room") throw new CellError(d, x, z, kind === "void" ? "A bed needs floor." : "Clear " + named(kind) + " first.");
    put(next, cell, cell === bed ? bedKind(bed.heading) : "foot");
  }
  return next;
}
// Lay a bed with its pillow in this cell, or turn the one that is here to the next way it
// fits. Never cut the vehicle in two, though one still being built may already be.
export function layBed(plan: Layout, d: number, x: number, z: number, facing: Heading = "N") {
  const old = bedAt({ deck: d, x, z }, plan), base = old ? clearBed(plan, old) : plan;
  let sound = true, obstruction: unknown;
  try { validateLayout(plan); } catch { sound = false; }
  let heading = old ? clockwise[old.heading] : facing;
  for (let i = 0; i < (old ? 3 : 4); i++, heading = clockwise[heading]) {
    const bed = { deck: d, x: old?.x ?? x, z: old?.z ?? z, heading };
    try {
      const next = placeBed(base, bed);
      if (sound) validateLayout(next);
      return { plan: next, bed };
    } catch (error) {
      obstruction ??= error;
    }
  }
  throw obstruction;
}
