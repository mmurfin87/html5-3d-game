import * as T from "three";
import { Parts } from "./model.ts";
import { vanOrigin } from "./vanSpace.ts";
import { roadHeight } from "./exterior.ts";

// Keep the shared cockpit and furniture in deck coordinates for input and saves.
export const vanOffset = new T.Vector3(vanOrigin.x, roadHeight + vanOrigin.height, vanOrigin.z);

export function camper() {
  const lower = new Parts(), upper = new Parts(), top = new Parts();
  const teal = 0x258780, ivory = 0xffefd1, black = 0x192934, orange = 0xff9a45;
  const x = -1.5;
  lower.box(x,-.19,-5.65,4.08,.35,8.3,teal);
  lower.box(x,-.37,-5.65,3.86,.16,8.42,black);
  // Short nose, radiator, running lights and bumper.
  lower.box(x,.03,-9.84,4,.65,.67,teal);
  lower.box(x,.39,-9.84,3.96,.09,.69,ivory);
  lower.box(x,-.29,-10.2,4.13,.17,.27,black);
  for (let j=0;j<4;j++) lower.box(x,j*.08,-10.19,2.2,.048,.06,black);
  const lights = new T.Group();
  const wheels:T.Group[] = [];
  const tire = new T.CylinderGeometry(1,1,1,32);
  for (const s of [-1,1]) {
    const side = x+s*2.03;
    const beam = new T.SpotLight(0xffebc0,130,24,.48,.6,1.5);
    beam.position.set(x+s*1.53,.14,-10.28);
    beam.target.position.set(x+s*1.53,-.9,-20);
    lights.add(beam,beam.target);
    lower.box(x+s*1.53,.14,-10.19,.66,.29,.08,0xfff8bd);
    lower.box(x+s*1.85,.14,-10.2,.11,.3,.1,orange);
    for (const z of [-9.25,-2.85]) {
      const parts = new Parts();
      for (const [offset,r,w,color] of [[0,.61,.4,0x22232a],[.21,.37,.05,ivory],[.25,.21,.06,black],[.29,.1,.04,teal]]) {
        parts.box(s*offset,0,0,r,w,r,color,Math.PI/2,tire);
      }
      const wheel = parts.finish();
      wheel.position.set(side-s*.12,-.28,z);
      wheels.push(wheel);
    }
    // Leave the sliding door bay open between the wheel arch and living space.
    for (const [z,length] of [[-9,1],[-4.5,6]]) {
      upper.box(side,.34,z,.1,.73,length,teal);
      upper.box(side,.73,z,.12,.09,length,orange);
    }
    for (const [reach,y] of [[.12,-.21],[.34,-.5]]) {
      lower.box(side+s*reach,y,-8,.27,.09,.97,black);
      lower.box(side+s*reach,y+.05,-8,.24,.02,.91,orange);
    }
    upper.box(side,1.63,-5.5,.11,.26,8,ivory);
    for (const z of [-7.5,-5.5]) upper.box(side+s*.065,.34,z,.025,.72,.035,black);
    upper.box(side+s*.09,.53,-7.27,.07,.07,.32,ivory);
    upper.box(side+s*.15,.91,-9.22,.27,.32,.18,black);
    for (const z of [-9.45,-7.5,-5.5,-3.45,-1.55])
      upper.box(side,1.13,z,.13,.8,.15,ivory);
    for (const z of [-6.5,-4.5,-2.5]) {
      upper.box(side,1.14,z,.1,.8,1.87,black);
      upper.box(side+s*.05,1.15,z,.05,.64,1.71,0x41778a);
      upper.box(side+s*.08,1.38,z,.03,.05,1.67,0x92caca);
    }
    upper.box(x+s, .86,-1.51,1.98,1.78,.1,teal);
    upper.box(x+s,1.19,-1.44,1.72,.74,.08,black);
    upper.box(x+s*1.84,.44,-1.42,.14,.48,.08,0xf04831);
    top.box(x+s*1.67,1.97,-5.5,.08,.13,6.8,black);
  }
  top.box(x,1.82,-5.54,4.24,.18,8.23,ivory);
  top.box(x,1.95,-7.4,1.18,.13,1.18,black);
  top.box(x,2.04,-7.4,1,.08,1,ivory);
  for (let i=0;i<4;i++) for (let j=0;j<5;j++)
    top.box(x+(i-1.5)*.68,1.95,-5.9+j*.73,.65,.08,.69,0x234267);
  const root=lower.finish(), walls=upper.finish(), roof=top.finish();
  root.add(walls,roof,lights,...wheels);
  return {root,walls,roof,wheels,lights};
}
