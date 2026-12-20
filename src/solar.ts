import { wings as assemblies } from "./electrical.ts";
import * as T from "three";
import { solarRail, solarPose, sectionPosition, sectionCount } from "./solarGeometry.ts";
import { Parts, rise } from "./model.ts";
const gold = 0xe59b23;
// Four sections slide from each greenhouse sill and tilt toward the sky.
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
    for (let i = 1; i < 4; i++) b(0, 0.074, j * 1.16 - 5.8 + i * 0.29, 2, 0.01, 0.014, 0x8baace);
  }
  for (let i = -3; i <= 3; i++) b(i * 0.25, 0.075, 0, 0.013, 0.012, 11.6, 0x94b4cf);
  const sheet = section.finish().children[0] as T.InstancedMesh;
  const matrix = new T.Matrix4();
  const wings = assemblies.map(({side: s, hinge: hingeId, sections, frame, actuator}) => {
    const hinge = new T.Group();
    hinge.name = hingeId;
    hinge.position.set(s * solarRail.x, solarRail.y, solarRail.z);
    root.add(hinge);
    const leaves = new T.InstancedMesh(sheet.geometry, sheet.material, sectionCount * sheet.count);
    const color = new T.Color();
    for (let i = 0; i < leaves.count; i++) {
      sheet.getColorAt(i % sheet.count, color);
      leaves.setColorAt(i, color);
    }
    leaves.userData.sections = sections;
    hinge.add(leaves);
    // Bolt the carrier to the slab edge rather than the window frames.
    const mount = new Parts();
    const sill = 2 * rise - 0.11 - solarRail.y;
    mount.box(0, sill, 0, 0.16, 0.16, 11.92, 0x345057);
    for (const z of [-5.8, -2, 2, 5.8])
      mount.box((-s * (solarRail.x - 4.5)) / 2, sill, z, solarRail.x - 4.5, 0.12, 0.22, gold);
    const struts = [-4.2, 4.2].map((z) => {
      mount.box(0, -0.28, z, 0.14, 0.58, 0.18, 0x345057);
      mount.box(0, 0, z, 0.06, 0.11, 0.23, gold);
      const arm = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({ color: gold }));
      arm.name = actuator;
      arm.position.z = z;
      hinge.add(arm);
      const track = new T.Mesh(arm.geometry, new T.MeshLambertMaterial({ color: 0x345057 }));
      track.position.set(0, -0.075, z);
      hinge.add(track);
      return { arm, track };
    });
    const carrier = mount.finish();
    carrier.name = frame;
    hinge.add(carrier);
    return { s, hinge, leaves, struts, carrier };
  });
  let previous: number | undefined;
  function update(amount: number) {
    if (amount === previous) return;
    previous = amount;
    const pose = solarPose(amount);
    for (const { s, hinge, leaves, struts, carrier } of wings) {
      hinge.rotation.z = pose.tilt;
      carrier.rotation.z = -pose.tilt;
      // Translate each section from its original pose, keeping one draw per wing.
      for (let i = 0; i < sectionCount; i++) {
        const { x, y } = sectionPosition(pose, s, i);
        for (let part = 0; part < sheet.count; part++) {
          sheet.getMatrixAt(part, matrix);
          matrix.elements[12] += x;
          matrix.elements[13] += y;
          leaves.setMatrixAt(i * sheet.count + part, matrix);
        }
      }
      leaves.instanceMatrix.needsUpdate = true;
      leaves.computeBoundingSphere();
      for (const { arm, track } of struts) {
        const span = Math.abs(sectionPosition(pose, s, sectionCount - 1).x) + 1;
        track.scale.set(span, 0.065, 0.1);
        track.position.x = (s * span) / 2;
        const run = 1.8 + 4 * pose.slide;
        arm.scale.set(Math.hypot(run, 0.4), 0.105, 0.14);
        arm.position.x = (s * run) / 2;
        arm.position.y = -0.31;
        arm.rotation.z = s * Math.atan2(0.4, run);
      }
    }
  }
  return { root, update };
}
