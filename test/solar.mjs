import { test } from "node:test";
import assert from "node:assert/strict";
import { Matrix4 } from "three";
import { solar } from "../src/solar.ts";

test("batched panels slide symmetrically and return to their starting pose", () => {
  const { root, update } = solar();
  update(0);
  for (const hinge of root.children) {
    const panels = hinge.children.find((child) => child.isInstancedMesh);
    const initial = panels.instanceMatrix.array.slice();
    const version = panels.instanceMatrix.version;
    update(0);
    assert.equal(panels.instanceMatrix.version, version);
    for (const amount of [0.5, 1]) {
      update(amount);
      const matrix = new Matrix4();
      for (let i = 0; i < 4; i++) {
        panels.getMatrixAt((i * panels.count) / 4, matrix);
        const x = Math.sign(hinge.position.x) * (1.08 + i * 2.18 * amount);
        assert.ok(Math.abs(matrix.elements[12] - x) < 1e-6);
        assert.ok(
          Math.abs(matrix.elements[13] - 0.15 * (3 - i) * (1 - amount)) < 1e-6,
        );
      }
    }
    update(0);
    assert.deepEqual(panels.instanceMatrix.array, initial);
  }
});
