import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Matrix4, Raycaster, Vector3 } from "three";
import { deck, rearGangway, rise } from "../src/model.ts";
import { discharge } from "../src/severe.ts";
import { solar } from "../src/solar.ts";
import { gangwayPitch } from "../src/solarGeometry.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

test("batched panels slide symmetrically and return to their starting pose", () => {
  const { root, update } = solar();
  update(0);
  for (const hinge of root.children) {
    const panels = hinge.children.find((child) => child.isInstancedMesh);
    const initial = panels.instanceMatrix.array.slice();
    const version = panels.instanceMatrix.version;
    update(0);
    assert.equal(panels.instanceMatrix.version, version);
    for (const [amount, slide, gap] of [
      [0.4, 0.5, 0.16],
      [0.8, 1, 0.16],
      [1, 1, 0],
    ]) {
      update(amount);
      const matrix = new Matrix4();
      for (let i = 0; i < 4; i++) {
        panels.getMatrixAt((i * panels.count) / 4, matrix);
        const x = Math.sign(hinge.position.x) * (1.2 + i * 2.21 * slide);
        assert.ok(Math.abs(matrix.elements[12] - x) < 1e-6);
        assert.ok(Math.abs(matrix.elements[13] - gap * (3 - i)) < 1e-6);
      }
    }
    update(0);
    assert.deepEqual(panels.instanceMatrix.array, initial);
  }
});

function boxAt(mesh, index) {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
}

test("both solar wings clear the greenhouse, turret domes and each other throughout deployment", () => {
  const { root, update } = solar();
  const dome = new Box3(new Vector3(4.5, rise, -7.52), new Vector3(5.52, rise + 1.68, -6.48));
  for (let percent = 0; percent <= 100; percent++) {
    update(percent / 100);
    root.updateMatrixWorld();
    for (const hinge of root.children) {
      const mesh = hinge.children.find((m) => m.isInstancedMesh);
      const side = Math.sign(hinge.position.x);
      const frames = Array.from({ length: 4 }, () => new Box3());
      for (let i = 0; i < mesh.count; i++)
        frames[Math.floor((i * 4) / mesh.count)].union(boxAt(mesh, i));
      for (let i = 0; i < frames.length; i++) {
        for (let j = 0; j < i; j++)
          assert.ok(!frames[i].intersectsBox(frames[j]), "frames overlap at " + percent);
        const bounds = frames[i].clone().applyMatrix4(hinge.matrixWorld);
        assert.ok(side > 0 ? bounds.min.x > 4.6 : bounds.max.x < -4.6);
        assert.ok(bounds.max.y < 2 * rise + 1.68);
        if (side < 0) bounds.applyMatrix4(new Matrix4().makeScale(-1, 1, 1));
        assert.ok(!bounds.intersectsBox(dome));
      }
    }
  }
});

test("lightning follows the actual solar cell surface through the slide and tilt", () => {
  const { root, update } = solar();
  for (const side of [-1, 1])
    for (const extension of [0.35, 0.85, 1]) {
      update(extension);
      root.updateMatrixWorld();
      const hinge = root.children.find((h) => Math.sign(h.position.x) === side);
      const mesh = hinge.children[0];
      const values = [0, 0.9, 0];
      const hit = discharge({ x: side * 20, y: 0, charge: 1, radius: 100 }, 42, 0, extension, () =>
        values.shift(),
      );
      const local = hinge.worldToLocal(new Vector3(hit.x / 1.8, hit.altitude / 1.8 - 4.4, 0));
      const center = boxAt(mesh, mesh.count / 4).getCenter(new Vector3());
      assert.ok(Math.abs(local.x - center.x) < 1e-5);
      assert.ok(Math.abs(local.y - center.y - 0.07) < 1e-5);
    }
});

test("stern supports clear Habitat walls and the roof bow has just one guard", () => {
  const rear = rearGangway(structure.plan).base.children[0];
  for (let i = 0; i < rear.count; i++) {
    const box = boxAt(rear, i);
    if (box.min.z < 7.6) assert.ok(box.min.y >= -0.22);
  }
  const roof = deck(3, structure.plan).children[0];
  let rails = 0;
  for (let i = 0; i < roof.count; i++) {
    const box = boxAt(roof, i);
    if (box.max.z < -7.4 && box.min.y > 0 && box.max.x - box.min.x > 0.9) rails++;
  }
  assert.equal(rails, 2);
});

test("first-floor camera sees the walker under both solar wings", () => {
  const { root, update } = solar();
  const ray = new Raycaster();
  assert.equal(gangwayPitch(0), 0.31);
  for (const extension of [0, 0.4, 0.8, 0.9, 1]) {
    update(extension);
    root.updateMatrixWorld();
    const pitch = gangwayPitch(extension);
    for (const side of [-1, 1]) {
      const camera = new Vector3().setFromSphericalCoords(16, Math.PI / 2 - pitch, side * 1.21)
        .add(new Vector3(side * 5, 0.45, 0));
      for (const height of [0.1, 0.8, 1.6]) {
        const target = new Vector3(side * 5, height, 0);
        ray.far = camera.distanceTo(target);
        ray.set(camera, target.sub(camera).normalize());
        assert.equal(ray.intersectObject(root).length, 0, JSON.stringify({extension, side, height}));
      }
    }
  }
});
