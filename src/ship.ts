export const decks = ["Engineering", "Habitat", "Greenhouse"];
export const links = [
  { x: -2, z: 0, from: 0, to: 1 },
  { x: 2, z: 0, from: 1, to: 2 },
  { x: 0, z: -5, from: 0, to: 2 },
];
export type Position = { x: number; z: number; deck: number };
export function destination({ x, z, deck }: Position) {
  const link = links.find(
    (l) =>
      l.x === Math.round(x) &&
      l.z === Math.round(z) &&
      (l.from === deck || l.to === deck),
  );
  return link && (link.from === deck ? link.to : link.from);
}
export function tile(d: number, x: number, z: number) {
  if (d === -1) return Math.abs(x) === 6 && Math.abs(z) <= 7 ? "walk" : "void";
  const a = Math.abs(x),
    b = Math.abs(z);
  if (a > 5 || b > 7) return "void";
  if (a === 5) return "walk";
  if (a === 4) return b === 0 || b === 5 ? "door" : "wall";
  if (links.some((l) => l.x === x && l.z === z && d >= l.from && d <= l.to))
    return destination({ deck: d, x, z }) === undefined ? "shaft" : "ladder";
  if (
    d === 2 &&
    ((a === 2 && b >= 2 && b !== 5) ||
      (a === 3 && b !== 0 && b !== 5) ||
      b === 7)
  )
    return "crop";
  if (d !== 2 && b === 2 && a !== 0) return "wall";
  if (b === 7 && a <= 2) return d === 0 ? "engine" : z < 0 ? "counter" : "bed";
  if (a === 3 && b === 3) return "locker";
  if (a === 2 && b === 4) return d === 0 ? "engine" : z > 0 ? "bed" : "table";
  if (a === 3 && b === 1) return "plant";
  return "floor";
}
export function open(d: number, x: number, z: number) {
  return ["walk", "door", "ladder", "floor"].includes(tile(d, x, z));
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
};
export function passage(p: Position): Passage | undefined {
  const x = Math.round(p.x),
    z = Math.round(p.z),
    deck = p.deck;
  const next = destination(p);
  if (next !== undefined)
    return {
      start: { x, z, deck },
      end: { x, z, deck: next },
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
      end: { x: Math.sign(x) * (end === 0 ? 5 : 6), z, deck: end },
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
  get side() {
    return Math.abs(this.p.x) >= 4.5 ? Math.sign(this.p.x) : 0;
  }
  get height() {
    const r = this.route;
    return r
      ? r.start.deck + (r.end.deck - r.start.deck) * r.progress
      : this.p.deck;
  }
  step(horizontal: number, vertical: number, dt: number) {
    const p = this.p;
    const input = horizontal + "," + vertical;
    if (input !== this.previous) {
      this.previous = input;
      this.frame = this.side;
    }
    const x = this.frame ? vertical * this.frame : horizontal;
    const z = this.frame ? -horizontal * this.frame : vertical;
    const candidate = passage(p);
    if (
      !this.route &&
      candidate &&
      vertical === candidate.sign &&
      horizontal === 0 &&
      this.frame === this.side
    ) {
      this.route = candidate;
      Object.assign(p, candidate.start);
    }
    if (this.route) {
      const r = this.route;
      const delta =
        (vertical * r.sign * dt * 1.45) / Math.abs(r.end.deck - r.start.deck);
      r.progress = Math.min(1, Math.max(0, r.progress + delta));
      p.x = r.start.x + (r.end.x - r.start.x) * r.progress;
      if (r.progress === 1 || r.progress === 0) {
        Object.assign(p, r.progress === 1 ? r.end : r.start);
        this.route = undefined;
      }
      return { x: 0, z: 0, climbing: delta !== 0 };
    }
    const scale = (dt * 2.9) / Math.max(1, Math.hypot(x, z));
    const before = { ...p };
    move(p, x * scale, z * scale);
    // Center a doorway crossing on the narrow gangway.
    if (p.deck === -1) p.x = Math.sign(p.x) * 6;
    if (p.deck >= 0) {
      if (Math.abs(before.x) < 4.5 && this.side) p.x = this.side * 4.71;
      if (!this.frame && this.side && Math.abs(p.x) > 5) p.x = 5 * this.side;
    }
    return { x: p.x - before.x, z: p.z - before.z, climbing: false };
  }
}
