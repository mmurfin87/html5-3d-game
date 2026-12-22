import test from "node:test";
import assert from "node:assert/strict";
import { advanceRooms, breathDensity, envelope, exchange, roomAt, temperatures, zeros } from "../src/thermal.ts";
import { CabDoors } from "../src/doors.ts";
import { faces, wallKey } from "../src/walls.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

function roomTest({doors=new CabDoors(structure), outside=-20, sun=0, motor=0, plan={}, seconds=10}={}) {
  const t=temperatures(), frost=zeros(), hull=envelope(plan);
  for(let i=0;i<seconds*60;i++) advanceRooms(t,frost,hull,doors,1/60,outside,sun,20,motor);
  return {t,frost};
}
test("zone boundaries keep the patio, aisle and road outside",()=>{
  for(const [deck,x,z,room] of [[0,-1,-8,"Cab"],[0,2,-8,undefined],[-1,0,-9,"Engineering"],
    [-1,0,1,undefined],[0,0,0,"Storage"],[1,1,3,"Habitat"],[2,0,0,"Greenhouse"],[-2,0,0,undefined]])
    assert.equal(roomAt({deck,x,z}),room);
});
test("adjacent rooms exchange equal and opposite heat",()=>{
  const flow=zeros();
  exchange(flow,temperatures(),"Habitat","Greenhouse",.3);
  assert.ok(flow.Habitat<0);
  assert.equal(flow.Habitat,-flow.Greenhouse);
});
test("wind through a cab door cools the cab, machinery warms Engineering",()=>{
  const doors=new CabDoors(structure), closed=roomTest().t;
  doors.leaves[0].open=1;
  const open=roomTest({doors}).t;
  assert.ok(open.Cab<closed.Cab);
  assert.ok(closed.Habitat>closed.Greenhouse);
  assert.ok(roomTest({motor:40}).t.Engineering>closed.Engineering);
});
test("glass responds to sunlight, editable wall area, gradual ice buildup and thaw",()=>{
  const cold=roomTest(), early=roomTest({seconds:1});
  assert.ok(cold.frost.Cab>early.frost.Cab && early.frost.Cab>0);
  assert.ok(roomTest({sun:900}).t.Greenhouse>cold.t.Greenhouse);
  const plan = Object.fromEntries(faces.filter(f=>f.deck===1).map(f=>[wallKey(f),"window,window,window"]));
  assert.ok(roomTest({plan}).t.Habitat<cold.t.Habitat);
  const before=cold.frost.Cab;
  advanceRooms(cold.t,cold.frost,envelope(structure.plan),new CabDoors(structure),.1,20,800,0,0);
  assert.ok(cold.frost.Cab<before && cold.frost.Cab>0);
  assert.equal(breathDensity(7),0);
  assert.ok(breathDensity(0)>0 && breathDensity(-10)===1);
});
