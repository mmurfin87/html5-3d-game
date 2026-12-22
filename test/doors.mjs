import { test } from "node:test";
import assert from "node:assert/strict";
import { CabDoors } from "../src/doors.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

test("every exit is locally reachable and refuses approach from either side in Manual", () => {
  const doors = new CabDoors(structure);
  assert.equal(new Set(doors.leaves.map(d => d.name)).size, 12);
  for (const door of doors.leaves) {
    for (const side of [-1, 1]) {
      const {x,z,deck,axis} = door;
      const p = {x,z,deck};
      p[axis] += side * .25;
      assert.equal(doors.nearest(p), door);
      door.setMode("Manual");
      const approach = () => doors.step(p, axis === "x" ? -side : 0, axis === "z" ? -side : 0, .2);
      approach();
      assert.equal(door.open, 0, door.name);
      assert.ok(doors.blocks(x,z,.2,deck));
      door.setMode("Auto");
      approach();
      assert.equal(door.open, 1);
      assert.ok(!doors.blocks(x,z,.2,deck));
      door.setMode("Manual");
      doors.step({x,z,deck},0,0,1);
      assert.equal(door.open, 1);
      doors.step({x:0,z:0,deck:1},0,0,1);
      assert.equal(door.open, 0);
    }
  }
});

test("the latest individual or group command wins, including after manual operation", () => {
  const doors = new CabDoors(structure);
  const p = {deck: 0, x: -3.2, z: -8};
  const door = doors.nearest(p);
  doors.lockdown();
  doors.step(p, -1, 0, 1);
  assert.equal(door.open, 0);
  assert.ok(doors.leaves.every(d => d === door || d.mode === "Manual"));
  door.toggleManual();
  doors.step(p, 0, 0, 1);
  doors.step(p, 0, 0, 1);
  assert.equal(door.open, 1);
  door.toggleManual();
  doors.step({...p,x:door.x},0,0,1);
  assert.equal(door.open, 1);
  doors.step(p, -1, 0, 1);
  assert.equal(door.open, 0);
  door.toggleManual();
  doors.lockdown();
  assert.equal(door.manualOpen,false);
  doors.step(p,-1,0,1);
  assert.equal(door.open, 0);
  doors.setAll("Auto");
  doors.step(p,-1,0,1);
  assert.equal(door.open, 1);
  doors.setAll("Manual");
  doors.step(p,-1,0,1);
  assert.equal(door.open, 0);
});

test("Skitter proximity cannot reverse a manual close", () => {
  const doors = new CabDoors(structure);
  const away = {deck:1,x:0,z:0};
  for (const door of doors.leaves) {
    assert.equal(door.mode,"Auto");
    const p = {deck:door.deck,x:door.x,z:door.z};
    p[door.axis] += .17;
    const approach = () => {
      doors.sense(p,-1,-1,true);
      doors.step(away,0,0,1/60);
    };
    for(let i=0;i<20;i++) approach();
    assert.equal(door.open,1);
    door.setMode("Manual");
    door.toggleManual();
    doors.step(away,0,0,2);
    assert.equal(door.open,1);
    door.toggleManual();
    for(let i=0;i<60;i++) approach();
    assert.equal(door.open,0,door.name);
  }
});

test("a closing cockpit door immediately prevents a Skitter strike from either side",()=>{
  const doors = new CabDoors(structure);
  const door = doors.leaves.find(d=>d.name==="Cockpit");
  const a = {x:0,z:-7.31}, b = {x:0,z:-7.77};
  door.setMode("Manual");
  door.toggleManual();
  doors.step({deck:1,x:0,z:0},0,0,1);
  assert.ok(!doors.blocksSkitter(a,b,.12));
  door.toggleManual();
  assert.ok(doors.blocksSkitter(a,b,.12));
  doors.lockdown();
  assert.ok(doors.blocksSkitter(b,a,.12));
});

test("lockdown clears open commands and proximity holds, then closes as thresholds clear",()=>{
  const doors=new CabDoors(structure);
  const [occupied,manual,automatic]=doors.leaves;
  manual.setMode("Manual");
  manual.toggleManual();
  automatic.hold=.32;
  occupied.open=manual.open=automatic.open=1;
  doors.lockdown();
  assert.ok(doors.leaves.every(d=>d.mode==="Manual" && !d.manualOpen && !d.hold));
  doors.step(occupied,0,0,1);
  assert.equal(occupied.open,1);
  assert.equal(manual.open,0);
  assert.equal(automatic.open,0);
  doors.step({x:0,z:0,deck:1},0,0,1);
  assert.ok(doors.leaves.every(d=>d.open===0));
  manual.toggleManual();
  doors.step({x:0,z:0,deck:1},0,0,1);
  assert.equal(manual.open,1);
});
