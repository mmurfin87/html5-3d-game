import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Walker,
  open,
  passage,
  setLayout,
  tile,
  links,
  stairKey,
} from "../src/ship.ts";
import { proposed, changeFlight, validateLayout } from "../src/layout.ts";
import { capture, decode } from "../src/saves.ts";
import { Journey } from "../src/power.ts";
import { Weather } from "../src/weather.ts";

test("up and down create one reversible flight with two-cell landing spacing", () => {
  const up = proposed(0, -1, 0, "up");
  assert.deepEqual(up, proposed(1, -1, 0, "down"));
  const base = { "0,-1,1": "platform" };
  const plan = changeFlight(base, up, true);
  validateLayout(plan);
  assert.equal(tile(0, -1, 1, plan), "landing");
  assert.equal(tile(1, -1, -1, plan), "landing");
  for (const d of [0, 1]) assert.equal(tile(d, -1, 0, plan), "stairs");
  assert.equal(passage({ deck: 1, x: -1, z: -1 }, plan).end.deck, 0);
  assert.deepEqual(changeFlight(plan, up, false), base);
  assert.ok(open(0, -1, 1, base));
});
test("occupied tread, far landing, protected spawn and overlapping shafts reject placement", () => {
  const up = proposed(0, -1, 0, "up");
  for (const key of ["0,-1,1", "0,-1,0", "1,-1,0", "1,-1,-1"]) {
    const plan = { [key]: "locker" };
    assert.throws(() => changeFlight(plan, up, true), /Clear locker/);
    assert.deepEqual(plan, { [key]: "locker" });
    assert.throws(() => validateLayout({ ...plan, [stairKey(up)]: "add" }));
  }
  assert.throws(() => changeFlight({}, proposed(0, 0, 0, "up"), true));
  assert.throws(() => changeFlight({}, links[0], true), /Another staircase/);
  assert.throws(() => changeFlight({}, proposed(0, 0, 0, "down"), true));
  assert.throws(() => changeFlight({}, proposed(2, 0, 0, "up"), true));
  assert.throws(() => validateLayout({ "stair,1,1,0,1": "add" }));
});
test("express reserves all three decks and saves a reversible climb with no middle exit", () => {
  const express = proposed(1, -1, 0, "through");
  const plan = changeFlight({}, express, true);
  validateLayout(plan);
  for (const deck of [0, 1, 2])
    for (const z of [-1, 0]) {
      assert.equal(tile(deck, -1, z, plan), "stairs");
      assert.equal(passage({ deck, x: -1, z }, plan), undefined);
      assert.throws(() =>
        changeFlight({ [[deck, -1, z].join()]: "bed" }, express, true),
      );
    }
  assert.throws(() => changeFlight({ "2,-1,-2": "plant" }, express, true));
  setLayout(plan);
  try {
    const w = new Walker({ deck: 0, x: -1, z: 1 });
    for (let i = 0; i < 41; i++) w.step(0, -1, 1 / 60);
    assert.ok(w.route);
    const settings = {
      overview: false,
      fast: false,
      run: false,
      seated: false,
      channel: 1,
      headlights: "Auto",
      cabLight: false,
      yaw: 0,
      pitch: -0.19,
    };
    const data = JSON.stringify(
      capture(new Journey(), w, new Weather(), settings),
    );
    setLayout({});
    const save = decode(data);
    setLayout(save.layout);
    const back = new Walker(save.player);
    back.route = save.route;
    for (let i = 0; i < 42; i++) back.step(0, -1, 1 / 60);
    assert.equal(back.p.deck, 2);
    for (let i = 0; i < 84; i++) back.step(0, 1, 1 / 60);
    assert.equal(back.p.deck, 0);
  } finally {
    setLayout({});
  }
});
test("factory stairs can be removed, restored and replaced without orphan tiles", () => {
  const [l] = links;
  const plan = changeFlight({}, l, false);
  assert.equal(tile(0, -2, 1, plan), "floor");
  assert.equal(tile(1, -2, 0, plan), "floor");
  assert.equal(passage({ deck: 0, x: -2, z: 2 }, plan), undefined);
  assert.deepEqual(changeFlight(plan, l, true), {});
  assert.throws(
    () => validateLayout(links.reduce((p, f) => changeFlight(p, f, false), {})),
    /unreachable/,
  );
});
