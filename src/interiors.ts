import * as T from "three";
import { roadHeight } from "./exterior.ts";
import type { Opening, Piece } from "./floorPlan.ts";
import type { Ground } from "./ground.ts";
import type { Sheltered } from "./groundCover.ts";
import type { Walker } from "./ship.ts";
import { air, deck, door, Drawn, floor, glass, head, lintel, lock, port, rail, railing, runs, sill, wall, well } from "./blueprint.ts";
import { exteriors, type Flight, type Site } from "./site.ts";
import type { Supplies, Supply } from "./supply.ts";

// The rooms of the buildings nearest the player. Only a few exist at a time.
const cube = new T.BoxGeometry();
const solid = new T.MeshLambertMaterial();
const plaster = [0xd9cdb4, 0xc3cfc4, 0xd8bfa6, 0xc9ced6];
const boards = { house: 0x9a7450, motel: 0x8a6f63, church: 0x8b6243, diner: 0xb9b3a6, shop: 0xb4b1a8, office: 0x8f979c, workshop: 0x8b8a86 };

// One cell of floor, with a joint around it to show the grid.
let tiles: T.Texture | undefined;
function tileMap() {
  if (tiles) return tiles;
  const c = document.createElement("canvas"), size = c.width = c.height = 64, ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = "#0000002e";
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, size, size);
  tiles = new T.CanvasTexture(c);
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping;
  tiles.colorSpace = T.SRGBColorSpace;
  tiles.anisotropy = 4;
  return tiles;
}

// Boxes that can face any direction, drawn in one call.
class Boxes {
  #parts: { matrix: T.Matrix4; color: number }[] = [];
  add(x: number, y: number, z: number, w: number, h: number, d: number, color: number, within?: T.Matrix4) {
    const matrix = new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z);
    this.#parts.push({ matrix: within ? matrix.premultiply(within) : matrix, color });
  }
  get empty() { return !this.#parts.length; }
  mesh(material: T.Material = solid) {
    const mesh = new T.InstancedMesh(cube, material, Math.max(1, this.#parts.length)), tint = new T.Color();
    this.#parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.set(color));
    });
    mesh.count = this.#parts.length;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

// Each piece fills one cell with its back toward -z: x, y, z, width, height, depth, color.
type Block = [number, number, number, number, number, number, number];
const pieces: Record<Piece, Block[]> = {
  bed: [[0, .2, 0, .86, .28, .92, 0x74543c], [0, .39, .06, .8, .12, .8, 0xc9d3d8], [0, .48, -.3, .6, .1, .22, 0xf2ede0], [0, .47, .2, .82, .06, .5, 0x8a4f43]],
  wardrobe: [[0, .85, -.12, .86, 1.7, .6, 0x6d4d35], [-.03, .9, .19, .02, .5, .03, 0xd3b06a], [.03, .9, .19, .02, .5, .03, 0xd3b06a]],
  sofa: [[0, .22, 0, .9, .3, .76, 0x4f6f6b], [0, .5, -.31, .9, .5, .16, 0x446160], [-.4, .4, 0, .1, .22, .7, 0x446160], [.4, .4, 0, .1, .22, .7, 0x446160]],
  table: [[0, .56, 0, .84, .06, .84, 0x9b6e45], [0, .28, 0, .14, .54, .14, 0x5c4736], [.1, .62, .1, .14, .08, .14, 0xd9d4c4]],
  counter: [[0, .4, -.1, .98, .8, .66, 0x7f8f86], [0, .82, -.08, 1, .06, .74, 0xded6c3]],
  stove: [[0, .4, -.08, .9, .8, .72, 0xd7d5cf], [0, .82, -.08, .84, .03, .66, 0x26282b], [0, .42, .29, .66, .4, .02, 0x33383c]],
  fridge: [[0, .8, -.08, .8, 1.6, .72, 0xe1e4e2], [-.3, 1, .3, .04, .5, .04, 0x8c9396], [0, .62, .285, .78, .02, .01, 0x8c9396]],
  tub: [[0, .28, 0, .84, .5, .92, 0xe9ecea], [0, .54, 0, .64, .02, .72, 0x9fb8bf]],
  sink: [[0, .36, -.16, .6, .72, .5, 0xb8ab94], [0, .76, -.14, .68, .1, .56, 0xeef0ee], [0, 1.25, -.42, .5, .6, .03, 0x9fbcc6]],
  shelf: [[-.45, .75, 0, .06, 1.5, .5, 0x6f5a45], [.45, .75, 0, .06, 1.5, .5, 0x6f5a45], ...[.1, .55, 1, 1.45].map((y): Block => [0, y, 0, .9, .05, .5, 0x8b7055]),
    [-.2, .72, 0, .34, .28, .34, 0xb5533c], [.2, .69, 0, .26, .22, .34, 0x587a8b], [-.08, 1.16, 0, .5, .26, .3, 0xc79a45], [.2, .24, 0, .3, .24, .36, 0x6b7d4b]],
  crate: [[0, .36, 0, .8, .7, .8, 0x9a7747], [0, .36, 0, .83, .1, .83, 0x7a5b34], [.08, .9, -.05, .5, .36, .5, 0xa98552]],
  bench: [[0, .42, 0, .92, .08, .5, 0x8e4238], [0, .72, -.24, .92, .5, .07, 0x7d382f], [-.36, .2, 0, .08, .4, .4, 0x595d60], [.36, .2, 0, .08, .4, .4, 0x595d60]],
  desk: [[0, .66, -.05, .94, .05, .66, 0xa38460], [-.4, .33, -.05, .08, .64, .6, 0x676d70], [.4, .33, -.05, .08, .64, .6, 0x676d70], [0, .9, -.18, .44, .32, .05, 0x24292d], [0, .72, -.18, .16, .08, .14, 0x24292d]],
  cabinet: [[0, .6, -.16, .7, 1.2, .54, 0x7d878a], ...[.25, .6, .95].map((y): Block => [0, y, .12, .6, .28, .02, 0x909a9d])],
  pew: [[0, .4, .05, .98, .06, .42, 0x7b5231], [0, .66, -.2, .98, .56, .06, 0x6b4629], [-.44, .3, 0, .06, .6, .5, 0x5d3c23]],
  altar: [[0, .45, 0, .94, .9, .6, 0x8c6844], [0, .92, 0, 1, .04, .66, 0xefe8d6], [0, 1.3, -.1, .06, .72, .06, 0xd3ab4f], [0, 1.42, -.1, .34, .06, .06, 0xd3ab4f]],
  plant: [[0, .18, 0, .34, .36, .34, 0xa5633f], [0, .6, 0, .5, .5, .5, 0x4d7442], [.1, .92, .05, .3, .34, .3, 0x5f8a4b]],
};

// Rows of cells become long strips, with the floor pattern measured in cells.
function slab(site: Site, y: number, color: number, map: T.Texture | null, has: (i: number, j: number) => boolean) {
  const { outline } = site, at: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j < outline.rows; j++) for (let i = 0, from = -1; i <= outline.columns; i++) {
    const here = i < outline.columns && has(i, j);
    if (here && from < 0) from = i;
    if (here || from < 0) continue;
    const n = at.length / 3;
    for (const [a, b] of [[from, j], [i, j], [i, j + 1], [from, j + 1]]) {
      at.push(a, y, b);
      uv.push(a, b);
    }
    index.push(n, n + 3, n + 1, n + 1, n + 3, n + 2);
    from = -1;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(at, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({ color, map, side: T.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

// One flight of stairs with its handrails, and the rail around the hole it comes up through.
function flight(fittings: Boxes, s: Flight, storey: number, rise: number) {
  const at = new T.Matrix4().makeRotationY(Math.atan2(-s.dj, s.di)).setPosition(s.i + .5 - s.di * .5 + s.dj * .5, 0, s.j + .5 - s.dj * .5 - s.di * .5);
  if (storey < s.high) {
    const steps = s.length * 3;
    for (let n = 0; n < steps; n++) {
      const y = rise * (n + 1) / steps;
      fittings.add((n + .5) * s.length / steps, y - .06, s.width / 2, s.length / steps + .03, .12, s.width - .1, 0x9a7652, at);
    }
    for (const z of [.03, s.width - .03]) for (let n = 0; n <= s.length * 2; n++)
      fittings.add(n / 2, rise * n / (2 * s.length) + .42, z, .05, .84, .05, 0x5c4635, at);
  }
  if (storey > s.low) {
    // Open where the stairs arrive.
    for (const z of [0, s.width]) {
      fittings.add(s.length / 2, .8, z, s.length, .06, .06, 0x5c4635, at);
      for (let n = 0; n <= s.length; n++) fittings.add(n, .4, z, .05, .8, .05, 0x5c4635, at);
    }
    if (storey === s.high) fittings.add(0, .8, s.width / 2, .06, .06, s.width, 0x5c4635, at);
  }
}

// What a storey has for one breaker, or for none: its lamps go on and off together.
type Zone = { feed?: number; floor: T.MeshLambertMaterial; ceiling: T.MeshLambertMaterial; walls: T.MeshLambertMaterial };
type Storey = { group: T.Group; walls: T.Object3D; ceiling: T.Object3D;
  zones?: Zone[];
  // The two leaves of each door that slides, the pull at the edge of each, and the lamp over it.
  locks?: { door: number; leaves: { leaf: T.Mesh; pull: T.Mesh; side: number }[]; lamp: T.MeshBasicMaterial }[];
  // The lamps of the generator's switch and of the breaker panel: the main one, then each breaker's.
  lamps?: { running?: T.MeshBasicMaterial; main?: T.MeshBasicMaterial; breakers: T.MeshBasicMaterial[] };
};
const lampOff = 0x2a2422, lampGo = 0x58e06a, lampStop = 0xe0503c, lampWait = 0xe0a83c;
// A storey of a building that was drawn by hand.
function drawn(site: Drawn, storey: number): Storey {
  const { rise, blueprint } = site, group = new T.Group(), fittings = new Boxes();
  const color = 0xd5d9d2, trim = 0xeef0ea, metal = 0x7d878a;
  // Walls, floors and ceilings are kept apart by the breaker that lights them.
  const none = 255, feed = (i: number, j: number) => site.feed(i, j, storey) ?? none;
  const parts = new Map<number, Boxes>(), wallsOf = (zone: number) => parts.get(zone) ?? parts.set(zone, new Boxes()).get(zone)!;
  const beside = (i: number, j: number, top: boolean) => {
    const here = feed(i, j);
    return here !== none ? here : top ? feed(i, j - 1) : feed(i - 1, j);
  };
  // An outside wall stands just inside the line of the exterior, which is drawn over it from outdoors.
  const outdoors = (i: number, j: number) => [air, deck].includes(site.kind(i, j, storey));
  const inward = (i: number, j: number, top: boolean) => {
    const before = top ? outdoors(i, j - 1) : outdoors(i - 1, j), after = outdoors(i, j);
    return before === after ? 0 : before ? .075 : -.075;
  };
  const stretches = [...runs(blueprint.levels[storey].edges)].flatMap(({ i, j, length, top, kind }) => {
    // One stretch for each part of a run that faces the same way.
    const parts: { i: number; j: number; length: number; top: boolean; kind: number; shift: number; zone: number }[] = [];
    for (let n = 0; n < length; n++) {
      const [a, b] = [top ? i + n : i, top ? j : j + n], shift = kind === rail ? 0 : inward(a, b, top), zone = beside(a, b, top), last = parts.at(-1);
      if (last?.shift === shift && last.zone === zone) last.length++;
      else parts.push({ i: a, j: b, length: 1, top, kind, shift, zone });
    }
    return parts;
  });
  const locks: NonNullable<Storey["locks"]> = [], shut = new T.MeshLambertMaterial({ color: 0x55677a }), pulls = new T.MeshLambertMaterial({ color: 0xc4ccd0 });
  const wallGroup = new T.Group();
  // The top of a wall stops just short of the floor above, which would otherwise show through it.
  const full = 1 - .01 / rise;
  for (const { i, j, length, top, kind, shift, zone } of stretches) {
    const walls = wallsOf(zone);
    // From one height to another, as shares of the storey.
    const part = (low: number, high: number, tint = color, depth = .12) => walls.add(top ? i + length / 2 : i + shift, (low + high) / 2 * rise, top ? j + shift : j + length / 2,
      top ? length : depth, (high - low) * rise, top ? depth : length, tint);
    const posts = (high: number, every: number, tint: number) => {
      for (let n = 0; n <= length; n += every) walls.add(top ? i + n : i + shift, high / 2 * rise, top ? j + shift : j + n, .06, high * rise, .06, tint);
    };
    if (kind === wall) part(0, full);
    else if (kind === door || kind === lock) part(lintel, full);
    else if (kind === glass) {
      part(0, sill);
      part(head, full);
      part(sill, sill + .012, trim, .2);
      posts(head, length / Math.max(1, Math.round(length / 3)), trim);
    } else if (kind === port) {
      part(0, sill);
      part(head, full);
    } else if (kind === rail) {
      part(railing - .012, railing, metal, .07);
      posts(railing, 1, metal);
    }
  }
  // `slideLeaves` puts these where they belong. The lamp over a door says how it is working.
  site.locks.forEach(({ i, j, length, top, storey: s }, door) => {
    if (s !== storey) return;
    const shift = inward(i, j, top), lamp = new T.MeshBasicMaterial({ color: lampOff }), light = new T.Mesh(cube, lamp);
    light.position.set(top ? i + length / 2 : i + shift, (lintel + .035) * rise, top ? j + shift : j + length / 2);
    light.scale.set(top ? .3 : .2, .08, top ? .2 : .3);
    wallGroup.add(light);
    const leaves = [-1, 1].map((side) => {
      const leaf = new T.Mesh(cube, shut), pull = new T.Mesh(cube, pulls);
      leaf.position.set(light.position.x, lintel / 2 * rise, light.position.z);
      leaf.scale.set(.08, lintel * rise, .08);
      pull.position.set(light.position.x, .32 * rise, light.position.z);
      pull.scale.set(top ? .05 : .16, .14 * rise, top ? .16 : .05);
      leaf.castShadow = leaf.receiveShadow = true;
      wallGroup.add(leaf, pull);
      return { leaf, pull, side };
    });
    locks.push({ door, leaves, lamp });
  });
  for (const { piece, i, j, turn } of site.furniture[storey].values()) {
    const at = new T.Matrix4().makeRotationY(-turn * Math.PI / 2).setPosition(i + .5, 0, j + .5);
    for (const [x, y, z, w, h, d, tint] of pieces[piece]) fittings.add(x, y, z, w, h, d, tint, at);
  }
  for (const s of site.flights) if (storey >= s.low && storey <= s.high) flight(fittings, s, storey, rise);
  // The generator's switch and the panel of breakers, each a cabinet on its wall with lamps.
  const lamps: NonNullable<Storey["lamps"]> = { breakers: [] }, plan = site.power;
  for (const [i, j, top, s, side, panel] of plan ? blueprint.power!.controls : []) {
    if (s !== storey) continue;
    // Along the wall, and out from it toward whoever stands in front.
    const along = top ? [1, 0] : [0, 1], out = top ? [0, -side] : [-side, 0], [ci, cj] = top ? [i + .5, j] : [i, j + .5];
    const box = (a: number, y: number, o: number, w: number, h: number, d: number, tint: number | T.Material) => {
      const x = ci + along[0] * a + out[0] * o, z = cj + along[1] * a + out[1] * o, sx = Math.abs(along[0]) * w + Math.abs(out[0]) * d, sz = Math.abs(along[1]) * w + Math.abs(out[1]) * d;
      if (typeof tint === "number") return void fittings.add(x, y, z, sx, h, sz, tint);
      const mesh = new T.Mesh(cube, tint);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, h, sz);
      group.add(mesh);
    };
    const lamp = () => new T.MeshBasicMaterial({ color: lampOff });
    if (panel) {
      const n = plan!.breakers.length, width = .34 + .18 * n;
      box(0, 1.25, .12, width + .2, 1.1, .16, 0x70777a);
      box(0, 1.25, .2, width + .1, 1, .02, 0x8b9396);
      box(-width / 2 + .1, 1.42, .22, .14, .2, .02, lamps.main = lamp());
      box(-width / 2 + .1, 1.08, .215, .1, .3, .03, 0x23272a);
      for (let k = 0; k < n; k++) {
        const a = -width / 2 + .34 + .18 * k;
        box(a, 1.42, .22, .08, .08, .02, lamps.breakers[k] = lamp());
        box(a, 1.12, .215, .07, .22, .03, 0x23272a);
      }
    } else {
      box(0, 1.2, .1, .6, .9, .14, 0xd0a02a);
      box(0, 1.2, .18, .5, .8, .02, 0xb98a1c);
      box(0, 1.42, .2, .12, .12, .02, lamps.running = lamp());
      box(0, 1.08, .2, .1, .3, .05, 0x23272a);
    }
  }
  // The floor has a hole wherever stairs come up through it.
  const hole = (i: number, j: number, upper: number) => site.stepped(i, j, upper) && site.stepped(i, j, upper - 1);
  const indoors = (i: number, j: number) => [floor, well].includes(site.kind(i, j, storey));
  const fed = new Set<number>();
  for (let j = 0; j < blueprint.rows; j++) for (let i = 0; i < blueprint.columns; i++) if (site.kind(i, j, storey) === floor || site.kind(i, j, storey) === well) fed.add(feed(i, j));
  for (const zone of parts.keys()) fed.add(zone);
  const walls = wallGroup, ceilings = new T.Group(), zones: Zone[] = [];
  for (const zone of fed) {
    const within = (i: number, j: number) => feed(i, j) === zone;
    const tiles = slab(site, 0, 0xa9b3b5, tileMap(), (i, j) => within(i, j) && site.kind(i, j, storey) === floor && !hole(i, j, storey));
    const ceiling = slab(site, rise - .02, 0xdcdcd4, null, (i, j) => within(i, j) && indoors(i, j) && site.kind(i, j, storey + 1) !== well && !hole(i, j, storey + 1));
    const material = solid.clone(), mesh = wallsOf(zone).mesh(material);
    mesh.userData.own = true;
    group.add(tiles);
    ceilings.add(ceiling);
    walls.add(mesh);
    zones.push({ feed: zone === none ? undefined : zone, floor: tiles.material as T.MeshLambertMaterial, ceiling: ceiling.material as T.MeshLambertMaterial, walls: material });
  }
  group.add(slab(site, 0, 0x8d8a82, null, (i, j) => site.kind(i, j, storey) === deck), walls, fittings.mesh(), ceilings);
  group.position.y = storey * rise;
  return { group, walls, ceiling: ceilings, zones, locks, lamps };
}

// Each leaf goes into the wall at its end of the doorway, so only the rest of it shows.
function slideLeaves(site: Drawn, door: number, leaves: NonNullable<Storey["locks"]>[number]["leaves"]) {
  const { i, j, length, top } = site.locks[door], axis = top ? "x" : "z", middle = (top ? i : j) + length / 2, open = site.ajar(door);
  for (const { leaf, pull, side } of leaves) {
    leaf.visible = open < 1;
    leaf.scale[axis] = Math.max(.001, (1 - open) * length / 2);
    leaf.position[axis] = middle + side * (1 + open) * length / 4;
    pull.position[axis] = middle + side * Math.min(length / 2 - .03, open * length / 2 + .12);
  }
}

// Light a storey by what its building's electricity is doing. With no generator
// running, daylight is all there is, and that is less the darker it is outside.
const daylight = new T.Color(0x4b4b47), glow = new T.Color();
function light({ zones, locks, lamps: signs }: Storey, site: Drawn, supply: Supply | undefined, darkness: number) {
  // Lamps count for more the darker it is outside.
  const day = 1 - darkness, lamps = .35 + .65 * darkness;
  for (const zone of zones ?? []) {
    const lit = zone.feed !== undefined && !!supply?.lit(zone.feed), emergency = !!supply?.emergency;
    // The emergency lamps are few and amber.
    zone.ceiling.emissive.copy(daylight).multiplyScalar(day).add(glow.set(lit ? 0xc9c9bb : emergency ? 0x4a2a10 : 0).multiplyScalar(lit ? lamps : 1));
    zone.floor.emissive.set(lit ? 0x70726a : emergency ? 0x1c1008 : 0).multiplyScalar(lit ? lamps : 1);
    zone.walls.emissive.set(lit ? 0x7c7c72 : emergency ? 0x24140a : 0).multiplyScalar(lit ? lamps : 1);
  }
  for (const { door, leaves, lamp } of locks ?? []) {
    slideLeaves(site, door, leaves);
    // Green opens by itself, amber waits for a press, and red has no power.
    lamp.color.set(site.opens(door) ? lampGo : site.powered(door) ? lampWait : supply?.emergency ? lampStop : lampOff);
  }
  signs?.running?.color.set(supply?.running ? lampGo : lampOff);
  signs?.main?.color.set(!supply?.running ? lampOff : supply.main ? lampGo : lampStop);
  signs?.breakers.forEach((lamp, n) => lamp.color.set(!supply?.closed[n] ? lampOff : supply.lit(n) ? lampGo : lampWait));
}
export function furnish(site: Site, storey: number): Storey {
  if (site instanceof Drawn) return drawn(site, storey);
  const { outline, design, rise, tall } = site, plan = site.plan(storey), group = new T.Group();
  const walls = new Boxes(), fittings = new Boxes(), color = plaster[(site.id.length + outline.columns + outline.rows + storey) % plaster.length];
  // Exteriors show the same openings in the same cells.
  outline.edges.forEach((e, edge) => {
    const openings = design.openings.filter(o => o.edge === edge && o.storey === storey).sort((a, b) => Number(b.door ?? 0) - Number(a.door ?? 0));
    const marks = [...new Set([0, e.length, ...openings.flatMap(o => [o.at, o.at + o.width])])].sort((a, b) => a - b);
    const turn = new T.Matrix4().makeRotationY(Math.atan2(-e.dj, e.di)).setPosition(e.i, 0, e.j);
    const wall = (from: number, to: number, low: number, high: number, tint = color, depth = .12) => {
      // Just inside the line of the exterior.
      if (high - low > .01) walls.add((from + to) / 2, (low + high) / 2, .06, to - from, high - low, depth, tint, turn);
    };
    for (let k = 1; k < marks.length; k++) {
      const [from, to] = [marks[k - 1], marks[k]], o = openings.find((o: Opening) => o.at <= from && o.at + o.width >= to);
      if (!o) {
        wall(from, to, 0, rise);
        continue;
      }
      const base = storey * rise, low = Math.max(0, o.y * tall - base), high = Math.min(rise, low + o.height * tall);
      wall(from, to, 0, low);
      wall(from, to, high, rise);
      if (!o.door) {
        wall(from, to, low, low + .06, 0xefe6d2, .2);
        for (let x = from; x <= to; x += Math.max(1, (to - from) / 2)) walls.add(x, (low + high) / 2, .06, .05, high - low, .07, 0xefe6d2, turn);
      }
    }
  });
  for (const { i, j, length, top } of plan.partitions())
    walls.add(top ? i + length / 2 : i, rise / 2, top ? j : j + length / 2, top ? length : .12, rise, top ? .12 : length, color);
  for (const { piece, i, j, turn } of plan.furniture.values()) {
    const at = new T.Matrix4().makeRotationY(-turn * Math.PI / 2).setPosition(i + .5, 0, j + .5);
    for (const [x, y, z, w, h, d, tint] of pieces[piece]) fittings.add(x, y, z, w, h, d, tint, at);
  }
  for (const s of site.flights) flight(fittings, s, storey, rise);
  const solid = (i: number, j: number) => outline.has(i, j), holed = (i: number, j: number) => outline.has(i, j) && !plan.isStairs(i, j);
  const ceiling = slab(site, rise - .02, 0xcfc6b2, null, storey < design.storeys - 1 ? holed : solid);
  const wallMesh = walls.mesh();
  group.add(slab(site, 0, boards[design.style], tileMap(), storey ? holed : solid), wallMesh, fittings.mesh(), ceiling);
  group.position.y = storey * rise;
  return { group, walls: wallMesh, ceiling };
}

type Room = { site: Site; root: T.Group; storeys: Map<number, Storey> };
export function interiors(scene: T.Scene, ground: Ground, supplies: Supplies, shelter: (floors: Sheltered[]) => void) {
  const open = new Map<string, Room>(), cut = new Set<string>();
  // One lamp, moved to wherever the player is. Its count never changes, so shaders stay the same.
  const lamp = new T.PointLight(0xffd9a0, 0, 13, 1.1);
  scene.add(lamp);
  function close(room: Room) {
    scene.remove(room.root);
    for (const s of room.storeys.values()) drop(s);
  }
  function drop({ group }: Storey) {
    group.traverse((child) => {
      if (!(child instanceof T.Mesh)) return;
      if (child instanceof T.InstancedMesh) child.dispose();
      else if (child.geometry !== cube) child.geometry.dispose();
      if (!(child instanceof T.InstancedMesh) || child.userData.own) (child.material as T.Material).dispose();
    });
  }
  // Take away an exterior, or put it back. Far blocks are merged, so show the near side of that block.
  function hide(id: string, hidden: boolean) {
    const mesh = exteriors.get(id) as T.Mesh | undefined;
    if (!mesh) return;
    mesh.visible = !hidden;
    const block = mesh.parent?.parent;
    if (!(block instanceof T.LOD)) return;
    block.autoUpdate = !hidden;
    if (hidden) block.levels.forEach(({ object }, n) => { object.visible = !n; });
  }
  return (walker: Walker, eyes: boolean, camera: T.Vector3, darkness: number) => {
    const { p, site: home } = walker, walking = p.deck === -2;
    const near = walking ? nearby(p) : [];
    const hidden = new Set<string>();
    if (home) hidden.add(home.id);
    // Nor an upper floor that stands out over them.
    if (walking && !eyes && !home) {
      const at = ground.map(p);
      for (const s of near) if (s instanceof Drawn && s.over(at.x, at.z)) hidden.add(s.id);
    }
    // Nothing between the overhead camera and the player.
    if (walking && !eyes) for (const s of ground.sites(camera)) {
      const at = ground.map(camera);
      if (s.contains(at.x, at.z) && camera.y < roadHeight + ground.floor(s) + (s.design.storeys + .4) * s.rise) hidden.add(s.id);
    }
    for (const id of cut) if (!hidden.has(id)) {
      hide(id, false);
      cut.delete(id);
    }
    for (const id of hidden) {
      hide(id, true);
      cut.add(id);
    }
    for (const [id, room] of open) if (!near.some(s => s.id === id)) {
      close(room);
      open.delete(id);
    }
    let made = 0;
    const floors = near.map(site => {
      let room = open.get(site.id);
      if (!room || room.site !== site) {
        if (room) close(room);
        room = { site, root: new T.Group(), storeys: new Map() };
        room.root.matrixAutoUpdate = false;
        scene.add(room.root);
        open.set(site.id, room);
      }
      const { origin, u, cell } = site.outline;
      const at = ground.scene(origin), to = ground.scene({ x: origin.x + u.x * cell, z: origin.z + u.z * cell });
      const ux = to.x - at.x, uz = to.z - at.z, y = roadHeight + ground.floor(site) - .02;
      room.root.matrix.set(ux, 0, -uz, at.x, 0, 1, 0, y, uz, 0, ux, at.z, 0, 0, 0, 1);
      const inside = site === home, height = inside ? (walker.footing.height - ground.floor(site)) / site.rise : 0;
      // A building drawn by hand has roofs to stand on and wings to look across at from
      // its windows, so all of it is in view from anywhere in it.
      const whole = eyes && site instanceof Drawn;
      const top = whole ? site.design.storeys - 1 : eyes ? walker.footing.storey + 1 : Math.floor(height + .45);
      const low = whole ? 0 : eyes ? walker.footing.storey - 1 : top;
      const wanted = (n: number) => n >= 0 && n < site.design.storeys && (inside ? n >= low && n <= top : !n);
      for (const [n, s] of room.storeys) if (!wanted(n)) {
        room.root.remove(s.group);
        drop(s);
        room.storeys.delete(n);
      }
      for (let n = Math.max(0, inside ? low : 0); wanted(n); n++) {
        let s = room.storeys.get(n);
        if (!s) {
          // The storeys around the player at once, and the rest one at a time.
          if (whole && Math.abs(n - walker.footing.storey) > 1 && made++) continue;
          s = furnish(site, n);
          room.storeys.set(n, s);
          room.root.add(s.group);
        }
        // Lower the walls to see in from above.
        s.walls.scale.y = inside && !eyes ? Math.min(1, 1.05 / site.rise) : 1;
        s.ceiling.visible = !inside || eyes;
        if (site instanceof Drawn) light(s, site, supplies.of(site.id), darkness);
      }
      return { x: at.x, z: at.z, ux, uz, outline: site.outline };
    });
    shelter(floors.slice(0, 2));
    lamp.intensity = home ? 1.5 + 5 * darkness : 0;
    if (home) lamp.position.set(p.x, roadHeight + walker.lift + Math.min(2.1, home.rise - .3), p.z);
  };
  // Those close enough to see in through the door, the player's own first.
  function nearby(p: { x: number; z: number }) {
    const { x, z } = ground.map(p);
    return ground.obstacles.sitesNear(x, z, 26 * ground.unit)
      .map(site => {
        const { i, j } = site.local(x, z), { columns, rows } = site.outline;
        return { site, gap: site.contains(x, z) ? -1 : Math.hypot(Math.max(0, -i, i - columns), Math.max(0, -j, j - rows)) };
      })
      .sort((a, b) => a.gap - b.gap).slice(0, 4).map(s => s.site);
  }
}
