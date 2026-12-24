import * as T from "three";
import { buildingModel, built } from "./architecture.ts";
import { highwayTileLength as length } from "./exterior.ts";
import { random } from "./floorPlan.ts";
import { Parts } from "./model.ts";
import { corner } from "./outline.ts";
import { exteriors, Site } from "./site.ts";

// Everything beside the endless highway is laid out by which stretch of road it
// is on, so a place is the same whenever someone comes back to it.
export type Lot = { x: number; z: number; facing: 1 | -1 }; // The middle of the front wall, and which way along x it looks.
const deep = 20, wide = 26;
// Every stretch has the same plots, kept free of rocks and brush. What stands on them differs.
export const lots: readonly Lot[] = [
  ...[-52, -14, 24, 61].map(z => ({ x: 23, z, facing: -1 as const })),
  ...[-60, -21, 18, 57].map(z => ({ x: -45, z, facing: 1 as const })),
  ...[-34, 40].map(z => ({ x: 92, z, facing: -1 as const })),
  { x: -112, z: 4, facing: 1 },
];
export function inLot(x: number, z: number, radius: number) {
  return lots.some(lot => Math.abs(z - lot.z) < wide / 2 + radius && x * -lot.facing > lot.x * -lot.facing - 3 - radius && x * -lot.facing < lot.x * -lot.facing + deep + radius);
}

// Model units are a little larger than the road's, to give people headroom.
const scale = 1.3, cell = 1 / scale;
type Kind = { tags: Record<string, string>; width: [number, number]; depth: [number, number]; wing?: boolean };
const kinds: readonly Kind[] = [
  { tags: { building: "house", name: "Farmhouse" }, width: [11, 15], depth: [9, 12], wing: true },
  { tags: { building: "house", name: "House", "building:levels": "2" }, width: [10, 14], depth: [9, 12], wing: true },
  { tags: { building: "retail", shop: "general", name: "General store" }, width: [13, 18], depth: [11, 15] },
  { tags: { building: "retail", amenity: "restaurant", name: "Diner" }, width: [14, 20], depth: [9, 11] },
  { tags: { building: "hotel", tourism: "motel", name: "Motel", "building:levels": "2" }, width: [20, 25], depth: [9, 11], wing: true },
  { tags: { building: "garage", name: "Garage" }, width: [12, 16], depth: [11, 15] },
  { tags: { building: "warehouse", name: "Warehouse" }, width: [16, 22], depth: [13, 18], wing: true },
  { tags: { building: "church", name: "Chapel" }, width: [9, 11], depth: [15, 18] },
  { tags: { building: "office", name: "Clinic" }, width: [14, 20], depth: [11, 14], wing: true },
];
const whole = (rand: () => number, [low, high]: [number, number]) => low + Math.floor(rand() * (high - low + 1));

export type Plot = { lot: Lot; site: Site; mesh: T.Mesh; walls: { x: number; z: number; radius: number }[] };
// How far the ground floor stands above the desert.
export const plinth = .065;

// The buildings on one stretch. Its middle is at z = 160 * index on the map.
export function plots(index: number): Plot[] {
  const rand = random("roadside " + index), busy = rand();
  // Some stretches are nearly empty and some are a small settlement.
  const chance = index === 0 ? .8 : busy < .25 ? .08 : busy < .7 ? .35 : .85;
  return lots.flatMap((lot, n) => {
    const roll = rand(), kind = kinds[Math.floor(rand() * kinds.length)];
    const w = whole(rand, kind.width), d = whole(rand, kind.depth), wing = kind.wing && rand() < .6;
    const cutW = Math.floor(w * (.35 + .2 * rand())), cutD = Math.floor(d * (.35 + .15 * rand())), mirror = rand() < .5 ? -1 : 1;
    if (roll > chance) return [];
    // Along the front, then back from it. A wing leaves out one rear corner.
    const shape = wing ? [[0, 0], [w, 0], [w, d - cutD], [w - cutW, d - cutD], [w - cutW, d], [0, d]] : [[0, 0], [w, 0], [w, d], [0, d]];
    const ring = shape.map(([a, b]) => new T.Vector3(-lot.facing * b * cell, 0, mirror * (a - w / 2) * cell));
    const id = String(Math.abs(index) * 100 + n + (index < 0 ? 5e6 : 0));
    const mesh = buildingModel({ id, tags: kind.tags as never }, [...ring, ring[0].clone()], undefined,
      { cell, tall: scale, front: new T.Vector3(lot.facing, 0, 0) });
    const { outline, design } = built.get(mesh)!, z = index * length + lot.z;
    const site = new Site("roadside" + id, { ...outline, cell: 1, origin: { x: outline.origin.x * scale + lot.x, z: outline.origin.z * scale + z } }, design, scale);
    const walls = site.outline.edges.flatMap(e => Array.from({ length: e.length }, (_, k) => ({ ...corner(site.outline, e.i + e.di * k, e.j + e.dj * k), radius: .5 })));
    mesh.scale.setScalar(scale);
    mesh.position.set(lot.x, plinth, lot.z);
    return [{ lot, site, mesh, walls }];
  });
}

export function roadside() {
  const known = new Map<number, { plots: Plot[]; group: T.Group }>();
  function stretch(index: number) {
    let found = known.get(index);
    if (found) {
      // Move it to the end, so the ones left longest ago go first.
      known.delete(index);
      known.set(index, found);
      return found;
    }
    const list = plots(index), group = new T.Group(), paths = new Parts();
    for (const { lot, mesh, site } of list) {
      group.add(mesh);
      exteriors.set(site.id, mesh);
      const door = site.design.openings.find(o => o.door)!, e = site.outline.edges[door.edge];
      const at = corner(site.outline, e.i + e.di * (door.at + door.width / 2), e.j + e.dj * (door.at + door.width / 2));
      // A dirt track from the pavement to the door.
      const road = lot.x < 0 ? -39 : 11, z = at.z - index * length;
      paths.box((road + at.x) / 2, .001, z, Math.abs(at.x - road), .02, 1.8, 0x9a7c55);
      paths.box(at.x + lot.facing * .5, .03, z, 1, .06, 1.8, 0x9b9284);
    }
    if (list.length) group.add(paths.finish());
    found = { plots: list, group };
    known.set(index, found);
    if (known.size > 12) {
      const [oldest, { plots: gone, group }] = known.entries().next().value!;
      known.delete(oldest);
      group.removeFromParent();
      for (const { site, mesh } of gone) {
        exteriors.delete(site.id);
        mesh.geometry.dispose();
      }
      group.traverse(o => { if (o instanceof T.InstancedMesh) o.dispose(); });
    }
    return found;
  }
  return {
    stretch,
    // For collisions, where z is measured along the map.
    near: (_x: number, z: number) => {
      const index = Math.round(z / length), next = index + (z > index * length ? 1 : -1);
      return Math.abs(z - index * length) > length / 2 - 30 ? [...stretch(index).plots, ...stretch(next).plots] : stretch(index).plots;
    },
  };
}
