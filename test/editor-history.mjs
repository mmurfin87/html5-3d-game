import test from "node:test";
import assert from "node:assert/strict";
import { EditorHistory } from "../src/editorHistory.ts";

test("undoing each switchback step preserves earlier furniture and redo restores the flight", () => {
  const history = new EditorHistory();
  const draft = { "1,-1,1": "bedN" };
  const start = { deck: 1, x: -1, z: 0 };
  const states = [
    { draft: {}, path: "" },
    { draft, path: "" },
    ...["", "N", "NE"].map(path => ({ draft, start, path })),
    { draft: { ...draft, "turn,1,-1,0,NES": "add" }, path: "" },
  ];
  for (let i = 1; i < states.length; i++)
    assert.ok(history.record(states[i-1], states[i]));
  for (let i = states.length-1; i > 0; i--)
    assert.deepEqual(history.move(states[i], "undo"), states[i-1]);
  for (let i = 1; i < states.length; i++)
    assert.deepEqual(history.move(states[i-1], "redo"), states[i]);
});

test("unchanged edits preserve both history stacks and real edits replace redo", () => {
  const history = new EditorHistory();
  const empty = { draft: {}, path: "" };
  const bed = { draft: { "1,-1,1": "bedN" }, path: "" };
  history.record(empty, bed);
  assert.equal(history.record(bed, structuredClone(bed)), false);
  assert.deepEqual(history.move(bed, "undo"), empty);
  history.record(empty, structuredClone(empty));
  assert.equal(history.redo.length, 1);
  history.record(empty, { ...bed, draft: { "1,-1,1": "locker" } });
  assert.equal(history.redo.length, 0);
});
