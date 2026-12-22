import test from "node:test";
import assert from "node:assert/strict";
import { Chorus, loudest, scream, screamShapes } from "../src/scream.ts";

function seeded(seed) {
  return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
}

test("screams start and end silent, stay in range and never repeat", () => {
  const random = seeded(3), seen = new Set();
  for (let i = 0; i < 3 * screamShapes; i++) {
    const s = scream(24000, i, random);
    assert.ok(s.length > 0.55 * 24000 && s.length < 2.3 * 24000);
    assert.ok(s.every((v) => Math.abs(v) <= 1));
    assert.ok(Math.abs(s[0]) < 0.01 && Math.abs(s.at(-1)) < 0.01);
    const loud = Math.sqrt(s.reduce((sum, v) => sum + v * v, 0) / s.length);
    assert.ok(loud > 0.08 && loud < 0.6, "level " + loud);
    seen.add(s.length + "," + s[5000]);
  }
  assert.equal(seen.size, 3 * screamShapes);
});

test("a mob never has more than a few voices at once, and leaves gaps", () => {
  const chorus = new Chorus(seeded(5)), mob = Array.from({ length: 30 }, () => ({}));
  const sounding = [], starts = new Map();
  let most = 0;
  for (let t = 0; t < 40; t += 1 / 60) {
    while (sounding.length && Math.min(...sounding) <= t) sounding.splice(sounding.indexOf(Math.min(...sounding)), 1);
    const a = mob.find((b) => !chorus.waiting(b, t));
    if (a && chorus.room(t)) {
      chorus.start(a, t, 1.4);
      sounding.push(t + 1.4);
      if (starts.has(a)) assert.ok(t - starts.get(a) >= 2.1);
      starts.set(a, t);
    }
    most = Math.max(most, sounding.length);
  }
  assert.equal(most, loudest);
});
