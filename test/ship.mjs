import { select as stationAt } from "../src/furniture.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Walker,
  switchback,
  rearPassages,
  passage,
  move,
  open,
  links,
  tile,
  destinations,
  stairsFor,
  Structure,
  homeship,
} from "../src/ship.ts";
import { straight } from "../src/staircase.ts";

test("each perimeter flight climbs and descends in its own direction", () => {
  for (const link of links) {
    const { shaft, flights: [{ start, end, direction }] } = straight(link);
    assert.equal(shaft.length, link.to - link.from);
    for (let d = link.from; d <= link.to; d++)
      for (const {x,z} of shaft) assert.equal(tile(d,x,z, structure.plan), "stairs");
    for (const [from,to,sign] of [[start,end,1],[end,start,-1]]) {
      assert.equal(tile(from.deck,from.x,from.z, structure.plan), "landing");
      const w = new Walker({...from}, new Vehicle(structure));
      for (let i=0; i<90 && w.p.deck!==to.deck; i++)
        stepAlone(w, sign*direction.x, sign*direction.z, 1/60);
      assert.equal(w.p.deck,to.deck);
      assert.ok(Math.hypot(w.p.x-to.x,w.p.z-to.z)<0.31);
    }
  }
});
test("shared stops have side exits and the middle is clear", () => {
  for (const [x,z] of [[4,-3],[-4,2]]) {
    assert.deepEqual(destinations({deck:1,x,z},stairsFor(structure.plan)),[0,2]);
    assert.equal(tile(1,x-Math.sign(x),z, structure.plan),"floor");
  }
  for (const [x,z] of [[-2,1],[2,-1],[1,-4],[1,-5]])
    for (const d of [0,1,2]) assert.equal(tile(d,x,z, structure.plan),"floor");
});
test("cab connects to both the inside aisle and the port gangway", () => {
  const interior = new Walker({ x: 0, z: 0, deck: 0 }, new Vehicle(structure));
  for (let n = 0; n < 175; n++) stepAlone(interior, 0, -1, 1 / 60);
  for (let n = 0; n < 21; n++) stepAlone(interior, -1, 0, 1 / 60);
  assert.equal(stationAt(interior.p), "solar");
  const side = new Walker({ x: -5, z: 0, deck: 0 }, new Vehicle(structure));
  for (let n = 0; n < 175; n++) stepAlone(side, -1, 0, 1 / 60);
  for (let n = 0; n < 42; n++) stepAlone(side, 0, -1, 1 / 60);
  assert.equal(stationAt(side.p), "dash");
});
test("stop and reverse halfway through express shaft", () => {
  const w = new Walker({ deck: 0, x: -1, z: -7 }, new Vehicle(structure));
  for (let i = 0; i < 46; i++) stepAlone(w, -1, 0, 1 / 60);
  const height = w.height;
  assert.ok(height > 1 && height < 2);
  stepAlone(w, 0, 0, 1 / 60);
  assert.equal(w.height, height);
  for (let i = 0; i < 48; i++) stepAlone(w, 1, 0, 1 / 60);
  assert.equal(w.height, 0);
  assert.equal(w.route, undefined);
});
for (const sign of [-1, 1])
  test("camera controls and wheel gangway on side " + sign, () => {
    const w = new Walker({ deck: 0, x: 0, z: 0 }, new Vehicle(structure));
    const hold = (x, z, n) => {
      for (let i = 0; i < n; i++) stepAlone(w, x, z, 1 / 60);
    };
    hold(sign, 0, 120);
    assert.equal(w.side, sign);
    assert.equal(w.p.z, 0);
    hold(0, 0, 1);
    hold(sign, 0, 62);
    assert.ok(Math.abs(w.p.z + 3) < 0.1);
    hold(0, 1, 55);
    assert.equal(w.p.deck, -1);
    assert.equal(w.p.x, sign * 7);
    assert.ok(Math.abs(w.p.z + 3) < 0.01);
    hold(-sign, 0, 124);
    assert.ok(Math.abs(w.p.z - 3) < 0.1);
    hold(0, -1, 45);
    assert.equal(w.p.deck, 0);
    hold(sign, 0, 62);
    hold(0, -1, 45);
    assert.equal(w.side, 0);
    assert.ok(Math.abs(w.p.x) < 3);
  });
test("all floor cells and walkways reachable from spawn", () => {
  const seen = new Set(),
    todo = [{ x: 0, z: 0, deck: 1 }];
  while (todo.length) {
    const p = todo.pop(),
      { deck, x, z } = p,
      key = [deck, x, z].join();
    if (seen.has(key) || !open(deck, x, z, structure.plan)) continue;
    seen.add(key);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      todo.push({ deck, x: x + dx, z: z + dz });
    for (const r of [...rearPassages(p), ...frontPassages(p)]) todo.push(r.end);
    const link = passage(p, structure.plan);
    if (link) todo.push(link.end);
  }
  for (let d = -2; d <= 3; d++)
    for (let x = -7; x <= 7; x++)
      for (let z = -18; z <= 8; z++)
        if (open(d, x, z, structure.plan))
          assert.ok(seen.has([d, x, z].join()), [d, x, z].join());
});
test("Habitat walls and the shaft block movement", () => {
  for (const [x, z, max] of [
    [0, 0, 4.3],
    [0, 1, 2.3],
    [3, -4, 3.3],
  ]) {
    const p = { deck: 1, x, z };
    for (let i = 0; i < 150; i++) move(p, 0.05, 0, structure.plan);
    assert.ok(Math.abs(p.x - max) < 0.051);
  }
});

test("walk from Habitat spawn to the cab via the Cockpit landing", () => {
  const w = new Walker({ x: 0, z: 0, deck: 1 }, new Vehicle(structure));
  const walk = (x, z, n) => {
    for (let i = 0; i < n; i++) stepAlone(w, x, z, 1 / 60);
  };
  walk(-1, 0, 41);
  walk(0, 1, 41);
  walk(-1, 0, 42);
  walk(0, 1, 42);
  assert.equal(w.p.deck, 0);
  assert.equal(w.p.z, 4);
  walk(0, 1, 21);
  walk(1, 0, 83);
  walk(0, -1, 290);
  walk(-1, 0, 21);
  assert.equal(stationAt(w.p), "solar");
  walk(-1, 0, 41);
  assert.equal(stationAt(w.p), "dash");
  walk(1, 0, 62);
  assert.equal(stationAt(w.p), "map");
});
import { ladderTop, ladderFoot, midpoint, frontPassages } from "../src/ship.ts";
import { stepAlone } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";

const structure = new Structure(homeship());
test("hold left from patio to road, reverse and return without remapping", () => {
  const w = new Walker({ deck: 0, x: 0, z: -8 }, new Vehicle(structure));
  const hold = (x, z, n) => {
    for (let i = 0; i < n; i++) stepAlone(w, x, z, 1 / 60);
  };
  hold(1, 0, 41);
  hold(0, -1, 72);
  assert.deepEqual(passage(w.p, structure.plan).end, midpoint);
  hold(-1, 0, 21);
  assert.ok(w.route);
  hold(1, 0, 21);
  assert.equal(w.p.deck, 0);
  hold(-1, 0, 100);
  assert.equal(w.p.deck, -2);
  hold(0, -1, 60);
  assert.ok(w.p.z < -12);
  hold(0, 1, 60);
  hold(1, 0, 105);
  assert.equal(w.p.deck, 0);
  assert.ok(w.p.x > 2);
  assert.equal(w.offboard, false);
  hold(0, 1, 60);
  assert.equal(tile(0, Math.round(w.p.x), Math.round(w.p.z), structure.plan), "patio");
});

test("service landing stays connected to patio and both rooms during travel", () => {
  const w = new Walker({ ...ladderTop }, new Vehicle(structure));
  const hold = (x, z, n) => {
    for (let i = 0; i < n; i++) {
      stepAlone(w, x, z, 1 / 60, false);
      assert.equal(w.offboard, false);
    }
  };
  hold(-1, 0, 100);
  assert.equal(w.p.deck, -1);
  assert.equal(frontPassages(w.p).length, 2);
  hold(0, 1, 42);
  for (const side of [-1, 1]) {
    hold(side, 0, 47);
    assert.equal(Math.round(w.p.x), side * 2);
    hold(-side, 0, 47);
  }
  hold(0, 1, 350);
  assert.equal(Math.round(w.p.z), 7);
  hold(0, -1, 400);
  assert.equal(Math.round(w.p.z), -11);
  hold(1, 0, 46);
  assert.equal(w.p.deck, 0);
  assert.equal(w.route, undefined);
});

test("each front flight has one slope between level landing halves", () => {
  for (const [start, end] of [
    [ladderFoot, midpoint],
    [midpoint, ladderTop],
  ]) {
    assert.equal(end.x - start.x, 2);
    const w = new Walker({ ...start }, new Vehicle(structure));
    for (let i = 0; i < 41; i++) {
      stepAlone(w, 1, 0, 1 / 60);
      const expected =
        start.deck + Math.max(0, Math.min(1, w.p.x - start.x - 0.5));
      assert.ok(Math.abs(w.height - expected) < 1e-8);
    }
    assert.equal(w.p.deck, end.deck);
  }
});

test("only the ridge and the two lower gangway levels remain", () => {
  for (let z = -7; z <= 7; z++) {
    for (const side of [-1, 1]) {
      assert.equal(tile(-1, side * 7, z, structure.plan), "walk");
      assert.equal(tile(0, side * 5, z, structure.plan), "walk");
      for (const d of [1, 2]) {
        assert.equal(tile(d, side * 5, z, structure.plan), "void");
        assert.ok(["floor","stairs","landing",...(d === 1 && z >= 6 ? ["bedS","foot"] : [])].includes(tile(d, side * 4, z, structure.plan)));
      }
    }
    for (let x = -5; x <= 5; x++) assert.equal(open(3, x, z, structure.plan), x === 0);
  }
});

test("rear gangway spans the greenhouse and each flight has one tread between landings", () => {
  for (let x = -4; x <= 4; x++) assert.ok(open(2, x, 8, structure.plan));
  for (let i = 1; i <= 3; i++) {
    const a = switchback[i - 1], b = switchback[i];
    assert.equal(Math.hypot(a.x - b.x, a.z - b.z), 2);
    assert.ok(Math.abs(b.deck - a.deck - 1 / 3) < 1e-9);
    for (const d of [a.deck, b.deck])
      assert.ok(!open(d, (a.x + b.x) / 2, (a.z + b.z) / 2, structure.plan));
    const w = new Walker({ ...a }, new Vehicle(structure));
    const dx = (b.x - a.x) / 2, dz = (b.z - a.z) / 2;
    for (let n = 0; n < 20; n++) stepAlone(w, dx, dz, 1 / 60);
    const h = w.height;
    assert.ok(h > a.deck && h < b.deck);
    stepAlone(w, 0, 0, 1 / 60);
    assert.equal(w.height, h);
    for (let n = 0; n < 21; n++) stepAlone(w, -dx, -dz, 1 / 60);
    assert.equal(w.p.deck, a.deck);
  }
});

test("walk from greenhouse to ridge and back with held turn inputs", () => {
  const w = new Walker({ deck: 2, x: 0, z: 5 }, new Vehicle(structure));
  function hold(x, z, frames = 55) {
    for (let n = 0; n < frames; n++) stepAlone(w, x, z, 1 / 60);
  }
  hold(0, 1, 63);
  hold(-1, 0, 41);
  hold(0, 1);
  assert.equal(w.p.deck, switchback[1].deck);
  assert.ok(Math.abs(w.p.x - switchback[1].x) <= 0.3);
  assert.ok(Math.abs(w.p.z - switchback[1].z) <= 0.3);
  hold(1, 0);
  assert.equal(w.p.deck, switchback[2].deck);
  assert.ok(Math.abs(w.p.x - switchback[2].x) <= 0.3);
  assert.ok(Math.abs(w.p.z - switchback[2].z) <= 0.3);
  hold(0, -1, 90);
  assert.equal(w.p.deck, 3);
  assert.ok(w.p.z < 6);
  hold(0, 1, 110);
  hold(-1, 0);
  hold(0, -1);
  assert.equal(w.p.deck, 2);
  hold(1, 0, 41);
  hold(0, -1);
  assert.ok(w.p.z < 6);
});

test("enter off-center, sidestep across each flight and stop at both rails", () => {
  for (const [start, dx, dz, axis, side] of [
    [switchback[0], 0, 1, "x", 1],
    [switchback[1], 1, 0, "z", 1],
    [switchback[2], 0, -1, "x", 1],
    [{ deck: 0, x: -4, z: 4 }, 0, -1, "x", 1],
    [{ deck: 0, x: 5, z: 3 }, 0, 1, "z", -1],
    [ladderTop, -1, 0, "z", 1],
    [ladderFoot, 1, 0, "z", 1],
  ]) {
    const w = new Walker({ ...start, [axis]: start[axis] + 0.2 }, new Vehicle(structure));
    const hold = (x, z, n) => {
      for (let i = 0; i < n; i++) stepAlone(w, x, z, 1 / 60);
    };
    hold(dx, dz, 21);
    assert.ok(w.route);
    assert.equal(w.p[axis], start[axis] + 0.2);
    const height = w.height;
    for (const sign of [-1, 1]) {
      hold(Math.abs(dz) * side * sign, Math.abs(dx) * sign, 20);
      const offset = (w.p[axis] - start[axis]) * sign;
      assert.ok(offset > 0.28 && offset <= 0.3);
      assert.ok(Math.abs(w.height - height) < 1e-10);
    }
  }
});

test("enter beside either post and turn before reaching the platform center", () => {
  for (const x of [-2.49, -1.51]) {
    const w = new Walker({ deck: 2, x, z: 8 }, new Vehicle(structure));
    for (let i = 0; i < 40; i++) stepAlone(w, 0, 1, 1 / 60);
    assert.equal(w.p.deck, switchback[1].deck);
    assert.ok(w.p.z < 10);
    const z = w.p.z;
    for (let i = 0; i < 25; i++) stepAlone(w, 1, 0, 1 / 60);
    assert.ok(w.p.x > -1.5);
    assert.equal(w.p.z, z);
    stepAlone(w, 1, 1, 1 / 60);
    assert.ok(w.p.z > z);
  }
});

test("angled walking input climbs stairs without catching on a sideways pass", () => {
  const walker = new Walker({ deck: 0, x: -1, z: -7 }, new Vehicle(structure));
  stepAlone(walker, -0.2, 0.98, 1 / 60);
  assert.equal(walker.route, undefined);
  for (let i=0;i<8;i++) stepAlone(walker, -0.98, 0.2, 1 / 60);
  assert.ok(walker.route && walker.route.progress > 0);
});

test("the grille door opens from both sides only on the service deck", () => {
  const w = new Walker({ deck: -1, x: 0, z: -10.4 }, new Vehicle(structure));
  const door = w.doors.leaves.find(d => d.name === "Engineering");
  assert.ok(w.doors.blocks(0, door.z, 0.2, -1));
  assert.ok(!w.doors.blocks(0, door.z, 0.2, 0));
  for (const sign of [1, -1]) {
    w.p.z = door.z - sign;
    for (let i = 0; i < 21; i++) stepAlone(w, 0, sign, 1 / 60);
    stepAlone(w, 0, 0, 1);
    assert.equal(door.open, 1);
    for (let i = 0; i < 16; i++) stepAlone(w, 0, sign, 1 / 60);
    stepAlone(w, 0, 0, 1);
    assert.equal(door.open, 0);
    assert.ok((w.p.z - door.z) * sign > 0.5);
  }
});

test("the starboard gangway connects both ways to the patio with all doors closed", () => {
  const w = new Walker({deck:0, x:3, z:-8}, new Vehicle(structure));
  w.doors.setAuto(false);
  function walk(x,z,frames) {
    for (let i=0; i<frames; i++) {
      stepAlone(w, x,z,1/60);
      assert.ok(w.exposed);
    }
  }
  walk(1,0,45);
  assert.equal(w.side,1);
  assert.equal(Math.round(w.p.z),-8);
  walk(-1,0,60);
  assert.equal(Math.round(w.p.z),-5);
  walk(1,0,70);
  assert.equal(Math.round(w.p.z),-8);
  walk(0,-1,42);
  assert.equal(Math.round(w.p.x),3);
  assert.equal(w.side,0);
  assert.ok(w.doors.leaves.every(d=>d.open===0));
});

test("the sealed starboard wall blocks passage while Port Bow stays clear of the reversed express flight", () => {
  const w = new Walker({deck:0,x:4,z:-5}, new Vehicle(structure));
  const walk = (x,z,n) => { for(let i=0;i<n;i++) stepAlone(w, x,z,1/60); };
  walk(1,0,30);
  assert.ok(w.p.x <= 4.3);
  Object.assign(w.p,{x:-4,z:-8});
  walk(0,1,21);
  assert.equal(tile(0,-4,-7, structure.plan),"floor");
  walk(0,1,21);
  walk(1,0,62);
  walk(0,-1,21);
  assert.equal(tile(0,-1,-7, structure.plan),"landing");
  walk(-1,0,78);
  assert.ok(Math.abs(w.p.x+4)<0.3);
  assert.equal(w.p.deck,2);
  walk(0,1,21);
  assert.ok(w.p.z > -6.2);
});

test("side door crossings and immediate turns stay within one walking stride",()=>{
  for(const side of [-1,1]){
    const walker=new Walker({x:side*3,z:0,deck:0}, new Vehicle(structure));
    for(let i=0;i<65;i++){
      const {x,z}=stepAlone(walker, side,0,1/60);
      assert.ok(Math.hypot(x,z)<=2.9/60+1e-8);
      if(walker.side) break;
    }
    assert.equal(walker.side,side);
    stepAlone(walker, 0,0,1/60);
    for(let i=0;i<30;i++){
      const {x,z}=stepAlone(walker, side,0,1/60);
      assert.ok(Math.hypot(x,z)<=2.9/60+1e-8);
    }
    assert.ok(Math.abs(walker.p.x)>=4.7 && walker.p.z< -1);
  }
});
