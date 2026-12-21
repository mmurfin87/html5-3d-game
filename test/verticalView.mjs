import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {mappedView,roundWheels,heightFactor} from "../src/verticalView.ts";
import {verticalScale,horizontalScale} from "../src/worldScale.ts";

test("mapped cameras give a metre of height the same size as a metre of width",()=>{
  const camera=new T.PerspectiveCamera(44,1,.06,1000);
  camera.updateMatrixWorld();
  mappedView(camera);
  const p=new T.Vector3(horizontalScale,verticalScale,-30).project(camera);
  assert.ok(Math.abs(p.x-p.y)<1e-10);
  for(const angle of [0,.4,1.4,Math.PI/2]){
    camera.rotation.set(angle,.75,.13,"YXZ");
    camera.updateMatrixWorld();
    mappedView(camera);
    const target=camera.getWorldDirection(new T.Vector3()).multiplyScalar(50);
    const ndc=target.clone().project(camera);
    assert.ok(Math.hypot(ndc.x,ndc.y)<1e-10);
    assert.ok(ndc.unproject(camera).distanceTo(target)<1e-9);
  }
});

test("wheel correction keeps a round rolling profile and fixed contact height",()=>{
  const wheel=new T.Group(),body=new T.Group();
  body.add(wheel);
  wheel.position.set(2,-.28,3);
  roundWheels([wheel],.61,.74);
  for(const rotation of [0,.55,1.9]){
    wheel.rotation.x=rotation;
    const p=wheel.localToWorld(new T.Vector3(0,.61,0));
    const hub=wheel.getWorldPosition(new T.Vector3());
    assert.ok(Math.abs(Math.hypot((p.y-hub.y)*heightFactor,p.z-hub.z)-.74)<1e-10);
    assert.ok(Math.abs(hub.y-.74/heightFactor+.89)<1e-10);
  }
});
