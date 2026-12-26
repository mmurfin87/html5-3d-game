import test from "node:test";
import assert from "node:assert/strict";
import {Box3, Matrix4, Scene, Vector3} from "three";
import {enemyDefaults, everyEnemy, groupSize, readEnemySettings} from "../src/enemySettings.ts";
import { horde } from "./support/staged.mjs";
import {eyeScale, person, personHeight} from "../src/model.ts";
import {Structure, homeship} from "../src/ship.ts";

const structure = new Structure(homeship());

test("group sizes vary around their average", () => {
  for (const average of [1, 2, 3, 7, 15]) {
    let total = 0;
    for (let i = 0; i < 20000; i++) {
      const n = groupSize(average);
      assert.ok(n >= 1 && Math.abs(n - average) <= average / 2);
      total += n;
    }
    assert.ok(Math.abs(total / 20000 / average - 1) < .03);
  }
});

test("a new game has only zombies, in groups of 7, and stored settings fall back to that", () => {
  assert.deepEqual(enemyDefaults(), {zombies: {enabled: true, size: 7}, skitters: {enabled: false, size: 7}, eagles: {enabled: false, size: 3}});
  assert.deepEqual(Object.values(everyEnemy()).map(g => [g.enabled, g.size]), [[true, 15], [true, 7], [true, 3]]);
  for (const bad of [null, "", "{", "4", '{"zombies":null}', '{"eagles":{"size":900,"enabled":"no"}}'])
    assert.deepEqual(readEnemySettings(bad), enemyDefaults());
  const saved = enemyDefaults();
  saved.skitters = {enabled: false, size: 4};
  assert.deepEqual(readEnemySettings(JSON.stringify(saved)), saved);
});

test("each kind arrives in groups of its own", () => {
  const h = horde(new Scene(), structure, []);
  let zombies = 0, skitters = 0;
  for (let i = 0; i < 12000; i++) {
    const old = new Set(h.voices);
    h.step(1 / 60, 0);
    const fresh = h.voices.filter(a => !old.has(a));
    if (!fresh.length) continue;
    const crawlers = fresh.filter(a => a.skitter).length;
    if (crawlers) {
      skitters++;
      assert.ok(crawlers >= 4 && crawlers <= 10);
    }
    if (fresh.length > crawlers) {
      zombies++;
      assert.ok(fresh.length - crawlers >= 8 && fresh.length - crawlers <= 22);
    }
  }
  assert.ok(zombies > skitters && skitters >= 2);
});

test("turning one kind off clears it, blocks it and leaves the other", () => {
  const settings = everyEnemy(), h = horde(new Scene(), structure, [], undefined, undefined, settings);
  h.spawnKind("zombies");
  const crowd = h.count("zombies");
  h.spawnKind("skitters");
  settings.skitters.enabled = false;
  h.setEnemies(true);
  assert.equal(h.count("skitters"), 0);
  assert.equal(h.count("zombies"), crowd);
  assert.equal(h.spawnSkitter(), 0);
  for (let i = 0; i < 6000; i++) h.step(1 / 60, 0);
  assert.equal(h.count("skitters"), 0);
  settings.skitters.enabled = true;
  h.setEnemies(false);
  assert.equal(h.voices.length, 0);
});

// Bounds of the drawn boxes, leaving out the flat shadow underfoot.
function drawn(scene, low) {
  const mesh = scene.children[0], bounds = new Box3(), m = new Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    const part = new Box3(new Vector3(-.5, -.5, -.5), new Vector3(.5, .5, .5)).applyMatrix4(m);
    if (part.max.y > low + .02) bounds.union(part);
  }
  return bounds;
}

test("zombies stand as tall as people in every view", () => {
  const {actor} = person();
  const tall = new Box3().setFromObject(actor).max.y + .045;
  assert.ok(Math.abs(tall - personHeight) < .01);
  const scene = new Scene();
  const h = horde(scene, structure, [{x: 60, z: 0, count: 1, heading: 0}]);
  for (const scale of [1, eyeScale, 1.38]) {
    h.eye.scale = scale;
    h.voices[0].phase = 0;
    h.step(0, 0);
    const top = drawn(scene, h.voices[0].y).max.y - h.voices[0].y;
    assert.ok(Math.abs(top / (tall * scale) - 1) < .04, top + " " + tall * scale);
  }
});

test("a Skitter is the same size on the ground as when it climbs", () => {
  const scene = new Scene();
  const h = horde(scene, structure, [{x: 60, z: 0, count: 1, heading: 0, skitter: true}]);
  const a = h.voices[0];
  const width = () => {
    h.step(0, 0);
    const {min, max} = drawn(scene, -Infinity);
    return max.x - min.x;
  };
  a.phase = a.yaw = 0;
  const ground = width();
  a.tuck = 1;
  assert.ok(Math.abs(width() - ground) < .02);
  assert.ok(ground < 1.3);
});
