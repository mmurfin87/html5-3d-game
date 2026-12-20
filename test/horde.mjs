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

test("leg loss forces a crawl and only headshots kill", (t) => {
  const { targets, fire } = fixture(t);
  assert.ok(fire(0.16, -3.99));
  assert.match(targets.status, /CRIPPLED/);
  assert.equal(fire(0.16, -3.99), false);
  targets.step(1 / 60, 0);
  for (let i = 0; i < 24; i++) targets.step(1 / 60, 0);
  for (let i = 0; i < 6; i++)
    assert.ok(
      targets.hit(new Vector3(0, -2, 42.17), new Vector3(0, -5, 42.17)),
    );
  assert.equal(targets.status, "KILLS 0 · HIT");
  assert.ok(fire(0, -4.06));
  assert.equal(targets.status, "KILLS 1 · HEADSHOT");
});

test("headshots leave intact bodies and only small blood sprays", (t) => {
  const { targets, mesh } = fixture(t);
  const initial = mesh.count;
  for (let i = 1; i <= 40; i++) {
    const angle = i * 2.399963;
    const at = (r) =>
      new Vector3(Math.sin(angle) * r, -2.72, Math.cos(angle) * r);
    assert.ok(targets.hit(at(60), at(64)));
  }
  targets.step(1 / 60, 0);
  assert.equal(mesh.count, initial + 40 * 14);
});

test("arm loss does not change walking speed", (t) => {
  const { targets, mesh, fire } = fixture(t);
  assert.ok(fire(0.405, -3.32));
  assert.match(targets.status, /ARM OFF/);
  targets.step(0.1, 0);
  const torsoZ = mesh.instanceMatrix.array[14];
  assert.ok(
    Math.abs(torsoZ - (42.5 - 0.1 * 1.2 * (0.65 + 0.9 * 1.55))) < 0.001,
  );
});
