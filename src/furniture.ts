type Point = { x: number; z: number };
type Box = Point & { width: number; depth: number };
export type Action =
  "use" | "open" | "take" | "place" | "harvest" | "configure";
export type Portable = {
  id: string;
  location: "carried" | { parent: string; slot: string };
};
// Transfers keep the same identity and reject occupied attachment points.
export function transfer(
  items: Portable[],
  id: string,
  to: Portable["location"],
) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  if (to === "carried") {
    if (item.location === "carried") return;
    item.location = to;
    return "take";
  }
  if (
    item.location !== "carried" ||
    items.some(
      (i) =>
        i.location !== "carried" &&
        i.location.parent === to.parent &&
        i.location.slot === to.slot,
    )
  )
    return;
  item.location = to;
  return "place";
}
export type Placement = {
  id: string;
  deck: number;
  cell: Point;
  offset: Point;
  turns: 0 | 1 | 2 | 3;
  boxes: Box[];
};

// Local +Z is the front face of a piece. Rotate offsets and extents together.
export function bounds(item: Placement) {
  return item.boxes.map(({ x, z, width, depth }) => {
    for (let i = 0; i < item.turns; i++) {
      [x, z] = [z, -x];
      [width, depth] = [depth, width];
    }
    return {
      x: item.cell.x + item.offset.x + x,
      z: item.cell.z + item.offset.z + z,
      width,
      depth,
    };
  });
}
function fixture(id: string, x: number, depth: number, seat = false) {
  const item: Placement = {
    id,
    deck: 0,
    cell: { x, z: seat ? -8 : -9 },
    offset: { x: 0, z: ((seat ? 1 : -1) * (1 - depth)) / 2 },
    turns: seat ? 2 : 0,
    boxes: [{ x: 0, z: 0, width: seat ? 0.65 : 0.96, depth }],
  };
  return { ...item, ...bounds(item)[0] };
}
export const cabItems = {
  dash: fixture("dash", -3, 0.55),
  nav: fixture("nav", -2, 0.65),
  solar: fixture("solar", -1, 0.55),
  map: fixture("map", 0, 0.65),
  seat: fixture("seat", -2, 0.7, true),
};
export function consoleEdge(radius: number) {
  const { nav, dash } = cabItems;
  return {
    near: nav.z + nav.depth / 2 + radius,
    far: dash.z + dash.depth / 2 + radius,
  };
}
const wall = { x: 0.5, z: -9, width: 0.07, depth: 1 };
const solids = [...Object.values(cabItems).flatMap(bounds), wall];
export function blocked(p: Point & { deck: number }, radius: number) {
  return (
    p.deck === 0 &&
    p.z < -7 &&
    solids.some(
      (b) =>
        Math.abs(p.x - b.x) < b.width / 2 + radius - 1e-8 &&
        Math.abs(p.z - b.z) < b.depth / 2 + radius - 1e-8,
    )
  );
}

// Each component owns a reachable section of its parent's working edge.
function target(
  parent: keyof typeof cabItems,
  prompt: string,
  action: Action,
  start = -0.48,
  end = 0.48,
) {
  const item = cabItems[parent];
  return { item, prompt, action, left: item.x + start, right: item.x + end };
}
export const targets = {
  dash: target("dash", "Read instruments", "use"),
  nav: target("nav", "Navigation controls", "configure"),
  solar: target("solar", "Survivor · Solar & security", "configure"),
  radio: target("nav", "Tune radio", "configure", -.07, .36),
  map: target("map", "View map", "use"),
  weather: target("nav", "Weather report", "use", -.36, -.08),
  seat: target("seat", "Sit", "use", -0.325, 0.325),
};
export type Target = keyof typeof targets;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// Clip a segment against both slabs. Touching the endpoint is allowed.
function crosses(p: Point, delta: Point, b: Box) {
  let near = 0,
    far = 1;
  for (const axis of ["x", "z"] as const) {
    const extent = (axis === "x" ? b.width : b.depth) / 2;
    const d = b[axis] - p[axis],
      v = delta[axis];
    if (!v) {
      if (Math.abs(d) >= extent) return false;
      continue;
    }
    const a = (d - extent) / v,
      c = (d + extent) / v;
    near = Math.max(near, Math.min(a, c));
    far = Math.min(far, Math.max(a, c));
  }
  return near + 1e-7 < far;
}
export function select(
  p: Point & { deck: number },
  facing: Point = { x: 0, z: -1 },
  direct?: Target,
) {
  if (p.deck !== 0 || p.z > -7.5 || p.x < -3.5 || p.x > 0.5) return;
  let best: Target | undefined,
    score = -Infinity;
  for (const id of Object.keys(targets) as Target[]) {
    // Overhead equipment shares the navigation aisle. Keep the lower panel
    // accessible unless the player specifically targets an overhead unit.
    if (!direct && (id==="radio" || id==="weather")) continue;
    if (direct && id !== direct) continue;
    const { item, left, right } = targets[id];
    const front = item.z + item.depth / 2;
    const dx = clamp(p.x, left, right) - p.x;
    const dz =
      (id === "seat" ? clamp(p.z, item.z - item.depth / 2, front) : front) -
      p.z;
    const distance = Math.hypot(dx, dz);
    if (
      !distance ||
      distance > 0.99 ||
      solids.some((b) => crosses(p, { x: dx, z: dz }, b))
    )
      continue;
    const alignment =
      (dx * facing.x + dz * facing.z) /
      (distance * Math.hypot(facing.x, facing.z) || 1);
    const rank =
      alignment * 0.38 - distance - 0.25 * Math.abs(p.x - (left + right) / 2);
    if (rank > score) {
      best = id;
      score = rank;
    }
  }
  return best;
}
