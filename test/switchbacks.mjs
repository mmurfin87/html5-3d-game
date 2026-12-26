import test from "node:test";
import assert from "node:assert/strict";
import { addTurn, turnOptions, validateLayout } from "../src/layout.ts";
import { guards, turns, straight, shaftGuards } from "../src/staircase.ts";
import { frontStairs, rearStairs, links, Structure, Walker, tile, open, homeship } from "../src/ship.ts";
import { deck, elevation } from "../src/model.ts";
import { capture, decode } from "./support/oldSaves.mjs";
import { Journey } from "../src/power.ts";
import { Weather } from "../src/weather.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("all staircase types share rise units and protect only unsupported edges", () => {
  assert.deepEqual(
    links.map((l) => straight(l).flights[0].thirds),
    [3, 3, 3, 3, 6],
  );
  assert.deepEqual(
    frontStairs.flights.map((f) => f.thirds),
    [3, 3],
  );
  assert.deepEqual(
    rearStairs.flights.map((f) => f.thirds),
    [1, 1, 1],
  );
  for (const stairs of [frontStairs, rearStairs]) {
    for (const p of stairs.landings) {
      const edges = guards(stairs, p, (x, z) => tile(p.deck, x, z, structure.plan) !== "void");
      for (const edge of edges) assert.equal(open(p.deck, p.x + edge.x, p.z + edge.z, structure.plan), false);
      if (p === frontStairs.landings[1]) assert.deepEqual(edges, [{ x: 0, z: -1 }]);
      if (!Number.isInteger(p.deck)) assert.equal(edges.length, 2);
    }
  }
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
  pitch: 0,
};
function roundTrip(w) {
  const s = decode(JSON.stringify(capture(new Journey(structure, new Clock()), w, new Weather(), settings)));
  assert.deepEqual(s.player, w.p);
  assert.deepEqual(s.route, w.route ?? null);
}

for (const [d, z, path] of [
  [0, -1, "SEN"],
  [1, 1, "NES"],
]) {
  test("build, save and walk a custom turn both ways from deck " + d, () => {
    const plan = addTurn({}, { deck: d, x: -1, z }, path);
    validateLayout(plan);
    const [s] = turns(plan);
    structure.install(plan);
    try {
      for (const level of [d, d + 1]) {
        assert.ok(deck(level, structure.plan).children.length);
        for (const c of s.shaft) assert.equal(tile(level, c.x, c.z, structure.plan), "stairs");
      }
      const w = new Walker({ ...s.landings[0] }, new Vehicle(structure));
      for (const sign of [1, -1]) {
        for (const f of sign === 1 ? s.flights : [...s.flights].reverse()) {
          const { x, z } = f.direction;
          const end = sign === 1 ? f.end : f.start;
          for (let i = 0; i < 60; i++) {
            stepAlone(w, x * sign, z * sign, 1 / 60);
            if (i === 18) {
              assert.ok(w.route);
              assert.ok(elevation(w.height) > elevation(f.start.deck));
              assert.ok(elevation(w.height) < elevation(f.end.deck));
              roundTrip(w);
            }
            if (!w.route && w.p.deck === end.deck) break;
          }
          assert.equal(w.p.deck, end.deck);
          roundTrip(w);
          if (!Number.isInteger(end.deck)) assert.throws(() => validateLayout({}, w.p));
        }
      }
    } finally {
      structure.install({});
    }
  });
}

test("custom routes reject overlap, blocked upper treads and invalid imports", () => {
  const start = { deck: 0, x: -1, z: -1 };
  assert.throws(() => addTurn({}, start, "SNS"));
  assert.throws(() => addTurn({ "1,-1,0": "bedN" }, start, "SEN"), /bed/);
  for (const key of ["turn,0,-1,-1,SE", "turn,0,-1,-1,SEZ", "turn,2,-1,-1,SEN"])
    assert.throws(() => validateLayout({ [key]: "add" }));
});

test("shaft guards leave exactly the connected ends open on each level", () => {
  const express = straight(links.find(l => l.to-l.from === 2));
  for (const d of [0, 1, 2]) {
    const ends = shaftGuards(express, d)
      .filter((g) => g.edge.x)
      .map((g) => g.edge.x);
    assert.deepEqual(ends, d === 0 ? [-1] : d === 1 ? [1, -1] : [1]);
  }
  const p = { deck: 1, x: -1, z: 1 };
  assert.deepEqual(turnOptions({}, p, "NE"), ["S"]);
  const [stairs] = turns(addTurn({}, p, "NES"));
  for (const level of [1, 2]) {
    const rails = shaftGuards(stairs, level);
    assert.equal(rails.length, 11);
    assert.ok(
      !rails.some(({ c, edge }) => c.z + edge.z === 1 && c.x + edge.x === (level === 1 ? -1 : 1)),
    );
  }
});
