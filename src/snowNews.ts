import { applySnow, type Deposit, type SnowSample } from "./snow.ts";

// How a server tells browsers about the snow. What the weather does to it takes only
// arithmetic, which comes out exactly the same everywhere, so browsers are told the
// weather and work out the rest. The server keeps the same copy they have, and
// corrects the places where footprints, shovels, doors and wings have made a difference.

export type SnowNews = {
  fell?: SnowSample[][]; // Each group settles in one pass.
  cells?: Record<number, string>; // By surface, then by cell. See `write`.
};
const near = 0.004; // Metres.
const heavy = 1; // kg/m².
const fine = 2000, scale = 20; // Steps in a metre and in a kg/m².

const copyOf = (d: Deposit): Deposit => ({ ...d, ...(d.grid ? { grid: { ...d.grid, mass: [...d.grid.mass], depth: [...d.grid.depth] } } : {}) });
const apart = (h: number, m: number, h2: number, m2: number) => Math.abs(h - h2) > near || Math.abs(m - m2) > heavy;
// A layer keeps a density that snow can have.
function settle(depth: number, mass: number) {
  const m = mass / scale;
  return [Math.max(m / 400, Math.min(m / 80, depth / fine)), m];
}
function total(d: Deposit) {
  const { mass, depth } = d.grid!;
  d.mass = mass.reduce((a, b) => a + b, 0) / mass.length;
  d.depth = depth.reduce((a, b) => a + b, 0) / depth.length;
}
const code = (n: number) => n ? n.toString(36) : "";
const number = (text = "") => text ? parseInt(text, 36) : 0;

// Every cell that is off: how many to skip since the last, its depth and its mass.
// With "=" in front, one depth and mass for the whole surface.
function write(real: Deposit, told: Deposit): string | undefined {
  const g = real.grid;
  if (!g) {
    const off = told.grid ? told.grid.depth.some((h, i) => apart(h, told.grid!.mass[i], real.depth, real.mass))
      : apart(told.depth, told.mass, real.depth, real.mass);
    return off ? `=${code(Math.round(real.depth * fine))},${code(Math.round(real.mass * scale))}` : undefined;
  }
  let last = -1;
  const all: string[] = [], { depth, mass } = g, t = told.grid;
  for (let i = 0; i < depth.length; i++) {
    if (!apart(depth[i], mass[i], t ? t.depth[i] : told.depth, t ? t.mass[i] : told.mass)) continue;
    all.push(`${code(i - last - 1)},${code(Math.round(depth[i] * fine))},${code(Math.round(mass[i] * scale))}`);
    last = i;
  }
  return all.length ? `${depth.length};${all.join(";")}` : undefined;
}
function read(d: Deposit, text: string) {
  if (text[0] === "=") {
    const [h, m] = text.slice(1).split(",");
    [d.depth, d.mass] = settle(number(h), number(m));
    delete d.grid;
    return;
  }
  const [count, ...all] = text.split(";"), size = Number(count);
  const g = d.grid ??= { depth: Array(size).fill(d.depth), mass: Array(size).fill(d.mass), revision: 0 };
  let i = -1;
  for (const cell of all) {
    const [skip, h, m] = cell.split(",");
    i += number(skip) + 1;
    [g.depth[i], g.mass[i]] = settle(number(h), number(m));
  }
  g.revision++;
  total(d);
}
export function hear(snow: Deposit[], { fell = [], cells = {} }: SnowNews) {
  for (const samples of fell) applySnow(snow, samples);
  for (const [i, text] of Object.entries(cells)) read(snow[Number(i)], text);
}

// The server's side: what browsers have been told.
export class SnowTeller {
  readonly told: Deposit[];
  constructor(real: readonly Deposit[]) { this.told = real.map(copyOf); }
  tell(real: readonly Deposit[], fell: SnowSample[][]): SnowNews | undefined {
    const news: SnowNews = fell.length ? { fell } : {}, { told } = this;
    hear(told, news);
    const cells = real.flatMap((d, i) => {
      const text = write(d, told[i]);
      return text ? [[i, text] as const] : [];
    });
    if (cells.length) hear(told, { cells: news.cells = Object.fromEntries(cells) });
    return fell.length || cells.length ? news : undefined;
  }
}

// The browser's side. What this player does to the snow shows at once in `shown`.
// The rest is kept apart, so that it stays the same as the server's.
export class SnowListener {
  readonly #told: Deposit[];
  readonly #shown: Deposit[];
  constructor(shown: Deposit[]) {
    this.#shown = shown;
    this.#told = shown.map(copyOf);
  }
  hear(news: SnowNews) {
    hear(this.#told, news);
    hear(this.#shown, news);
  }
  // Put right whatever turned out differently here.
  mend() {
    this.#told.forEach((d, i) => {
      const s: Deposit = this.#shown[i], g = s.grid, t = d.grid;
      if (!g && !t && s.depth === d.depth && s.temperature === d.temperature) return;
      if (g && t && g.depth.every((h, k) => h === t.depth[k])) return;
      delete s.grid;
      Object.assign(s, copyOf(d)); // A new grid, so it is drawn again.
    });
  }
}
