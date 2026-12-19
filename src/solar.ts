import * as T from "three";
import { Parts, rise } from "./model.ts";
const gold = 0xe59b23;
// Four sections slide out of a cassette on each eave and tilt toward the sky.
export function solar() {
  const root = new T.Group();
  const section = new Parts(),
    b = section.box.bind(section);
  b(0, 0, 0, 2.16, 0.085, 11.8, 0x242e41);
  for (const s of [-1, 1]) {
    b(s * 1.06, 0.035, 0, 0.06, 0.11, 11.84, gold);
    b(0, 0.035, s * 5.89, 2.12, 0.12, 0.07, gold);
  }
  for (let j = 0; j < 10; j++) {
    b(0, 0.05, j * 1.16 - 5.22, 2.01, 0.04, 1.12, j % 2 ? 0x244c9b : 0x25458e);
    for (let i = 1; i < 4; i++)
      b(0, 0.074, j * 1.16 - 5.8 + i * 0.29, 2, 0.01, 0.014, 0x8baace);
  }
  for (let i = -3; i <= 3; i++)
    b(i * 0.25, 0.075, 0, 0.013, 0.012, 11.6, 0x94b4cf);
  const sheet = section.finish();
  const wings = [-1, 1].map((s) => {
    const hinge = new T.Group();
    hinge.position.set(s * 3.34, rise * 2 + 1.38, 0.65);
    root.add(hinge);
    const leaves = Array.from({ length: 4 }, () => sheet.clone());
    hinge.add(...leaves);
    const struts = [-4.2, 4.2].map((z) => {
      const arm = new T.Mesh(
        new T.BoxGeometry(),
        new T.MeshStandardMaterial({ color: gold }),
      );
      arm.position.z = z;
      hinge.add(arm);
      return arm;
    });
    return { s, hinge, leaves, struts };
  });
  function update(amount: number) {
    const t = amount * amount * (3 - 2 * amount);
    for (const { s, hinge, leaves, struts } of wings) {
      hinge.rotation.z = t * 0.085;
      leaves.forEach((m, i) =>
        m.position.set(s * (1.08 + i * 2.18 * t), 0.15 * (3 - i) * (1 - t), 0),
      );
      for (const m of struts) {
        const run = 1.8 + 4 * t;
        m.scale.set(Math.hypot(run, 0.68), 0.105, 0.14);
        m.position.x = (s * run) / 2;
        m.position.y = -0.43;
        m.rotation.z = s * Math.atan2(0.68, run);
      }
    }
  }
  return { root, update };
}
