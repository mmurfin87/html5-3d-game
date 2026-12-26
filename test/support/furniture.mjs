// What has to hold wherever a drawn building is furnished.
import assert from "node:assert/strict";
import { deck, door, floor, lock, runs } from "../../src/blueprint.ts";
import { long } from "../../src/floorPlan.ts";

const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// How many parts a storey is in for someone who can open every door but not climb over furniture.
function parts(site, storey, furnished) {
  const { columns, rows } = site.blueprint, seen = new Set(), key = (i, j) => j * columns + i;
  const stands = (i, j) => [floor, deck].includes(site.kind(i, j, storey)) && !site.stepped(i, j, storey) && !(furnished && site.furniture[storey].has(site.key(i, j)));
  let count = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    if (!stands(i, j) || seen.has(key(i, j))) continue;
    count++;
    seen.add(key(i, j));
    const queue = [[i, j]];
    for (const [a, b] of queue) sides.forEach(([x, z], side) => {
      const c = a + x, d = b + z, between = site.between(a, b, side, storey);
      if (between && between !== door && between !== lock || !stands(c, d) || seen.has(key(c, d))) return;
      seen.add(key(c, d));
      queue.push([c, d]);
    });
  }
  return count;
}

export function leavesWay(site) {
  const { levels, stairs, guns, power } = site.blueprint;
  const free = (i, j, storey, what) => assert.ok(!site.furniture[storey].has(site.key(i, j)), `${site.furniture[storey].get(site.key(i, j))?.piece} ${what} at ${i}, ${j} on storey ${storey}`);
  levels.forEach((level, storey) => {
    for (const { piece, i, j, turn } of site.furniture[storey].values()) {
      assert.ok(piece && turn >= 0 && turn < 4);
      assert.equal(site.kind(i, j, storey), floor, piece + " stands on a floor");
      assert.ok(!site.stepped(i, j, storey), piece + " is off the stairs");
      // Whatever is two cells long has its foot in front of it, and no foot is without the rest.
      const [x, z] = sides[(turn + 2) % 4], way = piece === "foot" ? -1 : 1, other = site.furniture[storey].get(site.key(i + x * way, j + z * way));
      if (piece === "foot") assert.ok(long.has(other?.piece) && other.turn === turn, "a foot belongs to something");
      else if (long.has(piece)) {
        assert.ok(other?.piece === "foot" && other.turn === turn, piece + " has its other half");
        assert.ok(!site.between(i, j, (turn + 2) % 4, storey), piece + " does not go through a wall");
      }
    }
    for (const { i, j, length, top, kind } of runs(level.edges)) if (kind === door || kind === lock) for (let n = 0; n < length; n++) {
      const [a, b] = top ? [i + n, j] : [i, j + n];
      free(a, b, storey, "in a doorway");
      free(top ? a : a - 1, top ? b - 1 : b, storey, "in a doorway");
    }
    assert.equal(parts(site, storey, true), parts(site, storey, false), "furniture cuts nothing off on storey " + storey);
  });
  for (const [i, j, di, dj, length, width, low, high] of stairs) for (let w = 0; w < width; w++) for (let s = low; s <= high; s++) {
    if (s < high) free(i - di - dj * w, j - dj + di * w, s, "at the foot of the stairs");
    if (s > low) free(i + di * length - dj * w, j + dj * length + di * w, s, "at the head of the stairs");
  }
  for (const [i, j, top, storey, side] of guns) free(side > 0 && !top ? i - 1 : i, side > 0 && top ? j - 1 : j, storey, "at a gun");
  for (const [i, j, top, storey, side] of power?.controls ?? []) free(side > 0 && !top ? i - 1 : i, side > 0 && top ? j - 1 : j, storey, "at the controls");
}
