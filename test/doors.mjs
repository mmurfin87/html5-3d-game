import { test } from "node:test";
import assert from "node:assert/strict";
import { CabDoors } from "../src/doors.ts";
import { Structure, homeship } from "../src/ship.ts";
import { stepDoors } from "./support/walk.mjs";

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
      const approach = () => stepDoors(doors, p, axis === "x" ? -side : 0, axis === "z" ? -side : 0, .2);
      approach();
      assert.equal(door.open, 0, door.name);
      assert.ok(doors.blocks(x,z,.2,deck));
      door.setMode("Auto");
      approach();
      assert.equal(door.open, 1);
      assert.ok(!doors.blocks(x,z,.2,deck));
      door.setMode("Manual");
      stepDoors(doors, {x,z,deck},0,0,1);
      assert.equal(door.open, 1);
      stepDoors(doors, {x:0,z:0,deck:1},0,0,1);
      assert.equal(door.open, 0);
    }
  }
});

test("the latest individual or group command wins, including after manual operation", () => {
  const doors = new CabDoors(structure);
  const p = {deck: 0, x: -3.2, z: -8};
  const door = doors.nearest(p);
  doors.lockdown();
  stepDoors(doors, p, -1, 0, 1);
  assert.equal(door.open, 0);
  assert.ok(doors.leaves.every(d => d === door || d.mode === "Manual"));
  door.press();
  stepDoors(doors, p, 0, 0, 1);
  stepDoors(doors, p, 0, 0, 1);
  assert.equal(door.open, 1);
  door.press();
  stepDoors(doors, {...p,x:door.x},0,0,1);
  assert.equal(door.open, 1);
  stepDoors(doors, p, -1, 0, 1);
  assert.equal(door.open, 0);
  door.press();
  doors.lockdown();
  assert.equal(door.manualOpen,false);
  stepDoors(doors, p,-1,0,1);
  assert.equal(door.open, 0);
  doors.setAuto(true);
  stepDoors(doors, p,-1,0,1);
  assert.equal(door.open, 1);
  doors.setAuto(false);
  stepDoors(doors, p,-1,0,1);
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
      stepDoors(doors, away,0,0,1/60);
    };
    for(let i=0;i<20;i++) approach();
    assert.equal(door.open,1);
    door.setMode("Manual");
    door.press();
    stepDoors(doors, away,0,0,2);
    assert.equal(door.open,1);
    door.press();
    for(let i=0;i<60;i++) approach();
    assert.equal(door.open,0,door.name);
  }
});

test("a cockpit door stops a Skitter strike from either side once it slides across",()=>{
  const doors = new CabDoors(structure);
  const door = doors.leaves.find(d=>d.name==="Cockpit");
  const a = {x:0,z:-7.31}, b = {x:0,z:-7.77};
  door.setMode("Manual");
  door.press();
  stepDoors(doors, {deck:1,x:0,z:0},0,0,1);
  assert.ok(!doors.blocksSkitter(a,b,.12));
  door.press();
  assert.ok(!doors.blocksSkitter(a,b,.12));
  stepDoors(doors, {deck:1,x:0,z:0},0,0,.15);
  assert.ok(door.open>0 && doors.blocksSkitter(a,b,.12) && doors.blocksSkitter(b,a,.12));
});

test("lockdown clears open commands and proximity holds, then closes as thresholds clear",()=>{
  const doors=new CabDoors(structure);
  const [occupied,manual,automatic]=doors.leaves;
  manual.setMode("Manual");
  manual.press();
  automatic.hold=.32;
  occupied.open=manual.open=automatic.open=1;
  doors.lockdown();
  assert.ok(doors.leaves.every(d=>d.mode==="Manual" && !d.manualOpen && !d.hold));
  stepDoors(doors, occupied,0,0,1);
  assert.equal(occupied.open,1);
  assert.equal(manual.open,0);
  assert.equal(automatic.open,0);
  stepDoors(doors, {x:0,z:0,deck:1},0,0,1);
  assert.ok(doors.leaves.every(d=>d.open===0));
  manual.press();
  stepDoors(doors, {x:0,z:0,deck:1},0,0,1);
  assert.equal(manual.open,1);
});

test("a press always opens a shut door", () => {
  const doors = new CabDoors(structure), away = {deck:1,x:0,z:0};
  for (const door of doors.leaves) {
    // Automatic: open long enough to walk through, then shut.
    door.press();
    stepDoors(doors, away,0,0,1);
    assert.equal(door.open,1,door.name);
    stepDoors(doors, away,0,0,2.5);
    stepDoors(doors, away,0,0,1);
    assert.equal(door.open,0,door.name);
    // Locked by the crew: the same, without lifting the lock. Anything can
    // follow while it stands open.
    Object.assign(door,{mode:"Manual",secured:"Auto"});
    door.press();
    stepDoors(doors, away,0,0,1);
    assert.equal(door.open,1);
    const through = () => doors.blocksSkitter({x:door.x-.5,z:door.z-.5},{x:door.x+.5,z:door.z+.5},.1,door.deck);
    assert.ok(!through());
    stepDoors(doors, away,0,0,2.5);
    stepDoors(doors, away,0,0,1);
    assert.ok(through());
    assert.equal(door.open,0);
    assert.equal(door.secured,"Auto");
  }
  // Off: open until pressed again.
  doors.setAuto(false);
  assert.ok(doors.leaves.every(d=>d.mode==="Manual" && !d.secured && !d.manualOpen));
  doors.leaves[0].press();
  stepDoors(doors, away,0,0,60);
  assert.equal(doors.leaves[0].open,1);
  doors.leaves[0].press();
  stepDoors(doors, away,0,0,1);
  assert.equal(doors.leaves[0].open,0);
});

test("the door the player faces wins over a nearer one beside them", () => {
  const doors = new CabDoors(structure), p = {deck:0,x:0,z:-8.3};
  assert.equal(doors.nearest(p).name,"Patio");
  assert.equal(doors.nearest(p,{x:0,z:1}).name,"Cockpit");
  assert.equal(doors.nearest(p,{x:1,z:0}).name,"Patio");
  for (const x of [-.3,0,.2]) for (const z of [-8.5,-8.2,-7.9]) {
    assert.equal(doors.nearest({deck:0,x,z},{x:.2,z:1}).name,"Cockpit",x+","+z);
    assert.equal(doors.nearest({deck:0,x,z},{x:1,z:.2}).name,"Patio",x+","+z);
  }
});
