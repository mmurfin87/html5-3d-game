import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Walker,
  open,
  passage,
  Structure,
  tile,
  links,
  stairKey,
  homeship,
} from "../src/ship.ts";
import {
  proposed,
  allLevels,
  changeFlight,
  validateLayout,
  cycleStair,
  rotateStair,
} from "../src/layout.ts";
import { capture, decode } from "./support/oldSaves.mjs";
import { Journey } from "../src/power.ts";
import { Weather } from "../src/weather.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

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
  structure.install(plan);
  try {
    const w = new Walker({ deck: 0, x: -1, z: 1 }, new Vehicle(structure));
    for (let i = 0; i < 41; i++) stepAlone(w, 0, -1, 1 / 60);
    assert.ok(w.route);
    const data = JSON.stringify(
      capture(new Journey(structure, new Clock()), w, new Weather(), settings),
    );
    structure.install({});
    const save = decode(data);
    structure.install(save.layout);
    const back = new Walker(save.player, new Vehicle(structure));
    back.route = save.route;
    for (let i = 0; i < 42; i++) stepAlone(back, 0, -1, 1 / 60);
    assert.equal(back.p.deck, 2);
    for (let i = 0; i < 84; i++) stepAlone(back, 0, 1, 1 / 60);
    assert.equal(back.p.deck, 0);
  } finally {
    structure.install({});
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

test("repeat taps cycle Habitat connections in place and restore the original plan", () => {
  const first = cycleStair({}, 1, -1, 0);
  const down = cycleStair(first.plan, 1, -1, 0);
  const through = cycleStair(down.plan, 1, -1, 0);
  assert.deepEqual(first.flight, proposed(1, -1, 0, "up"));
  assert.deepEqual(down.flight, proposed(1, -1, 0, "down"));
  assert.deepEqual(through.flight, proposed(1, -1, 0, "through"));
  const all = cycleStair(through.plan, 1, -1, 0);
  assert.equal(all.mode, "all");
  assert.deepEqual(all.plan, allLevels({}, 1, -1, 0));
  assert.deepEqual(cycleStair(all.plan, 1, -1, 0), first);
  for (const edit of [first, down, through]) validateLayout(edit.plan);
});
test("outer decks switch between adjacent, express and all levels", () => {
  for (const deck of [0, 2]) {
    const z = 1 - deck;
    const first = cycleStair({}, deck, -1, z);
    const second = cycleStair(first.plan, deck, -1, z);
    assert.equal(second.flight.to - second.flight.from, 2);
    const all = cycleStair(second.plan, deck, -1, z);
    assert.equal(all.mode, "all");
    validateLayout(all.plan);
    assert.deepEqual(cycleStair(all.plan, deck, -1, z), first);
    validateLayout(second.plan);
  }
});
test("placed platforms rule out treads but allow matching landings", () => {
  const base = { "2,-1,0": "platform", "1,-1,0": "platform" };
  const only = cycleStair(base, 1, -1, 0);
  assert.equal(only.mode, "all");
  assert.throws(() => cycleStair(only.plan, 1, -1, 0), /platform/);
  assert.deepEqual(only.plan, allLevels(base, 1, -1, 0));
  const down = cycleStair({ "2,-1,0": "platform" }, 1, -1, 0);
  assert.equal(down.mode, "down");
  assert.equal(cycleStair(down.plan, 1, -1, 0).mode, "all");
});
test("blocked options are skipped without deleting stairs or furnishings", () => {
  const base = { "2,-1,0": "locker", "2,-1,-2": "locker" };
  const down = cycleStair(base, 1, -1, 0);
  const before = { ...down.plan };
  assert.equal(down.flight.from, 0);
  assert.throws(() => cycleStair(down.plan, 1, -1, 0), /locker/);
  assert.deepEqual(down.plan, before);
  assert.equal(down.plan["2,-1,0"], "locker");
  assert.throws(() => cycleStair(down.plan, 1, -1, -1), /tread/);
});

test("Habitat connectivity errors use the numbered editor grid", () => {
  assert.throws(() => validateLayout({ "1,3,6": "wall", "1,4,7": "wall" }), {
    message: "Level 2 · Habitat · column 9, row 15 · This area is unreachable.",
    cell: { deck: 1, x: 3, z: 7 },
  });
});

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

test("one staircase from any deck connects all decks with a walkable Habitat stop", () => {
  const empty = links.reduce((p, l) => changeFlight(p, l, false), {});
  const plan = allLevels(empty, 1, -1, 0);
  validateLayout(plan);
  assert.deepEqual(plan, allLevels(empty, 0, -1, 2));
  assert.deepEqual(plan, allLevels(empty, 2, -1, -2));
  structure.install(plan);
  try {
    const w = new Walker({ deck: 0, x: -1, z: 2 }, new Vehicle(structure));
    const hold = (x, z, n) => {
      for (let i = 0; i < n; i++) stepAlone(w, x, z, 1 / 60);
    };
    hold(0, -1, 42);
    assert.equal(w.p.deck, 1);
    assert.ok(!w.route);
    hold(1, 0, 21);
    assert.ok(Math.abs(w.p.x) < 0.1);
    hold(-1, 0, 21);
    hold(0, -1, 42);
    assert.equal(w.p.deck, 2);
    hold(0, 1, 84);
    assert.equal(w.p.deck, 0);
    hold(0, -1, 84);
    assert.equal(w.p.deck, 2);
    for (const dir of [-1, 1]) {
      const mid = new Walker({ deck: 1, x: -1, z: 0 }, new Vehicle(structure));
      stepAlone(mid, 0, dir, 1 / 60);
      const save = decode(
        JSON.stringify(capture(new Journey(structure, new Clock()), mid, new Weather(), settings)),
      );
      assert.equal(save.route.end.deck, 1 - dir);
    }
  } finally {
    structure.install({});
  }
});
test("shared landing requires a side exit and failed placement leaves the plan intact", () => {
  const blocked = { "1,-1,4": "wall", "1,1,4": "wall" };
  const before = { ...blocked };
  assert.throws(() => allLevels(blocked, 1, 0, 4), /exit/);
  assert.deepEqual(blocked, before);
});

test("shared platform opens to both flights and guards their far ends", async () => {
  const { deck } = await import("../src/model.ts");
  const { Matrix4 } = await import("three");
  structure.install(allLevels({}, 1, -1, 0));
  try {
    const ends = [];
    const matrix = new Matrix4();
    deck(1, structure.plan).traverse(mesh => {
      if (!mesh.isInstancedMesh) return;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        const e = matrix.elements;
        if (e[12] === -1 && Math.abs(e[13] - 0.58) < 0.001 &&
            Math.abs(e[0] - 0.85) < 0.001)
          ends.push(Number(e[14].toFixed(2)));
      }
    });
    assert.deepEqual(ends.sort((a,b) => a-b), [-1.46, 1.46]);
  } finally {
    structure.install({});
  }
});

test("a fixed tread rotates both platforms and four turns restore the original save keys", () => {
  const original = cycleStair({}, 0, 0, 3).plan;
  let plan = original;
  for (const [dx, dz] of [[1,0], [0,1], [-1,0], [0,-1]]) {
    plan = rotateStair(plan, 0, 0, 3);
    validateLayout(plan);
    assert.equal(tile(0, 0, 3, plan), "stairs");
    assert.equal(tile(0, -dx, 3-dz, plan), "landing");
    assert.equal(tile(1, dx, 3+dz, plan), "landing");
  }
  assert.deepEqual(plan, original);
  const blocked = { ...original, "1,1,3": "locker" };
  assert.throws(() => rotateStair(blocked, 0, 0, 3), /Clear locker/);
  assert.deepEqual(blocked, { ...original, "1,1,3": "locker" });
  assert.throws(() => validateLayout({ "stair,0,1,-1,3,Q": "add" }), /Invalid staircase/);
});

test("rotating a shared platform carries both flights and supports sideways climbs across saves", () => {
  const plan = rotateStair(allLevels({}, 1, 0, 0), 1, 0, 0);
  assert.deepEqual(plan, allLevels({}, 1, 0, 0, "E"));
  validateLayout(plan);
  structure.install(plan);
  try {
    const w = new Walker({ deck: 1, x: 0, z: 0 }, new Vehicle(structure));
    for (let i = 0; i < 20; i++) stepAlone(w, 1, 0, 1/60);
    assert.ok(w.route);
    const save = decode(JSON.stringify(capture(new Journey(structure, new Clock()), w, new Weather(), settings)));
    structure.install(save.layout);
    const back = new Walker(save.player, new Vehicle(structure));
    back.route = save.route;
    for (let i = 0; i < 30; i++) stepAlone(back, 1, 0, 1/60);
    assert.equal(back.p.deck, 2);
    for (let i = 0; i < 110; i++) stepAlone(back, -1, 0, 1/60);
    assert.equal(back.p.deck, 0);
  } finally {
    structure.install({});
  }
});
