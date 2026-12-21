import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { security } from "../src/security.ts";
import { pens } from "../src/pen.ts";
import { elevation } from "../src/model.ts";

test("security monitor caches snapshots, refreshes on tuning and tracks the flock", t => {
  const nodes = new Map();
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, {style:{}, value:"2", options:[], showModal(){this.open=true;}});
    return nodes.get(id);
  }
  globalThis.document = {
    querySelector: element, getElementById: element,
    createElement: () => ({ getContext: () => ({fillRect(){}, fillText(){}}) })
  };
  t.after(() => {delete globalThis.document;});
  let pen = pens()[0];
  const monitor = security(new T.Group(), () => pen);
  const camera = new T.PerspectiveCamera();
  const refresh = () => monitor.due(camera,false);
  assert.equal(refresh(),false);
  monitor.open();
  assert.equal(refresh(),true);
  assert.equal(refresh(),false);
  for (const name of ["Rear","Greenhouse","Chicken pen"]) {
    monitor.select(1);
    assert.equal(element("feedName").textContent,name);
    assert.equal(refresh(),true);
  }
  monitor.lens.updateMatrixWorld();
  for (const {x,z} of pen.cells) {
    const point = new T.Vector3(x,elevation(pen.deck),z).project(monitor.lens);
    assert.ok(Math.abs(point.x)<1 && Math.abs(point.y)<1);
  }
  pen=undefined;
  monitor.select(0);
  assert.equal(refresh(),false);
  assert.equal(element("noSignal").hidden,false);
  monitor.select(1);
  assert.equal(element("feedName").textContent,"Front grille");
  element("#feedRate").value="0";
  element("#feedRate").onchange();
  assert.equal(refresh(),true);
  assert.equal(refresh(),true);
});
