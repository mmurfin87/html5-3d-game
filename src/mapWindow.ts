import { buildingSite } from "./architecture.ts";
import { readMap } from "./binaryMap.ts";
import type { ElevationWindow } from "./elevationTiles.ts";
import { blockFixture } from "./interchange.ts";
import { Obstacles } from "./obstacles.ts";
import { atlas, region } from "./region.ts";
import { elevationStream, streamedSurface } from "./relief.ts";
import { RoadWindow, size, tileIndex, type Feature, type Tile } from "./roadTiles.ts";
import { installRoads, project } from "./route.ts";
import { terrainKeys } from "./streamRoads.ts";
import { mapMetres } from "./worldScale.ts";

// The streamed map around a vehicle, for a world that draws nothing: a server's.
// It loads the same files a page does, and gives the roads to drive on, the
// bridges and buildings to run into or walk through, and the height of the ground.
// `beattyDrive.ts` does the same for a page, along with everything there is to see.

type Point = { x: number; z: number }; // In map units.
type Building = Extract<Feature, { building: unknown }>;
const reach = 3; // Tiles each way around the vehicle.
const near = 1; // And around anyone who has walked beyond those.

export class MapWindow {
  readonly obstacles = new Obstacles();
  readonly land: { height(x: number, z: number): number };
  // Where a new world begins, and the trip it begins with.
  readonly start = atlas!.starts.northbound;
  readonly #stream: ElevationWindow;
  readonly #roads = new RoadWindow();
  // Each building's walls and floor plan, once worked out.
  readonly #built = new Map<string, Obstacles>();
  // Those still to do, furthest first. Working one out takes about a millisecond,
  // and a town has thousands, so they are done a few at a time.
  #waiting: { key: string; feature: Building; x: number; z: number }[] = [];
  #sorted?: Point;
  #focus: Point[] = [];
  readonly #available = new Set(atlas!.keys);
  // The tiles in the middle of what is loaded for those on foot far away.
  #strays: [number, number][] = [];
  #center = "";
  #retry = 0;
  #pending?: AbortController;
  #loading?: Promise<void>;
  constructor(stream: ElevationWindow) {
    this.#stream = stream;
    this.land = { height: streamedSurface(stream) };
  }
  // Keep up with the vehicle at `home`, and with anyone on foot. This is cheap to
  // call every tick. It resolves once the map there is loaded, or could not be: then
  // the vehicle waits where it is, and the next call after a moment tries again.
  follow(home: Point, afoot: readonly Point[] = []) {
    this.#focus = [home, ...afoot];
    const data = atlas!, x = tileIndex(home.x), z = tileIndex(home.z), wanted = new Set<string>(), strays: [number, number][] = [];
    const around = (x: number, z: number, reach: number) => {
      for (let i = x - reach; i <= x + reach; i++) for (let j = z - reach; j <= z + reach; j++)
        if (this.#available.has(i + "_" + j)) wanted.add(i + "_" + j);
    };
    around(x, z, reach);
    for (const p of afoot) {
      // Pacing back and forth over the edge of a tile should not reload anything.
      const within = ([i, j]: [number, number]) => Math.max(Math.abs(p.x * mapMetres / size - i - .5), Math.abs(p.z * mapMetres / size - j - .5)) <= .7;
      const [i, j] = this.#strays.find(within) ?? [tileIndex(p.x), tileIndex(p.z)];
      if (Math.max(Math.abs(i - x), Math.abs(j - z)) <= reach - near) continue;
      around(i, j, near);
      strays.push([i, j]);
    }
    this.#strays = strays;
    const keys = [...wanted], center = keys.join();
    if (center === this.#center || Date.now() < this.#retry) return this.#loading ?? Promise.resolve();
    this.#center = center;
    this.#pending?.abort();
    const pending = this.#pending = new AbortController(), { signal } = pending;
    const east = (x + .5) * size, south = (z + .5) * size;
    const loading = this.#loading = this.#roads.move(keys, async (k) => {
      const tile = await readMap<Tile>(data.root, data.version, k, signal);
      if (tile.version !== data.version) throw Error("Tile version mismatch");
      return tile;
    }, (_, tiles) => {
      installRoads(tiles, east, south);
      this.#block(tiles);
    }, async (tiles) => {
      const publish = await this.#stream.prepare(terrainKeys(x, z, tiles), east, south, signal);
      return () => { publish(); };
    }).catch((error) => {
      if (signal.aborted) return;
      pending.abort();
      this.#center = "";
      this.#retry = Date.now() + 2000;
      console.warn("Could not load the map, so trying again:", error);
    }).finally(() => { if (this.#loading === loading) this.#loading = undefined; });
    return loading;
  }
  // The tiles have changed. Keep what is already worked out, and line up the rest.
  #block(tiles: Map<string, Tile>) {
    const { obstacles } = this;
    obstacles.clearSpans();
    for (const tile of tiles.values()) for (const f of tile.fixtures) blockFixture(obstacles, f);
    const present = new Set<string>();
    this.#waiting = [];
    this.#sorted = undefined;
    for (const tile of tiles.values()) for (const f of tile.scenery) {
      if (!("building" in f) || present.has(f.key)) continue;
      present.add(f.key);
      if (this.#built.has(f.key)) continue;
      const [lon, lat] = f.building.ring[0], { x, z } = project(["", lon, lat]);
      this.#waiting.push({ key: f.key, feature: f, x, z });
    }
    for (const key of this.#built.keys()) if (!present.has(key)) this.#built.delete(key);
    obstacles.replaceFootprints(this.#built.values());
  }
  // Work out buildings for up to this many milliseconds, nearest first. Call it
  // every tick. Returns how many are left.
  work(ms: number) {
    const waiting = this.#waiting, [home] = this.#focus;
    if (!waiting.length || !home) return 0;
    if (!this.#sorted || Math.hypot(home.x - this.#sorted.x, home.z - this.#sorted.z) > 40) {
      this.#sorted = { ...home };
      const gap = new Map(waiting.map((w) => [w, Math.min(...this.#focus.map((f) => Math.hypot(f.x - w.x, f.z - w.z)))]));
      waiting.sort((a, b) => gap.get(b)! - gap.get(a)!);
    }
    const until = performance.now() + ms, point = ([lon, lat]: number[]) => project(["", lon, lat]);
    while (waiting.length && performance.now() < until) {
      const { key, feature: { building } } = waiting.pop()!, collisions = new Obstacles();
      buildingSite(building, building.ring.map(point), collisions);
      this.#built.set(key, collisions);
      this.obstacles.include(collisions);
    }
    return waiting.length;
  }
}

// The map this server or test is on, if it is one that comes in pieces.
export async function openMap() {
  if (!atlas) return;
  if (atlas.size !== size) throw Error("Tile size mismatch");
  return new MapWindow(await elevationStream(region));
}
