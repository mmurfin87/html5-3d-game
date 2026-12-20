import { test } from "node:test";
import assert from "node:assert/strict";
import { locate, nearbyVoice } from "../src/acoustics.ts";

const ear = { x: 3, y: 1, z: 2, rightX: 1, rightZ: 0 };
test("stereo follows the view and distance includes vertical separation", () => {
  const source = { ...ear, x: 7 };
  assert.deepEqual(locate(ear, ear), {pan: 0, gain: 1});
  assert.deepEqual(locate(ear, source), {pan: 1, gain: 0.5});
  assert.equal(locate({...ear, rightX: -1}, source).pan, -1);
  assert.equal(locate({...ear, rightX: 0, rightZ: 1}, source).pan, 0);
  assert.ok(locate(ear, {...source, y: -3}).gain < 0.5);
});
test("zombie voices exclude casualties and distant agents", () => {
  const live = {...ear, delay: 0};
  const ignored = [{...live, delay: 1}, {...live, z: 49}];
  assert.equal(nearbyVoice(ear, ignored).count, 0);
  assert.deepEqual(nearbyVoice(ear, [...ignored, live]), {selected: live, count: 1});
});
