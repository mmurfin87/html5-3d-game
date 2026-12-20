import * as T from "three";
import type { Weather } from "./weather.ts";

export function storm(scene: T.Scene) {
  const seeds = Array.from({ length: 3200 }, () => [
    Math.random() * 50,
    Math.random() * 28,
    Math.random() * 50,
  ]);
  const drops = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({
      color: 0xd5ebff,
      transparent: true,
      depthWrite: false,
    }),
    seeds.length,
  );
  drops.frustumCulled = false;
  const bolt = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0xe2f5ff, fog: false, transparent: true }),
  );
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  scene.add(drops, bolt);
  const m = new T.Matrix4();
  let fall = 0,
    previous = 0;
  return (w: Weather, dt: number, travel: number, interior: boolean) => {
    drops.visible = w.strength > 0;
    bolt.visible = w.flash > 0 && !reduced.matches;
    if (w.flash > previous) {
      const points = [];
      let x = Math.random() * 22 - 13;
      for (let y = 20; y > -4; y--) {
        const next = x + Math.random() * 1.8 - 0.9;
        points.push(x, y, -39, next, y - 1, -39);
        if (y % 5 === 0) points.push(x, y, -39, x + 2, y - 3, -39);
        x = next;
      }
      bolt.geometry.dispose();
      bolt.geometry = new T.BufferGeometry();
      bolt.geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(points, 3),
      );
    }
    previous = w.flash;
    bolt.material.opacity = w.flash;
    if (!drops.visible) return;
    const snow = w.local.type === "Snow", sleet = w.local.type === "Sleet";
    fall += dt * (snow ? 2 : w.hail ? 20 : sleet ? 9 : 14);
    drops.material.color.setHex(snow ? 0xffffff : 0xd5ebff);
    drops.material.opacity = w.strength * (snow || w.hail ? 0.86 : 0.48);
    const width = snow ? .095 : w.hail ? 0.078 : 0.018;
    let n = 0;
    for (const [a, b, c] of seeds) {
      const x = T.MathUtils.euclideanModulo(a + w.drift, 50) - 25;
      const y = T.MathUtils.euclideanModulo(b - fall, 28) - 4.4;
      const z = T.MathUtils.euclideanModulo(c + travel, 50) - 29;
      if (
        Math.abs(x) < 4.6 &&
        z > -9.8 &&
        z < 8 &&
        (interior || y < (z < -7.5 ? 1.8 : 6.9))
      )
        continue;
      m.makeRotationZ(snow || w.hail ? fall : Math.atan(w.wind / 14));
      m.scale(size.set(width, snow || w.hail ? width : sleet ? .16 : .44, width));
      drops.setMatrixAt(n++, m.setPosition(x, y, z));
    }
    drops.count = n;
    drops.instanceMatrix.needsUpdate = true;
  };
}
const size = new T.Vector3();
