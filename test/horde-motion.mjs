import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { horde } from "../src/horde.ts";
import { Journey } from "../src/power.ts";
import { driveStep, junction, length, roadFrame, roadMotion, viewAt } from "../src/route.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

function fixture(j,beatty) {
  const group=horde(new Scene(), structure,[{count:2,x:38,z:-34,heading:.7}]);
  const [walker,rider]=group.voices;
  Object.assign(rider,{aboard:true,stun:1,x:1,z:-3,y:0});
  function move(amount) {
    const before=roadFrame(j,beatty);
    j.distance+=amount;
    const travel=driveStep(j,before.distance,beatty);
    // Freeze gait to isolate vehicle motion.
    group.step(0,travel,false,undefined,undefined,undefined,
      undefined,0,undefined,undefined,undefined,roadMotion(before,j,beatty));
    assert.deepEqual([rider.x,rider.z],[1,-3]);
  }
  return {walker,move};
}

test("a roadside walker stays fixed through the entire Airport Road turn",()=>{
  const j=new Journey(structure, new Clock());
  j.distance=junction-15;
  j.steering=-1;
  const {walker,move}=fixture(j,true);
  const worldPoint=()=>new Vector3(walker.x,0,walker.z).applyMatrix4(viewAt(j.distance,j.airportRoad,j).invert());
  const post=worldPoint();
  for(let i=0;i<220;i++) {
    move(.25);
    if(i===103) j.steering=0; // Align with the new airport approach before the parallel tracks.
    assert.ok(worldPoint().distanceTo(post)<1e-7);
  }
  assert.ok(j.airportRoad);
  assert.ok(Math.abs(walker.yaw-.7)>1);
});

test("lateral steering moves roadside zombies with the straight road, including in reverse",()=>{
  const j=new Journey(structure, new Clock());
  const {walker,move}=fixture(j,false);
  j.steering=1;
  move(1);
  const expected=new Vector3(38-j.lateral,0,-34+j.distance).applyAxisAngle(new Vector3(0,1,0),j.yaw);
  assert.ok(Math.hypot(walker.x-expected.x,walker.z-expected.z)<1e-8);
  assert.ok(Math.abs(walker.heading-(.7+j.yaw))<1e-8);
  move(-1);
  const reversed=new Vector3(38-j.lateral,0,-34+j.distance).applyAxisAngle(new Vector3(0,1,0),j.yaw);
  assert.ok(Math.hypot(walker.x-reversed.x,walker.z-reversed.z)<1e-8);
});

test("repeated Beatty road seams preserve nearby zombies in both directions",()=>{
  const j=new Journey(structure, new Clock());
  j.distance=length-.1;
  const {walker,move}=fixture(j,true);
  move(.2);
  assert.ok(Math.hypot(walker.x-38,walker.z+34)<.4);
  move(-.2);
  assert.ok(Math.hypot(walker.x-38,walker.z+34)<1e-7);
});
