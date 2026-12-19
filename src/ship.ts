export const decks = ["Engineering", "Habitat", "Greenhouse", "Roof gangway"];
export const roofDeck = 3;
export const switchback = [
  { x: -2, z: 8, deck: 2 },
  { x: -2, z: 10, deck: 2 + 1 / 3 },
  { x: 0, z: 10, deck: 2 + 2 / 3 },
  { x: 0, z: 8, deck: roofDeck },
];
export const links = [
  { x: -2, z: 2, from: 0, to: 1 },
  { x: 2, z: 0, from: 1, to: 2 },
  { x: 1, z: -3, from: 0, to: 2 },
];
export type Position = { x: number; z: number; deck: number };

export const stations = [
  { x: -3, name: "autopilot", color: 0x42e0ed },
  { x: -1, name: "solar", color: 0xffbf39 },
] as const;
export function stationAt(p: Position) {
  if (p.deck !== 0 || Math.round(p.z) !== -8) return;
  return stations.find((s) => Math.round(p.x) === s.x)?.name;
}
// The lower landing is at z. Each rise takes a full grid cell toward the bow.
export function upperZ(l: (typeof links)[number]) {
  return l.z - (l.to - l.from) - 1;
}
export function destination({ x, z, deck }: Position) {
  for (const l of links) {
    if (l.x !== Math.round(x)) continue;
    if (deck === l.from && Math.round(z) === l.z) return l.to;
    if (deck === l.to && Math.round(z) === upperZ(l)) return l.from;
  }
}
export const roadDeck = -2;
export const ladderTop = { deck: 0, x: 2, z: -11 };
export const ladderFoot = { deck: roadDeck, x: -1, z: -11 };
export const roadHeight = -4.39;
export function tile(d: number, x: number, z: number) {
  if (d === roadDeck)
    return (z === ladderFoot.z && x === ladderFoot.x) ||
      (z < ladderFoot.z && z >= -18 && Math.abs(x) <= 7)
      ? "road"
      : "void";
  if (
    d === 0 &&
    x >= 1 &&
    x <= 4 &&
    (z === -8 ||
      z === -9 ||
      (z === -10 && x >= 2) ||
      (z === ladderTop.z && (x === ladderTop.x || x === 3)))
  )
    return "patio";
  if (d === -1) return Math.abs(x) === 7 && Math.abs(z) <= 7 ? "walk" : "void";
  const a = Math.abs(x),
    b = Math.abs(z);
  if (d === 0 && z === -8 && x >= -5 && x <= 0)
    return x === -5 ? "walk" : x === -4 ? "door" : "cab";
  if (d === 0 && z === -7 && x === 0) return "door";
  if (d === 0 && z === -7 && x === -3) return "locker";
  if (d === 2 && z === 7 && x === 0) return "door";
  if (d === 2 && z === 8 && a <= 4) return x === -2 ? "landing" : "walk";
  if (d === roofDeck && x === 0 && b <= 7) return "walk";
  if (d > 2)
    return switchback.some(p => p.deck === d && p.x === x && p.z === z)
      ? "landing" : "void";
  if (a > 5 || b > 7) return "void";
  if (a === 5) return d === 0 ? "walk" : "void";
  if (a === 4) return d === 0 && (b === 0 || b === 5) ? "door" : "wall";
  if (destination({ deck: d, x, z }) !== undefined) return "landing";
  if (
    links.some(
      (l) => l.x === x && z < l.z && z > upperZ(l) && d >= l.from && d <= l.to,
    )
  )
    return "stairs";
  // Keep the bow planting aisle accessible around the express stairs.
  if (d === 2 && x === 2 && z === -6) return "floor";
  if (
    d === 2 &&
    ((a === 2 && b >= 2 && b !== 5) ||
      (a === 3 && b !== 0 && b !== 5) ||
      b === 7)
  )
    return "crop";
  if (d === 0 && z === 2 && x === -1) return "floor";
  if (d !== 2 && b === 2 && a !== 0) return "wall";
  if (b === 7 && a <= 2) return d === 0 ? "engine" : z < 0 ? "counter" : "bed";
  if (a === 3 && b === 3) return "locker";
  if (a === 2 && b === 4) return d === 0 ? "engine" : z > 0 ? "bed" : "table";
  if (a === 3 && b === 1) return "plant";
  return "floor";
}
export function open(d: number, x: number, z: number) {
  return ["walk", "door", "landing", "floor", "cab", "patio", "road"].includes(
    tile(d, x, z),
  );
}
export function move(p: Position, dx: number, dz: number) {
  // Test the four corners separately on each axis so the player slides along walls.
  function fits(x: number, z: number) {
    return [-0.2, 0.2].every((i) =>
      [-0.2, 0.2].every((j) =>
        open(p.deck, Math.round(x + i), Math.round(z + j)),
      ),
    );
  }
  if (fits(p.x + dx, p.z)) p.x += dx;
  if (fits(p.x, p.z + dz)) p.z += dz;
}

export const wheelStops = [-3, 3];
export type Passage = {
  start: Position;
  end: Position;
  sign: number;
  progress: number;
  direction?: { x: number; z: number };
};
export function rearPassages(p: Position) {
  if (p.z < 7.5 || p.deck < 2) return [];
  const i = switchback.findIndex(a =>
    a.deck === p.deck && a.x === Math.round(p.x) && a.z === Math.round(p.z));
  if (i < 0) return [];
  const start = switchback[i];
  return [i + 1, i - 1].filter(j => switchback[j]).map(j => {
    const end = switchback[j];
    const direction = { x: (end.x - start.x) / 2, z: (end.z - start.z) / 2 };
    return { start, end, direction, sign: i - j, progress: 0 };
  });
}
export function passage(p: Position): Passage | undefined {
  if (p.deck >= 2 && p.z >= 7.5) return rearPassages(p)[0];
  const x = Math.round(p.x),
    z = Math.round(p.z),
    deck = p.deck;
  if (z === ladderTop.z) {
    if (deck === 0 && x === ladderTop.x)
      return { start: ladderTop, end: ladderFoot, sign: 1, progress: 0 };
    if (deck === roadDeck && x === ladderFoot.x)
      return { start: ladderFoot, end: ladderTop, sign: -1, progress: 0 };
  }
  const next = destination(p);
  if (next !== undefined)
    return {
      start: { x, z, deck },
      end: {
        x,
        z: z + Math.sign(deck - next) * (Math.abs(next - deck) + 1),
        deck: next,
      },
      sign: Math.sign(deck - next),
      progress: 0,
    };
  if (
    wheelStops.includes(z) &&
    ((deck === 0 && Math.abs(x) === 5) || deck === -1)
  ) {
    const end = deck === 0 ? -1 : 0;
    return {
      start: { x, z, deck },
      end: { x: Math.sign(x) * (end === 0 ? 5 : 7), z, deck: end },
      sign: deck === 0 ? 1 : -1,
      progress: 0,
    };
  }
}
export class Walker {
  p: Position;
  route?: Passage;
  // Keep the direction of a held key through a camera cut until the next input.
  private previous = "";
  private frame = 0;
  constructor(p: Position) {
    this.p = p;
  }
  get onLadder() {
    return (
      this.route?.start.deck === roadDeck || this.route?.end.deck === roadDeck
    );
  }
  get offboard() {
    return this.p.deck === roadDeck || this.onLadder;
  }
  get side() {
    if (this.offboard) return 0;
    return Math.abs(this.p.x) >= 4.5 ? Math.sign(this.p.x) : 0;
  }
  get height() {
    const r = this.route;
    if (!r) return this.p.deck;

    if (r.direction) {
      const t = Math.max(0, Math.min(1, 2 * r.progress - 0.5));
      return r.start.deck + (r.end.deck - r.start.deck) * t;
    }
    const rises = Math.abs(r.end.deck - r.start.deck);
    const climbed = Math.max(
      0,
      Math.min(rises, r.progress * (rises + 1) - 0.5),
    );
    return r.start.deck - r.sign * climbed;
  }
  step(horizontal: number, vertical: number, dt: number, parked = true) {
    const p = this.p;
    const input = horizontal + "," + vertical;
    if (input !== this.previous) {
      this.previous = input;
      this.frame = this.side;
    }
    const x =
      p.deck === roadDeck
        ? -horizontal
        : this.frame
          ? vertical * this.frame
          : horizontal;
    const z =
      p.deck === roadDeck
        ? -vertical
        : this.frame
          ? -horizontal * this.frame
          : vertical;
    const rear = p.deck >= 2 && p.z >= 7.5;
    const candidate = rear
      ? rearPassages(p).find(r => r.direction?.x === horizontal && r.direction.z === vertical)
      : passage(p);
    if (
      !this.route &&
      candidate &&
      (candidate.direction || (vertical === candidate.sign && horizontal === 0)) &&
      this.frame === this.side
    ) {
      if (
        !parked &&
        (candidate.end.deck === roadDeck || candidate.start.deck === roadDeck)
      )
        return { x: 0, z: 0, climbing: false };
      // Approach the center of either landing without snapping across the tile.
      const dx = candidate.start.x - p.x,
        dz = candidate.start.z - p.z;
      const distance = Math.hypot(dx, dz);
      if (distance > dt * 2.9) {
        const factor = (dt * 2.9) / distance;
        p.x += dx * factor;
        p.z += dz * factor;
        return { x: dx, z: dz, climbing: false };
      }
      this.route = candidate;
    }
    if (this.route) {
      const r = this.route;
      const delta = r.direction
        ? (horizontal * r.direction.x + vertical * r.direction.z) * dt * 1.45
        : (vertical * r.sign * dt * 1.45) / Math.abs(r.end.deck - r.start.deck);
      r.progress = Math.min(1, Math.max(0, r.progress + delta));
      p.z = r.start.z + (r.end.z - r.start.z) * r.progress;
      p.x = r.start.x + (r.end.x - r.start.x) * r.progress;
      if (r.progress === 1 || r.progress === 0) {
        Object.assign(p, r.progress === 1 ? r.end : r.start);
        this.route = undefined;
      }
      if (r.direction)
        return { x: r.direction.x * delta, z: r.direction.z * delta, climbing: delta !== 0 };
      return { x: 0, z: 0, climbing: delta !== 0 };
    }
    // Stay centered at the two bends until the player turns or reverses.
    if (p.deck > 2 && p.deck < roofDeck) return { x: 0, z: 0, climbing: false };
    const scale = (dt * 2.9) / Math.max(1, Math.hypot(x, z));
    const before = { ...p };
    move(p, x * scale, z * scale);
    // Stop at the center of the top landing when the climb key stays held.
    if (p.deck === 0 && Math.round(p.x) === ladderTop.x && p.z < ladderTop.z)
      p.z = ladderTop.z;
    // Center a doorway crossing on the narrow gangway.
    if (p.deck === -1) p.x = Math.sign(p.x) * 7;
    if (p.deck >= 0) {
      if (Math.abs(before.x) < 4.5 && this.side) p.x = this.side * 4.71;
      if (!this.frame && this.side && Math.abs(p.x) > 5) p.x = 5 * this.side;
    }
    return { x: p.x - before.x, z: p.z - before.z, climbing: false };
  }
}
