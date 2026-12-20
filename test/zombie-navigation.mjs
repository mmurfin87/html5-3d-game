import test from "node:test";
import assert from "node:assert/strict";
import { approach, navigation } from "../src/zombieNavigation.ts";
import { ladderFoot, ladderTop } from "../src/exterior.ts";

test("flocking separates close pairs, attracts distant neighbors and follows headings", () => {
  const nav = navigation();
  function steer(dx, yaw) {
    const a = approach(0, 30),
      b = approach(dx, 30);
    b.yaw = yaw;
    nav.begin([a, b]);
    nav.advance(a, 0.1, 0, true, false);
    assert.ok(a.z < 30);
    return a.x;
  }
  assert.ok(steer(0.5, Math.PI) < 0);
  assert.ok(steer(2, Math.PI) > 0);
  assert.ok(steer(2, -Math.PI / 2) < 0);
  assert.equal(steer(6, Math.PI / 2), 0);
});

test("walkers and crawlers stop to strike along the truck perimeter", () => {
  const nav = navigation();
  for (const crawling of [false, true]) {
    const a = approach(12, 0);
    for (let i = 0; i < 100; i++) nav.advance(a, 0.1, 0, true, crawling);
    assert.ok(a.attacking);
    assert.equal(a.x, 6);
  }
});

test("only one upright visitor climbs the lowered front steps at a time", (t) => {
  t.mock.method(Math, "random", () => 0.1);
  const nav = navigation();
  const visitor = () => approach(ladderFoot.x, ladderFoot.z - 1);
  const a = visitor(),
    b = visitor();
  nav.advance(a, 0.1, 0, false, false);
  assert.ok(!a.climbing);
  nav.advance(a, 0.1, 0, true, true);
  assert.ok(!a.climbing);
  for (let i = 0; i < 100; i++) nav.advance(a, 0.1, 0, true, false);
  assert.ok(a.attacking && a.climbing);
  assert.deepEqual([a.x, a.y, a.z], [ladderTop.x, 0, ladderTop.z]);
  nav.advance(b, 0.1, 0, true, false);
  assert.ok(!b.climbing);
  nav.advance(a, 0.1, 0, true, true);
  assert.ok(!a.climbing);
  nav.advance(b, 0.1, 0, true, false);
  assert.ok(b.climbing);
});

test("crowded walkers settle at the truck without reversing every tick", () => {
  const nav = navigation();
  const crowd = Array.from({ length: 16 }, (_, i) => approach(6 + i * 0.8, 0));
  let travel = 0;
  for (let tick = 0; tick < 900; tick++) {
    nav.begin(crowd);
    for (const a of crowd) {
      const { x, z, yaw } = a;
      nav.advance(a, 2 / 60, 0, false, false);
      assert.ok(Math.cos(yaw - a.yaw) > 0.98);
      if (tick >= 780) travel += Math.hypot(a.x - x, a.z - z);
    }
  }
  assert.ok(crowd[0].attacking);
  assert.ok(travel < 1, `unsettled crowd traveled ${travel}`);
});
