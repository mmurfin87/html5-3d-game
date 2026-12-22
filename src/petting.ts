import { open, tile, type Position } from "./ship.ts";
import type { CabDoors } from "./doors.ts";
import * as T from "three";

export function inReach(
  player: Position,
  animal: Position,
  doors: CabDoors,
  pen = false,
) {
  if (
    player.deck < -1 ||
    player.deck !== animal.deck ||
    Math.hypot(player.x - animal.x, player.z - animal.z) > 1.25
  )
    return false;
  if (doors.blocksSkitter(player, animal, 0.15, player.deck)) return false;
  const { plan } = doors.structure;
  // Reach over a low pen fence, but never through furniture or partitions.
  for (let i = 1; i < 8; i++) {
    const x = Math.round(player.x + ((animal.x - player.x) * i) / 8),
      z = Math.round(player.z + ((animal.z - player.z) * i) / 8);
    if (!open(player.deck, x, z, plan) && !(pen && tile(player.deck, x, z, plan) === "pen"))
      return false;
  }
  return true;
}

export type AnimalTarget = {
  name: string;
  body: T.Object3D;
  distance: number;
  // Crew join the same target list with their own prompt.
  prompt?: string;
  pet: () => void;
};
export function pickedAnimal(targets: AnimalTarget[], ray: T.Raycaster, nearer = Infinity) {
  let best: AnimalTarget | undefined,
    depth = nearer;
  for (const target of targets) {
    let visible = true;
    target.body.traverseAncestors((o) => {
      if (!o.visible) visible = false;
    });
    if (!visible || !target.body.visible) continue;
    const hit = ray.intersectObject(target.body, true)[0];
    if (hit && hit.distance < depth) {
      best = target;
      depth = hit.distance;
    }
  }
  return best;
}
