export type Landing = { x: number; z: number; deck: number };
export const directions = {
  N: { x: 0, z: -1 },
  E: { x: 1, z: 0 },
  S: { x: 0, z: 1 },
  W: { x: -1, z: 0 },
};
export type Heading = keyof typeof directions;
export type StairFlight = {
  start: Landing;
  end: Landing;
  direction: { x: number; z: number };
  thirds: 1 | 3 | 6;
  run: number;
};
export type Staircase = {
  landings: Landing[];
  flights: StairFlight[];
  shaft: { x: number; z: number }[];
};

// Keep elevations in integer thirds until converting to Walker coordinates.
// An express flight spans two cells without a landing between them.
export function staircase(start: Landing, runs: [Heading, 1 | 3 | 6][]): Staircase {
  const landings = [start],
    flights: StairFlight[] = [],
    shaft = [];
  let elevation = Math.round(start.deck * 3);
  for (const [heading, thirds] of runs) {
    const a = landings.at(-1)!;
    const direction = directions[heading];
    const run = Math.ceil(thirds / 3);
    const point = (i: number) => ({ x: a.x + direction.x * i, z: a.z + direction.z * i });
    for (let i = 1; i <= run; i++) shaft.push(point(i));
    elevation += thirds;
    const end = { ...point(run + 1), deck: elevation / 3 };
    if (!Number.isInteger(end.deck)) shaft.push(point(run + 1));
    flights.push({ start: a, end, direction, thirds, run });
    landings.push(end);
  }
  return { landings, flights, shaft };
}

export function straight(l: { from: number; to: number; x: number; z: number; heading?: Heading }) {
  return staircase({ x: l.x, z: l.z, deck: l.from }, [[l.heading ?? "N", l.to - l.from === 2 ? 6 : 3]]);
}

export function turnKey(p: Landing, path: string) {
  return ["turn", p.deck, p.x, p.z, path].join();
}
export function turn(p: Landing, path: string) {
  const stairs = staircase(
    p,
    Array.from(path, (h) => [h as Heading, 1]),
  );
  return { ...stairs, key: turnKey(p, path) };
}
export function turns(plan: Record<string, string>) {
  return Object.keys(plan)
    .filter((k) => k.startsWith("turn,"))
    .map((key) => {
      const [, d, x, z, path] = key.split(",");
      const p = { deck: Number(d), x: Number(x), z: Number(z) };
      if (
        !/^[NESW]{3}$/.test(path) ||
        ![0, 1].includes(p.deck) ||
        !Number.isSafeInteger(p.x) ||
        !Number.isSafeInteger(p.z) ||
        key !== turnKey(p, path) ||
        plan[key] !== "add"
      )
        throw Error("Invalid switchback.");
      return turn(p, path);
    });
}

export function occupies(s: Staircase, d: number, x: number, z: number) {
  return (
    d >= s.landings[0].deck &&
    d <= s.landings.at(-1)!.deck &&
    (s.shaft.some((c) => c.x === x && c.z === z) ||
      s.landings.some((c) => c.deck === d && c.x === x && c.z === z))
  );
}

export function connections(s: Staircase, p: Landing) {
  const start = s.landings.find(
    (a) => a.deck === p.deck && a.x === Math.round(p.x) && a.z === Math.round(p.z),
  );
  if (!start) return [];
  return s.flights
    .filter((f) => f.start === start || f.end === start)
    .map((f) => {
      const end = f.start === start ? f.end : f.start;
      const sign = Math.sign(start.deck - end.deck);
      const direction = { x: Math.sign(end.x - start.x), z: Math.sign(end.z - start.z) };
      return { start, end, sign, direction, progress: 0 };
    })
    .sort((a, b) => a.sign - b.sign);
}

export function guards(s: Staircase, p: Landing, supported: (x: number, z: number) => boolean) {
  const exits = connections(s, p);
  return Object.values(directions).filter(
    ({ x, z }) =>
      !exits.some((e) => e.direction.x === x && e.direction.z === z) &&
      !supported(p.x + x, p.z + z),
  );
}

// At each deck the shaft is open only at that deck's connected landings.
// Adjacent shaft cells share an internal edge, never a guard.
export function shaftGuards(s: Staircase, deck: number) {
  return s.shaft.flatMap((c) =>
    guards(
      s,
      { ...c, deck },
      (x, z) =>
        s.shaft.some((a) => a.x === x && a.z === z) ||
        s.landings.some((a) => a.deck === deck && a.x === x && a.z === z),
    ).map((edge) => ({ c, edge })),
  );
}
