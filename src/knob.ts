import * as T from "three";
import { tapSlop } from "./touch.ts";

// Track the pointer around the projected spindle. Positive angles turn
// clockwise on screen, independent of which way the panel faces.
export function knobGesture(center:T.Vector3, camera:T.Camera, canvas:HTMLCanvasElement,
  down:PointerEvent, aimed:boolean, initial:number, min:number, max:number) {
  const rect=canvas.getBoundingClientRect();
  const origin=center.clone().project(camera);
  const startX=(aimed ? rect.width/2 : down.clientX-rect.left)-(origin.x+1)*rect.width/2;
  const startY=(aimed ? rect.height/2 : down.clientY-rect.top)-(1-origin.y)*rect.height/2;
  // Starting exactly on the spindle gives no bearing. Use a tangent
  // stroke for that grip so slow, small pointer events still accumulate.
  // A finger rolls as it lifts. Only a deliberate stroke turns the knob.
  const slop=down.pointerType==="touch" ? tapSlop : 4;
  const centered=Math.hypot(startX,startY)<7;
  let dx=0, dy=0, x=startX, y=startY, angle=initial, moved=false;
  function move(e:PointerEvent) {
    if (document.pointerLockElement===canvas) {
      dx+=e.movementX;
      dy+=e.movementY;
    } else {
      dx=e.clientX-down.clientX;
      dy=e.clientY-down.clientY;
    }
    if (!moved && Math.hypot(dx,dy)<slop) return;
    moved=true;
    const nextX=startX+dx, nextY=startY+dy;
    const delta=centered ? (nextX-x-(nextY-y))/35
      : Math.hypot(x,y)<4 || Math.hypot(nextX,nextY)<4 ? 0
      : Math.atan2(x*nextY-y*nextX,x*nextX+y*nextY);
    angle=T.MathUtils.clamp(angle+delta,min,max);
    x=nextX;
    y=nextY;
    return angle;
  }
  return {move,get moved(){return moved;},get angle(){return angle;}};
}
