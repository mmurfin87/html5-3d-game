import test from "node:test";
import assert from "node:assert/strict";
import {hullOf} from "../src/hull.ts";
import {horde} from "../src/horde.ts";
import {CabDoors} from "../src/doors.ts";
import {definitions} from "../src/definitions.ts";
import {elevation} from "../src/model.ts";
import {Structure, homeship, camperVan, semiLayout, bareChassis, tile} from "../src/ship.ts";
import { people } from "./support/people.mjs";

const plan = (layout) => new Structure(layout).plan;
const home = hullOf(plan(homeship()));
const reached = (hull, from) => hull.distances(from).filter(isFinite).length;

test("the homeship's hull is one connected surface with every outside door", () => {
  assert.equal(reached(home, home.panels[0]), home.panels.length);
  // The cockpit door is the only one between two rooms.
  assert.deepEqual(home.doors.map(d => d.door).sort(),
    definitions.homeship.doors.filter(d => !d.to).map(d => d.name).sort());
  // All four sides, the cab roof and the greenhouse roof.
  for (const [p, up] of [[{x: 4.7, y: 3, z: 2}, 0], [{x: -4.7, y: 5, z: 2}, 0], [{x: 1, y: 3, z: 7.7}, 0],
    [{x: 1, y: 3, z: -7.7}, 0], [{x: -2, y: 1.8, z: -9}, 1], [{x: 3, y: 6, z: 0}, .9], [{x: 0, y: 7.1, z: 0}, 1]]) {
    const panel = home.nearest(p);
    assert.ok(panel.at.distanceTo(p) < .8, JSON.stringify(p));
    assert.ok(Math.abs(panel.normal.y - up) < .06);
  }
});

test("panels rest clear of the hull, and links run both ways", () => {
  for (const p of home.panels) {
    assert.ok(home.clear(p.at, p.at), p.id);
    for (const {to, via, length} of p.links) {
      assert.ok(to.links.some(l => l.to === p));
      assert.ok(length < 3);
      if (via) assert.ok(home.clear(via, via), p.id + " to " + to.id);
    }
  }
});

test("the rear landing and solar wings block the wall, with gaps around the wings", () => {
  const crossing = home.panels.flatMap(p => p.links.filter(l => p.deck === 1 && l.to.deck === 2).map(() => p));
  const at = (nx, nz) => new Set(crossing.filter(p => p.normal.x === nx && p.normal.z === nz).map(p => nx ? p.z : p.x));
  assert.equal(at(0, 1).size, 0);
  assert.ok(at(0, -1).size >= 7);
  for (const side of [-1, 1]) assert.deepEqual([...at(side, 0)].sort((a, b) => a - b), [-6, 7]);
});

test("every vehicle has a hull, which follows changes to its layout", () => {
  for (const layout of [camperVan(), semiLayout(), bareChassis()]) {
    const hull = hullOf(plan(layout));
    assert.ok(hull.panels.length > 20 && hull.doors.length >= 2);
    assert.equal(reached(hull, hull.panels[0]), hull.panels.length);
  }
  const room = bareChassis();
  for (let z = -7; z <= 0; z++) for (let x = -2; x <= 2; x++) if (x || z > -7) room["0," + x + "," + z] = "room";
  const small = hullOf(plan(room));
  room["0,3,-3"] = "room";
  const wide = hullOf(plan(room));
  // One more cell sticks out: three sides and a top, less the wall it covers.
  assert.equal(wide.panels.length - small.panels.length, 3 * 2 + 1 - 2);
  assert.ok(wide.panels.some(p => p.x === 3 && p.normal.x === 1));
});

test("open air is clear to leap through, and floors and walls are not", () => {
  const from = {x: 3, y: 6.1, z: 0};
  assert.ok(home.clear(from, {x: 1, y: elevation(3) + .5, z: 0}));
  assert.ok(!home.clear(from, {x: -3, y: 6.1, z: 0}), "through the roof");
  assert.ok(!home.clear({x: 4.72, y: .5, z: 1}, {x: 7, y: -1.4, z: 1}), "through a gangway");
  assert.ok(home.clear({x: 4.72, y: 1.3, z: 1}, {x: 7, y: -1.4, z: 1}), "over its edge");
  assert.notEqual(tile(0, 5, 1, plan(homeship())), "void");
});

test("skitters shut out roam every side, turn smoothly, and reach people anywhere outside", () => {
  const random = Math.random;
  let seed = 11;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  try {
    const structure = new Structure(homeship());
    function swarm(target, seconds, each, luck = 13) {
      seed = luck;
      const doors = new CabDoors(structure);
      doors.setAuto(false);
      const h = horde(structure, [-4, 0, 4].flatMap(z => [-6, 6].map(x => ({x, z, heading: 0, count: 1, skitter: true}))));
      const all = [...h.voices];
      for (let i = 0; i < seconds * 60; i++) {
        h.step(1 / 60, 0, false, undefined, undefined, undefined, people(undefined, target), 0, doors);
        if (all.map(each).every(Boolean)) return true;
      }
    }
    const faces = new Set(), last = new Map();
    swarm({deck: 0, x: 0, z: 0, guarded: true}, 45, a => {
      if (!a.search) return void last.delete(a);
      const {normal, deck} = a.search.panel, old = last.get(a);
      faces.add(normal.y > .5 ? "top" : normal.toArray().join());
      faces.add(deck);
      if (old) {
        assert.ok(a.pose.angleTo(old.pose) < .2);
        // A tick at a full rush, while also sidling away from the others.
        assert.ok(Math.hypot(a.x - old.x, a.y - old.y, a.z - old.z) < (6.8 + 2.4) / 60 + 1e-6);
      }
      last.set(a, {x: a.x, y: a.y, z: a.z, pose: a.pose.clone()});
    });
    // Four sides and the tops, on every walled deck.
    assert.ok(faces.size >= 5 + 3, [...faces].join(" "));
    for (const target of [{deck: 3, x: 0, z: 1}, {deck: 2, x: 3, z: 8}, {deck: -1, x: 7, z: 1.4}, {deck: 0, x: 2, z: -9}, {deck: -1, x: 2, z: 7}]) {
      // Now and then one is still waiting behind the others when the time is up.
      const reached = (luck) => {
        const caught = new Set();
        return swarm(target, 60, a => {
          if (a.attacking) caught.add(a);
          assert.ok(!a.attacking || a.deck === target.deck);
          return caught.has(a);
        }, luck);
      };
      assert.ok([13, 14, 15].some(reached), JSON.stringify(target));
    }
  } finally {
    Math.random = random;
  }
});
