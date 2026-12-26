import { bedKind, footOf, headingOf, isBedKind, type Bed } from "./beds.ts";
import { checkExits, checkReach, editable } from "./layout.ts";
import { factoryBody, open, original, stairsFor, tile, type Layout, type Position } from "./ship.ts";
import { directions, type Heading } from "./staircase.ts";
import { faces, fittings, slots, wallKey } from "./walls.ts";

// Layouts from when a bed was one cell, called just "bed", and the factory truck had five
// of them side by side along the stern and two further forward.

// Where each of those is in the factory plan now. The outer ones come first, so that each
// has moved out of the way of the next.
const successors: [from: Position, to: Bed][] = [
  ...[-2, 2, -1, 1, 0].map((x): [Position, Bed] => [{ deck: 1, x, z: 7 }, { deck: 1, x: 2 * x, z: 7, heading: "S" }]),
  [{ deck: 1, x: -2, z: 4 }, { deck: 1, x: -3, z: 4, heading: "W" }],
  [{ deck: 1, x: 2, z: 4 }, { deck: 1, x: 3, z: 4, heading: "E" }],
];
const id = ({ deck, x, z }: Position) => [deck, x, z].join();
const beside = ({ deck, x, z }: Position) => Object.values(directions).map((d) => ({ deck, x: x + d.x, z: z + d.z }));

// Give each old bed a second cell. The old cell stays under the pillow if the bed has to
// stay where it is. One with no room for a foot is taken out. Also says where each went.
export function longBeds(old: Layout): { plan: Layout; moved: [Position, Bed | undefined][] } {
  if (!old || typeof old !== "object" || Object.values(old).some((kind) => typeof kind === "string" && isBedKind(kind)))
    return { plan: old, moved: [] };
  const factory = factoryBody(old), plan = { ...old }, touched = new Set<string>();
  function put(cell: Position, kind: string) {
    plan[id(cell)] = kind;
    touched.add(id(cell));
  }
  // Start from the factory floor as it was.
  if (factory) {
    for (const [, bed] of successors) for (const cell of [bed, footOf(bed)]) if (!Object.hasOwn(old, id(cell))) put(cell, "floor");
    for (const [cell] of successors) if (!Object.hasOwn(old, id(cell))) put(cell, "bed");
  }
  const beds: Position[] = factory ? successors.map(([from]) => from).filter((p) => tile(p.deck, p.x, p.z, plan) === "bed") : [];
  for (const deck of [0, 1, 2]) for (let z = -7; z <= 7; z++) for (let x = -4; x <= 4; x++)
    if (tile(deck, x, z, plan) === "bed" && editable(deck, x, z, plan) && !beds.some((b) => b.deck === deck && b.x === x && b.z === z)) beds.push({ deck, x, z });
  const reaches = (plan: Layout) => { try { checkExits(plan, stairsFor(plan)); checkReach(plan); return true; } catch { return false; } };

  // The plan with this bed in place of the old one, and how much it is in the way: whether
  // nobody can get in from the side, then how many ways pass its foot, most of all the
  // middle of the deck.
  function lay(from: Position, bed: Bed) {
    const foot = footOf(bed), cleared = { ...plan, [id(from)]: "floor" };
    for (const cell of [bed, foot]) {
      if (!editable(cell.deck, cell.x, cell.z, cleared) || !["floor", "room"].includes(tile(cell.deck, cell.x, cell.z, cleared)) ||
        faces.some((f) => f.deck === cell.deck && f.x === cell.x && f.z === cell.z && fittings[slots(f, cleared)[0]])) return;
    }
    const next = { ...cleared, [id(bed)]: bedKind(bed.heading), [id(foot)]: "foot" };
    if (!reaches(next)) return;
    const free = (p: Position) => open(p.deck, p.x, p.z, next), { x, z } = directions[bed.heading];
    const sides = [bed, foot].flatMap((c) => [-1, 1].map((s) => ({ deck: c.deck, x: c.x + s * z, z: c.z + s * x }))).some(free);
    const wall = tile(foot.deck, foot.x, foot.z, cleared) === "room";
    return { sides, cost: (sides ? 0 : 100) + (wall ? 50 : 0) + (foot.x === 0 ? 10 : 0) + beside(foot).filter(free).length };
  }
  const moved: [Position, Bed | undefined][] = [];
  for (const from of beds) {
    const successor = factory ? successors.find(([p]) => id(p) === id(from))?.[1] : undefined;
    const pillow: Heading[] = from.z === 7 ? ["S", "N", "E", "W"] : ["N", "S", "E", "W"];
    const choices = pillow.map((heading) => ({ ...from, heading })).map((bed) => ({ bed, fit: lay(from, bed) }))
      .filter((c) => c.fit).sort((a, b) => a.fit!.cost - b.fit!.cost);
    const bed = successor && lay(from, successor)?.sides ? successor : choices[0]?.bed;
    put(from, "floor");
    if (bed) {
      put(bed, bedKind(bed.heading));
      put(footOf(bed), "foot");
    } else if (!reaches(plan)) {
      // Nobody can stand where it was, so leave a plant there, under a bare wall.
      put(from, "plant");
      for (const f of faces) if (f.deck === from.deck && f.x === from.x && f.z === from.z &&
        slots(f, plan).slice(0, 2).some((v) => fittings[v])) plan[wallKey(f)] = "solid,solid,solid";
    }
    moved.push([from, bed]);
  }
  // A layout leaves out what the factory already has there.
  if (factory) for (const key of touched) {
    const [d, x, z] = key.split(",").map(Number);
    if (plan[key] === original(d, x, z)) delete plan[key];
  }
  return { plan, moved };
}
