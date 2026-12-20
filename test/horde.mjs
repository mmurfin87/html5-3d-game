import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { horde } from "../src/horde.ts";

function fixture(t) {
  // Isolate the first zombie at +Z, 42.5 units away.
  const scene = new Scene();
  let first = true;
  t.mock.method(Math, "random", () => (first ? ((first = false), 0.5) : 0.9));
  const targets = horde(scene);
  function fire(x, y, z = 43) {
    return targets.hit(new Vector3(x, y, 41), new Vector3(x, y, z));
  }
  return { targets, fire, mesh: scene.children[0] };
}

test("headshots stop at tracer range, kill once and recycle", (t) => {
  const { targets, fire, mesh } = fixture(t);
  const initial = mesh.count;
  assert.equal(fire(0, -2.72, 41.5), false);
  assert.ok(fire(0, -2.72));
  assert.equal(targets.status, "KILLS 1 · HEADSHOT");
  assert.equal(fire(0, -2.72), false);
  targets.step(1 / 60, 0);
  assert.ok(mesh.count > initial);
  for (let i = 0; i < 420; i++) targets.step(1 / 60, 0);
  assert.equal(mesh.count, initial);
  assert.equal(targets.status, "KILLS 1");
});

test("severed limbs no longer absorb shots and torso hits finish survivors", (t) => {
  const { targets, fire } = fixture(t);
  assert.ok(fire(0.16, -3.99));
  assert.match(targets.status, /CRIPPLED/);
  assert.equal(fire(0.16, -3.99), false);
  targets.step(1 / 60, 0);
  assert.ok(fire(0, -3.82));
  assert.equal(targets.status, "KILLS 1 · KILL");
});

test("a burst of kills stays inside the debris budget", (t) => {
  const { targets, mesh } = fixture(t);
  const initial = mesh.count;
  for (let i = 1; i <= 40; i++) {
    const angle = i * 2.399963;
    const at = (r) =>
      new Vector3(Math.sin(angle) * r, -2.72, Math.cos(angle) * r);
    assert.ok(targets.hit(at(60), at(64)));
  }
  targets.step(1 / 60, 0);
  assert.equal(mesh.count, initial - 40 * 13 + 1200);
});
