import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Matrix4, Raycaster, Vector3 } from "three";
import { chassis, deck, fittings } from "../src/model.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

test("each axle batches both wheels and rotates them around their original centers", () => {
  const { wheels } = chassis(structure.plan);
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

test("the hollow frame clears the grille entrance, service aisle and wheel wells", () => {
  const { shell, wheels } = chassis(structure.plan);
  shell.updateMatrixWorld();
  const ray = new Raycaster(new Vector3(0, -0.55, -11), new Vector3(0, 0, 1), 0, 18);
  assert.equal(ray.intersectObject(shell).length, 0);
  for (const side of [-1, 1]) {
    ray.set(new Vector3(0, -0.55, -8), new Vector3(side, 0, 0));
    assert.ok(Math.abs(ray.intersectObject(shell)[0].distance - 2.5) < 0.001);
    const wheel = wheels[0];
    wheel.rotation.x = 0.7;
    wheel.updateMatrixWorld();
    for (const mesh of wheel.children) {
      for (let i = 0; i < mesh.count; i++) {
        const transform = new Matrix4();
        mesh.getMatrixAt(i, transform);
        const bounds = new Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
        bounds.applyMatrix4(transform.premultiply(mesh.matrixWorld));
        assert.ok(bounds.max.x < -2.6 || bounds.min.x > 2.6);
      }
    }
  }
});

test("service gangway has low rails and open sightlines on both sides", () => {
  const { body } = chassis(structure.plan);
  body.updateMatrixWorld();
  for (let z = -7; z <= 2; z++) {
    for (const side of [-1, 1]) {
      const ray = new Raycaster(new Vector3(0, -0.55, z), new Vector3(side, 0, 0), 0, 2);
      assert.equal(ray.intersectObject(body).length, 0);
      ray.ray.origin.y = -1.9 + 0.76;
      assert.ok(ray.intersectObject(body).length);
    }
  }
});

test("patio opens onto a floored starboard corner with rails only on its exposed edges", () => {
  const parts = [chassis(structure.plan).shell, fittings(), deck(0, structure.plan)];
  for (const part of parts) part.updateMatrixWorld();
  const ray = new Raycaster(new Vector3(), new Vector3(1, 0, 0), 0, 0.8);
  for (const x of [-4.45, 3.55]) {
    for (const y of [0.53, 0.62, 0.92]) {
      ray.ray.origin.set(x, y, -8);
      assert.equal(ray.intersectObjects(parts).length, 0);
    }
  }
  ray.ray.origin.set(4, 0.62, -8);
  assert.equal(ray.intersectObjects(parts).length, 0);
  ray.ray.origin.x = 5;
  assert.ok(ray.intersectObjects(parts).length);
  ray.ray.direction.set(0, 0, -1);
  assert.ok(ray.intersectObjects(parts).length);
  ray.ray.direction.set(0, 0, 1);
  assert.equal(ray.intersectObjects(parts).length, 0);
  ray.ray.direction.set(0, -1, 0);
  assert.ok(ray.intersectObjects(parts).length);
});
