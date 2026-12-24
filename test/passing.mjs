import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { Passing } from "../src/passing.ts";
import { deadSeconds } from "../src/struggle.ts";

const wide = () => {
  const camera = new PerspectiveCamera(44, 1.6);
  camera.position.set(-18, 4, -18);
  camera.lookAt(0, 0.45, -0.55);
  return camera;
};
const eye = (x, y, z) => ({ at: new Vector3(x, y, z), turn: new Quaternion(), fov: 74 });
const tick = 1 / 60;

test("after a boarder the camera moves from their eyes to the whole vehicle, and in to the bed, without a jump", () => {
  const passing = new Passing("zombie"), died = eye(0, 1.35, 0), bed = eye(1, 2.8, 7), lost = { by: "zombie", elapsed: 0 };
  let last, far = 0;
  const film = (from) => {
    const camera = wide();
    passing.film(camera, from, new Vector3());
    assert.ok([...camera.position, ...camera.quaternion].every(Number.isFinite));
    if (last) assert.ok(camera.position.distanceTo(last) < 1.2, "jumped " + camera.position.distanceTo(last));
    last = camera.position.clone();
    far = Math.max(far, last.distanceTo(died.at));
    return camera;
  };
  passing.step(tick, lost);
  assert.ok(film(died).position.distanceTo(died.at) < .01);
  while ((lost.elapsed += tick) < deadSeconds) {
    passing.step(tick, lost);
    film(died);
    assert.ok(passing.outside && !passing.darkness);
  }
  assert.ok(last.distanceTo(wide().position) < .01);
  passing.step(tick);
  for (let i = 0; !passing.done; i++) {
    assert.ok(i < 600);
    film(bed);
    passing.step(tick);
  }
  assert.ok(last.distanceTo(bed.at) < .05 && !passing.outside);
});

test("after an eagle it is dark by the time they wake, and light again soon after", () => {
  const passing = new Passing("eagle"), lost = { by: "eagle", elapsed: 1 };
  passing.step(tick, lost);
  assert.equal(passing.darkness, 0);
  lost.elapsed = deadSeconds - tick;
  passing.step(tick, lost);
  assert.equal(passing.darkness, 1);
  passing.step(tick);
  assert.ok(passing.darkness === 1 && !passing.outside);
  passing.step(2);
  assert.ok(passing.done && !passing.darkness);
});
