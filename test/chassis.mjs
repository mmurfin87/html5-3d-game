import { test } from "node:test";
import assert from "node:assert/strict";
import { Matrix4 } from "three";
import { chassis } from "../src/model.ts";

test("each axle batches both wheels and rotates them around their original centers", () => {
  const { wheels } = chassis();
  assert.equal(wheels.length, 2);
  for (const [i, axle] of wheels.entries()) {
    assert.equal(axle.children.length, 2);
    const discs = axle.children.find(m => m.geometry.type === "CylinderGeometry");
    assert.equal(discs.count, 14);
    axle.rotation.x = 1.2;
    axle.updateMatrixWorld();
    for (const [index, x] of [[0, -4], [7, 4]]) {
      const matrix = new Matrix4();
      discs.getMatrixAt(index, matrix);
      matrix.premultiply(axle.matrixWorld);
      assert.deepEqual(matrix.elements.slice(12, 15), [x, -2.36, i ? 5.1 : -5.36]);
    }
  }
});
