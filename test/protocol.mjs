import test from "node:test";
import assert from "node:assert/strict";
import { amend, compare, readCommand } from "../src/protocol.ts";
import { homeship } from "../src/ship.ts";

const copy = (v) => JSON.parse(JSON.stringify(v));

test("changes sent as JSON turn one state into the next", () => {
  const states = [
    { a: 1, b: { c: [1, 2, { d: 3 }], e: null }, f: "x" },
    { a: 1, b: { c: [1, 5, { d: 4 }], e: null }, f: "x" },
    { a: 2, b: { c: [1, 5], e: { g: [] } } },
    { b: { c: {}, e: { g: [0] } }, f: false, h: [[1], [2]] },
    { b: { c: [], e: null }, f: 0, h: [[1], [3]] },
    [],
    7,
  ];
  for (const from of states) for (const to of states) {
    const change = compare(from, to);
    assert.deepEqual(amend(copy(from), change && copy(change)), to);
    if (from === to) assert.equal(change, undefined);
  }
  assert.deepEqual(compare(states[0], states[1]), [0, { b: [0, { c: [0, { 1: [1, 5], 2: [0, { d: [1, 4] }] }] }] }], "only what changed");
});

test("commands from another machine are read with only the parts they should have", () => {
  for (const command of [
    { do: "move", x: 1, z: -.5, held: false, run: true, effort: 1, dig: false }, { do: "launch" }, { do: "draw" }, { do: "draw", weapon: "rifle" },
    { do: "sit", seat: "gun:1" }, { do: "layout", plan: homeship() }, { do: "climate", room: "Cab", target: 20 }, { do: "monitor", side: 1, mode: "Stay", feed: 2 },
  ]) assert.deepEqual(readCommand(copy(command)), command);
  assert.deepEqual(readCommand({ do: "launch", extra: 1 }), { do: "launch" });
  for (const bad of [null, 5, "launch", [], {}, { do: 5 }, { do: "constructor" }, { do: "__proto__" }, { do: "fly" }, { do: "move" },
    { do: "move", x: "1", z: 0, held: false, run: false, effort: 1, dig: false }, { do: "move", x: NaN, z: 0, held: false, run: false, effort: 1, dig: false },
    { do: "sit", seat: 4 }, { do: "sit", seat: "x".repeat(61) }, { do: "draw", weapon: "cannon" }, { do: "attend", to: "elsewhere" }, { do: "pace", fast: 1 },
    { do: "layout", plan: [] }, { do: "layout", plan: { "0,0,0": {} } }, { do: "layout" }, { do: "monitor", side: 2, mode: "Stay" }, { do: "tune", channel: 1.5 }])
    assert.equal(readCommand(bad), undefined, JSON.stringify(bad));
});
