import * as T from "three";
import {horizontalScale,verticalScale} from "./worldScale.ts";

// Map and vehicle geometry share the same scene. Convert vertical distances
// at the camera so the simulation, saved coordinates and clearance stay fixed.
export const heightFactor=horizontalScale/verticalScale;
const rotation=new T.Matrix4(),inverse=new T.Matrix4(),stretch=new T.Matrix4().makeScale(1,heightFactor,1);
const forward=new T.Vector3(),up=new T.Vector3(),origin=new T.Vector3();

export function mappedView(camera:T.PerspectiveCamera){
  camera.updateProjectionMatrix();
  rotation.makeRotationFromQuaternion(camera.quaternion);
  // Re-aim at the same point after stretching, including steep overhead views.
  forward.setFromMatrixColumn(rotation,2);
  up.setFromMatrixColumn(rotation,1);
  forward.y*=heightFactor;
  up.y*=heightFactor;
  inverse.lookAt(forward,origin,up).transpose();
  camera.projectionMatrix.multiply(inverse).multiply(stretch).multiply(rotation);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// Apply the correction outside the spinning axle. Keep the contact point
// fixed and leave the body, wheelbase and axle animation independent.
export function roundWheels(axles:T.Group[],radius:number,displayRadius:number){
  for(const axle of axles){
    const mount=new T.Group();
    mount.position.copy(axle.position);
    mount.position.y+=displayRadius/heightFactor-radius;
    mount.scale.set(1,displayRadius/(radius*heightFactor),displayRadius/radius);
    axle.parent!.add(mount);
    mount.add(axle);
    axle.position.set(0,0,0);
  }
}
