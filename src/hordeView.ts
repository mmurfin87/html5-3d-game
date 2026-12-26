import * as T from "three";
import { blood, place, shape } from "./bodies.ts";
import type { WorldEvent } from "./events.ts";
import { capacity, ground, type Horde, type Zombie } from "./horde.ts";
import type { PlayerId } from "./player.ts";
import { struckPart } from "./protection.ts";
import { roadHeight } from "./exterior.ts";
import { tile, type Structure } from "./ship.ts";
import { strikeDust } from "./strikeDust.ts";
import { underTire, type Tire } from "./tires.ts";

type Fragment = {
  p: T.Vector3;
  v: T.Vector3;
  size: T.Vector3;
  color: number;
  life: number;
  limb: boolean;
  spin: number;
  angle: number;
};

// How this player sees them. Whatever has hold of `viewer` gets a close-up of its
// own. Skitters above `visibleDeck` are cut away with the decks they are on, and
// zombies are drawn larger in first person, to stay level with people.
export type Eye = { viewer?: PlayerId; visibleDeck?: number; scale?: number };

// Draws the horde, and scatters what comes off it.
export function hordeView(scene: T.Scene, structure: Structure, horde: Horde) {
  const boxes = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    capacity * 32 + 1200 + 96,
  );
  const owners: Zombie[] = [];
  boxes.count = 0;
  boxes.frustumCulled = false;
  boxes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(boxes);
  // Thousands of boxes share a few dozen colours, and working one out is slow.
  const tints = new Map<number, T.Color>();
  function box(at: T.Matrix4, color: number) {
    let tint = tints.get(color);
    if (!tint) {
      if (tints.size > 4096) tints.clear();
      tints.set(color, tint = new T.Color(color));
    }
    boxes.setMatrixAt(boxes.count, at);
    boxes.setColorAt(boxes.count++, tint);
  }
  const debris: Fragment[] = [];
  const dust = strikeDust(scene);
  function burst({ at, dir, count, size, color, limb }: WorldEvent & { is: "burst" }) {
    const vector = T.Vector3, rand = Math.random;
    for (let i = 0; i < count; i++) {
      const r = 0.025 + rand() * 0.075;
      debris.push({
        p: new vector(at.x, at.y, at.z),
        v: new vector(
          rand() * 6 - 3,
          rand() * 6,
          rand() * 6 - 3,
        ).addScaledVector(dir as T.Vector3, rand() * 5),
        size: size ? new vector(size.x, size.y, size.z) : new vector(r, r, r * 2),
        color: size ? color : i % 3 ? blood : 0xe1242b,
        life: 3 + rand() * 4,
        limb,
        spin: 2 + rand() * 10,
        angle: 0,
      });
    }
    if (debris.length > 1200) debris.splice(0, debris.length - 1200);
  }
  // Navigation already applies the longitudinal scroll, and so does each fragment below.
  function slide(motion: T.Matrix4, scroll: number) {
    const m = motion.elements, yaw = Math.atan2(m[8], m[0]);
    const rotation = new T.Matrix3().setFromMatrix4(motion);
    for (const f of debris) {
      f.p.applyMatrix4(motion);
      f.p.z-=scroll;
      f.v.applyMatrix3(rotation);
      f.angle+=yaw;
    }
  }
  function fall(dt: number, scroll: number, tires: readonly Tire[], draw: boolean) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const f = debris[i];
      f.life -= dt;
      f.p.z += scroll;
      if (f.life <= 0 || f.p.z > 85) {
        debris.splice(i, 1);
        continue;
      }
      if (f.spin !== 0) {
        f.v.y -= 14 * dt;
        f.p.addScaledVector(f.v, dt);
        f.angle += dt * f.spin;
        if (f.p.y <= ground + f.size.x / 2) {
          if (!f.limb) f.size.set(f.size.x * 2, 0.012, f.size.z * 2);
          else f.size.set(f.size.y, f.size.x, f.size.z);
          f.p.y = ground + f.size.y / 2;
          f.spin = 0;
        }
      }
      const at = place(f.p.x, f.p.y, f.p.z, f.size.x, f.size.y, f.size.z, f.angle, f.spin ? f.angle : 0);
      if (draw) box(at, f.color);
      if (scroll && f.limb && underTire(tires, at.elements, scroll)) {
        if (draw) boxes.count--;
        f.limb = false;
        f.spin = 0;
        f.size.set(0.25, 0.015, 0.5);
        f.p.y = ground + 0.01;
        f.color = blood;
      }
    }
  }
  const everyone: Eye = {};
  // What has come off them moves on every tick. With `draw` off nothing is posed, for a
  // tick that no picture is drawn after: the boxes stay as they last were.
  function step(dt: number, scroll = 0, tires: readonly Tire[] = [], motion?: T.Matrix4,
    { viewer, visibleDeck = Infinity, scale = 1 }: Eye = everyone, draw = true) {
    if (motion) slide(motion, scroll);
    dust.step(dt, scroll, motion);
    if (!draw) return fall(dt, scroll, tires, false);
    boxes.count = 0;
    owners.length = 0;
    for (const a of horde.voices) {
      if (a.skitter && a.aboard && a.deck > visibleDeck) continue;
      if (!a.delay && a.grabbed && !a.prey && viewer && a.mark === viewer) continue;
      const from = boxes.count;
      shape(a, { draw: box }, scale);
      owners.length = boxes.count;
      owners.fill(a, from);
    }
    for (const { p, rock, color, angle } of horde.missiles)
      box(place(p.x, p.y, p.z, .32, .23, rock ? .38 : 1.08, angle, angle * .7), color);
    fall(dt, scroll, tires, true);
    boxes.instanceMatrix.needsUpdate = true;
    if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
  }
  step(0);
  return {
    step,
    burst,
    erupt: dust.erupt,
    clear() { debris.length = 0; },
    mesh: boxes,
    // Where a bolt aimed from the weather lab lands.
    strikeTarget(picker: T.Raycaster, vehicle: T.Object3D) {
      const ray = picker.ray;
      const floor = ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-roadHeight),new T.Vector3());
      const limit = floor ? floor.distanceTo(ray.origin) : Infinity;
      const meshes: T.Mesh[] = [];
      vehicle.traverseVisible(object=>{
        if (object instanceof T.Mesh) meshes.push(object);
      });
      // The crowd shares one moving instance buffer with debris.
      if (owners.length && boxes.visible) {
        boxes.computeBoundingSphere();
        meshes.push(boxes);
      }
      for (const hit of picker.intersectObjects(meshes,false)) {
        if (hit.distance>limit) break;
        const mesh = hit.object as T.Mesh;
        const material = Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
        if (!material?.visible || (material.transparent && !material.opacity)) continue;
        const {x,y,z}=hit.point;
        if (Math.hypot(x,z)>240/1.8) return;
        if (mesh===boxes) {
          const victim=owners[hit.instanceId!];
          if (!victim || victim.delay) continue;
          return {x,y,z,name:victim.skitter ? "Skitter" : "Zombie",victim};
        }
        let name = Math.abs(y)<.25 && tile(0,Math.round(x),Math.round(z),structure.plan)==="patio" ? "Patio" : "Homeship";
        for (let part:T.Object3D|null=mesh; part; part=part.parent) {
          name=struckPart(part.name,part.userData.sections,hit.instanceId,
            part instanceof T.InstancedMesh ? part.count : 1) ?? name;
        }
        return {x,y,z,name};
      }
      if (floor && Math.hypot(floor.x,floor.z)<=240/1.8)
        return {x:floor.x,y:-4.4,z:floor.z,name:"Ground"};
    },
  };
}
