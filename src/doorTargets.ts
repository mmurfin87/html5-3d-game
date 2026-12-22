import * as T from "three";
import type { cab } from "./model.ts";
import type { CabDoors } from "./doors.ts";

type Door = CabDoors["leaves"][number];

// The whole doorway is the control. Its target stays fixed to the frame while
// the rendered leaf and its collision surface slide into the pocket.
export function doorTargets(doors:CabDoors, leaves:ReturnType<typeof cab>["walls"]["leaves"]) {
  const invisible=new T.MeshBasicMaterial({visible:false});
  const opening=new T.BoxGeometry(1,1.73,.29).translate(0,.865,0);
  opening.computeBoundingBox();
  const targets = doors.leaves.map((door,i)=>{
    const {panel,finish,glass,edge} = leaves[i];
    const doorway=new T.Mesh(opening,invisible);
    doorway.name=door.name+" doorway";
    panel.parent!.add(doorway);
    return {door,panel,finish,glass,edge,doorway};
  });
  type Target = typeof targets[number];
  function place(eyes:boolean,overview:boolean,reachable:(door:Door)=>boolean) {
    for (const {door,doorway} of targets) {
      doorway.visible=!overview && reachable(door);
      // The cutaway shows only a door's top edge, so widen it for a fingertip.
      doorway.scale.z=eyes ? .4 : 1.7;
      if (doorway.visible) doorway.updateWorldMatrix(true,false);
    }
  }
  function target(hit:T.Intersection|undefined): Target|undefined {
    if (!hit) return;
    for (let node:T.Object3D|null=hit.object;node;node=node.parent) {
      const item=targets.find(t=>node===t.doorway || node===t.panel);
      if (!item) continue;
      // A visible panel edge can intercept the ray in front of the fixed
      // target, but the part inside the wall must not extend the target.
      if (node===item.panel && Math.abs(item.doorway.worldToLocal(hit.point.clone()).x)>.5) return;
      return item;
    }
  }
  const outline=new T.Box3Helper(new T.Box3().copy(opening.boundingBox!).expandByScalar(.012),0xfff191);
  outline.name="door selection";
  outline.raycast=()=>{};
  function focus(t?:Target) {
    for (const item of targets) {
      const tint = t===item ? 0x685632 : 0;
      item.glass.material.opacity = tint ? .44 : .23;
      item.finish.emissive.setHex(tint);
      item.edge.material.emissive.setHex(tint);
    }
    outline.visible=!!t;
    if (t && outline.parent!==t.doorway) t.doorway.add(outline);
  }
  return {place,target,focus};
}
