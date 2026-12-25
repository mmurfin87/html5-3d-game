// Turns any building footprint into one made of whole grid cells. The exterior,
// the rooms and the collisions are all built from the result, so they always agree.
export type Point = { x: number; z: number };
type Corner = [number, number];
export type Edge = { i: number; j: number; di: number; dj: number; length: number; ni: number; nj: number };
export type Outline = {
  // Where cell corner 0,0 is, the direction of +i, and the size of a cell. +j is
  // a quarter turn on from +i, from x toward z.
  readonly origin: Point;
  readonly u: Point;
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  readonly edges: readonly Edge[]; // Clockwise on the map. `n` points outward.
  readonly area: number; // In cells.
  has(i: number, j: number): boolean;
};

const signedArea = (loop: readonly Corner[]) => loop.reduce((sum, [x, z], k) => {
  const [a, b] = loop[(k + 1) % loop.length];
  return sum + x * b - a * z;
}, 0) / 2;

// Fill every cell whose center is inside the loop.
function raster(loop: readonly (readonly [number, number])[], columns: number, rows: number) {
  const mask = new Uint8Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    const y = j + .5, xs: number[] = [];
    for (let k = 0; k < loop.length; k++) {
      const [ax, az] = loop[k], [bx, bz] = loop[(k + 1) % loop.length];
      if (az <= y !== bz <= y) xs.push(ax + (bx - ax) * (y - az) / (bz - az));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let i = Math.max(0, Math.ceil(xs[k] - .5)); i < Math.min(columns, Math.ceil(xs[k + 1] - .5)); i++) mask[j * columns + i] = 1;
  }
  return mask;
}
// Keep the largest piece, and close up cells that only touch at a corner.
function tidy(mask: Uint8Array, columns: number, rows: number) {
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < columns && j < rows ? mask[j * columns + i] : 0;
  let again = true;
  while (again) {
    again = false;
    for (let j = 1; j < rows; j++) for (let i = 1; i < columns; i++) {
      const a = at(i - 1, j - 1), b = at(i, j - 1), c = at(i - 1, j), d = at(i, j);
      if (a === d && b === c && a !== b) {
        mask[j * columns + (a ? i - 1 : i)] = 1;
        again = true;
      }
    }
  }
  const seen = new Uint8Array(mask.length);
  let best: number[] = [];
  for (let k = 0; k < mask.length; k++) {
    if (!mask[k] || seen[k]) continue;
    const piece = [k];
    seen[k] = 1;
    const visit = (next: number) => {
      if (!mask[next] || seen[next]) return;
      seen[next] = 1;
      piece.push(next);
    };
    for (let n = 0; n < piece.length; n++) {
      const here = piece[n], i = here % columns;
      if (i > 0) visit(here - 1);
      if (i < columns - 1) visit(here + 1);
      if (here >= columns) visit(here - columns);
      if (here + columns < mask.length) visit(here + columns);
    }
    if (piece.length > best.length) best = piece;
  }
  mask.fill(0);
  for (const k of best) mask[k] = 1;
  return best.length;
}
// Walk around the outside with the building on the right hand (+z is down the map).
function trace(mask: Uint8Array, columns: number): Corner[] {
  const first = mask.indexOf(1), rows = mask.length / columns;
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < columns && j < rows && !!mask[j * columns + i];
  const start: Corner = [first % columns, Math.floor(first / columns)];
  const loop: Corner[] = [];
  let [i, j] = start, di = 1, dj = 0;
  do {
    // The two cells ahead, to the left and right of the way we are going.
    const ahead = (side: number) => at(Math.floor(i + (di - dj * side) / 2), Math.floor(j + (dj + di * side) / 2));
    const turn = ahead(-1) ? -1 : ahead(1) ? 0 : 1;
    if (turn) {
      loop.push([i, j]);
      [di, dj] = turn > 0 ? [-dj, di] : [dj, -di];
    }
    i += di;
    j += dj;
  } while (i !== start[0] || j !== start[1]);
  if (!loop.some(([a, b]) => a === start[0] && b === start[1])) loop.push(start);
  return loop;
}
// Drop corners that lie along a straight wall, and walls with no length.
function straighten(loop: Corner[]) {
  for (let k = 0; k < loop.length && loop.length > 3;) {
    const [ax, az] = loop.at(k - 1)!, [x, z] = loop[k], [bx, bz] = loop[(k + 1) % loop.length];
    if ((ax === x && x === bx) || (az === z && z === bz)) {
      loop.splice(k, 1);
      k = Math.max(0, k - 2);
    } else k++;
  }
  return loop;
}
// Whether two walls that are not neighbors touch.
function collides(loop: readonly Corner[]) {
  // Buildings with slanted walls have hundreds of these, and this is asked for each
  // step that might be slid away, so it makes no lists.
  const n = loop.length;
  for (let k = 0; k < n; k++) {
    const a = loop[k], b = loop[(k + 1) % n];
    const left = Math.min(a[0], b[0]), right = Math.max(a[0], b[0]), top = Math.min(a[1], b[1]), bottom = Math.max(a[1], b[1]);
    for (let m = k + 2; m < n - Number(k === 0); m++) {
      const c = loop[m], d = loop[(m + 1) % n];
      if (right >= Math.min(c[0], d[0]) && Math.max(c[0], d[0]) >= left && bottom >= Math.min(c[1], d[1]) && Math.max(c[1], d[1]) >= top) return true;
    }
  }
  return false;
}
// A number for the wall from one corner to the next. Corners are whole cells of a
// grid a few thousand across at most.
const name = (a: Corner, b: Corner) => ((a[0] * 8192 + a[1]) * 8192 + b[0]) * 8192 + b[1];
// The same, given that no two walls of `before` touched: only the walls that were
// not in it can have come to touch anything.
function touches(loop: readonly Corner[], before: readonly Corner[]) {
  const old = new Set<number>(), n = loop.length;
  for (let k = 0; k < before.length; k++) old.add(name(before[k], before[(k + 1) % before.length]));
  for (let k = 0; k < n; k++) {
    const a = loop[k], b = loop[(k + 1) % n];
    if (old.has(name(a, b))) continue;
    const left = Math.min(a[0], b[0]), right = Math.max(a[0], b[0]), top = Math.min(a[1], b[1]), bottom = Math.max(a[1], b[1]);
    for (let m = 0; m < n; m++) {
      // Neighbors share a corner.
      if (m === k || m === (k + 1) % n || k === (m + 1) % n) continue;
      const c = loop[m], d = loop[(m + 1) % n];
      if (right >= Math.min(c[0], d[0]) && Math.max(c[0], d[0]) >= left && bottom >= Math.min(c[1], d[1]) && Math.max(c[1], d[1]) >= top) return true;
    }
  }
  return false;
}
// Slide away steps one cell deep and slivers one cell wide, moving the shorter
// neighbor onto the line of the longer one. It stops between slides, as a resort
// with thousands of them takes a second.
function* smooth(loop: Corner[]): Generator<undefined, Corner[]> {
  const length = (k: number, from = loop) => {
    const a = from[k], b = from[(k + 1) % from.length];
    return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  };
  const kept = new Set<number>();
  // A convention center with slanted walls has thousands of steps. Each slide only
  // moves a wall or two, so only those need testing against the rest, as long as
  // nothing touched to begin with.
  const sound = !collides(loop);
  while (loop.length > 4) {
    yield;
    const k = loop.findIndex((p, n) => length(n) < 2 && !kept.has(name(p, loop[(n + 1) % loop.length])));
    if (k < 0) break;
    const n = loop.length, before = (k + n - 1) % n, after = (k + 1) % n;
    const across = loop[k][0] === loop[after][0] ? 1 : 0; // The coordinate this wall runs along.
    const next = loop.map(p => [...p] as Corner);
    if (length(before) >= length(after)) next[after][across] = next[(k + 2) % n][across] = loop[k][across];
    else next[k][across] = next[before][across] = loop[after][across];
    straighten(next);
    // Leave it alone if the walls would meet.
    if (next.length < 4 || signedArea(next) <= 0 || (sound ? touches(next, loop) : collides(next))) kept.add(name(loop[k], loop[after]));
    else loop = next;
  }
  return loop;
}

export function gridOutline(ring: readonly Point[], cell: number) {
  const steps = outlining(ring, cell);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
// The same a little at a time, for a server with a world to keep going meanwhile.
export function* outlining(ring: readonly Point[], cell: number): Generator<undefined, Outline | undefined> {
  const last = ring.at(-1)!, points = last.x === ring[0].x && last.z === ring[0].z ? ring.slice(0, -1) : ring;
  const sides = points.map((p, k) => {
    const q = points[(k + 1) % points.length];
    return { p, angle: Math.atan2(q.z - p.z, q.x - p.x), length: Math.hypot(q.x - p.x, q.z - p.z) };
  });
  // Face the way most of the walls do. A quarter turn makes no difference.
  const lean = Math.atan2(sides.reduce((s, e) => s + e.length ** 2 * Math.sin(4 * e.angle), 0),
    sides.reduce((s, e) => s + e.length ** 2 * Math.cos(4 * e.angle), 0)) / 4;
  const u = { x: Math.cos(lean), z: Math.sin(lean) };
  const local = (p: Point) => [(p.x * u.x + p.z * u.z) / cell, (p.z * u.x - p.x * u.z) / cell] as const;
  // Line the grid up with the long walls, so they hardly move.
  const phase = [0, 1].map(axis => {
    let sin = 0, cos = 0;
    for (const { p, angle, length } of sides) {
      const along = Math.abs(axis ? Math.cos(angle - lean) : Math.sin(angle - lean));
      if (along < .98) continue;
      const at = 2 * Math.PI * local(p)[axis];
      sin += length * Math.sin(at);
      cos += length * Math.cos(at);
    }
    return Math.atan2(sin, cos) / (2 * Math.PI);
  });
  const shape = points.map(p => local(p).map((v, axis) => v - phase[axis]));
  const [left, top] = [0, 1].map(axis => Math.floor(Math.min(...shape.map(p => p[axis])) + 1e-6));
  const [columns, rows] = [left, top].map((low, axis) => Math.ceil(Math.max(...shape.map(p => p[axis])) - 1e-6) - low);
  if (!(columns > 0 && rows > 0)) return;
  const mask = raster(shape.map(p => [p[0] - left, p[1] - top] as const), columns, rows);
  yield;
  if (!tidy(mask, columns, rows)) return;
  yield;
  const loop = yield* smooth(straighten(trace(mask, columns)));
  const cells = raster(loop, columns, rows), area = signedArea(loop);
  const [i, j] = [left + phase[0], top + phase[1]];
  return {
    u, cell, columns, rows, area,
    origin: { x: (i * u.x - j * u.z) * cell, z: (i * u.z + j * u.x) * cell },
    edges: loop.map(([a, b], k) => {
      const [c, d] = loop[(k + 1) % loop.length], di = Math.sign(c - a), dj = Math.sign(d - b);
      return { i: a, j: b, di, dj, length: Math.abs(c - a) + Math.abs(d - b), ni: dj, nj: -di };
    }),
    has: (a, b) => a >= 0 && b >= 0 && a < columns && b < rows && !!cells[b * columns + a],
  };
}
// A point in cells, back on the map.
export function corner({ origin, u, cell }: Pick<Outline, "origin" | "u" | "cell">, i: number, j: number): Point {
  return { x: origin.x + (i * u.x - j * u.z) * cell, z: origin.z + (i * u.z + j * u.x) * cell };
}
