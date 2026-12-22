import * as T from "three";
import { factoryBody, isVan, type Structure } from "./ship.ts";
import { funnelHeight, horizonScale, project } from "./weatherProjection.ts";

// A located warning supplies a scene-space center and framing radius.
// Radar coordinates are in metres, but the rendered funnel uses scene units.
export type WeatherTarget={title:string;center:T.Vector3;radius:number};
type Point={x:number;y:number};
export function tornadoTarget(rotation:Point,road:number,funnel?:Point & {depth:number}):WeatherTarget {
  // Between radar sweeps, follow the matching funnel rather than an unrelated cell.
  const match=funnel && Math.hypot(funnel.x-rotation.x,funnel.y-rotation.y)<200 ? funnel : undefined;
  const {x,y}=match??rotation;
  const scale=horizonScale(x,y,road);
  const center=project(x,y,0,road);
  center.y+=funnelHeight*scale*(1-(match?.depth??1)/2);
  return {title:"Tornado warning",center,radius:scale*funnelHeight*.62};
}

export function roofCamera(roof:T.Group, structure:Structure){
  const mast=new T.Group(), pan=new T.Group(), head=new T.Group();
  mast.name="Roof PTZ";
  mast.position.set(-.46,0,1);
  roof.add(mast);
  mast.add(pan);
  pan.position.y=2.52;
  pan.add(head);
  const dark=0x26353c, cream=0xe7e1bd, gold=0xeaa538;
  function part(group:T.Group,geometry:T.BufferGeometry,color:number,x:number,y:number,z:number){
    const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color}));
    mesh.position.set(x,y,z);
    group.add(mesh);
    return mesh;
  }
  part(mast,new T.CylinderGeometry(.04,.065,2.31,12),dark,0,1.155,0);
  for(const y of [.12,.64,2.22])part(mast,new T.CylinderGeometry(.085,.085,.075,12),gold,0,y,0);
  part(pan,new T.CylinderGeometry(.16,.14,.11,16),cream,0,-.23,0);
  for(const x of [-.16,.16])part(pan,new T.BoxGeometry(.045,.28,.09),dark,x,-.09,0);
  part(head,new T.BoxGeometry(.25,.21,.38),cream,0,0,0);
  part(head,new T.BoxGeometry(.29,.03,.47),gold,0,.118,-.035);
  part(head,new T.CylinderGeometry(.086,.086,.09,20),dark,0,0,-.225).rotation.x=Math.PI/2;
  part(head,new T.CircleGeometry(.06,20),0x32788b,0,0,-.272).rotation.y=Math.PI;
  // Lit while the camera circuit is live.
  const lamp=new T.MeshBasicMaterial({color:0x65f8a9});
  const light=new T.Mesh(new T.BoxGeometry(.04,.04,.02),lamp);
  light.name="Roof PTZ lamp";
  light.position.set(.09,.07,-.195);
  head.add(light);
  let powered=true;
  let yaw=0,pitch=0,zoom=1;
  const origin=new T.Vector3(), delta=new T.Vector3();
  function point(target?:WeatherTarget){
    pan.getWorldPosition(origin);
    if(!powered)return;
    if(target){
      delta.subVectors(target.center,origin);
      pan.rotation.y=Math.atan2(-delta.x,-delta.z);
      head.rotation.x=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
    }else{
      pan.rotation.y=yaw;
      head.rotation.x=pitch;
    }
  }
  return {mast,point,available:()=>factoryBody(structure.plan)&&!isVan(structure.plan),
    // The motors hold their last position without power.
    setPower(on:boolean){
      if(on===powered)return;
      powered=on;
      lamp.color.setHex(on?0x65f8a9:0x1b2a24);
    },
    adjust(horizontal:number,vertical:number,magnify:number){
      if(!powered)return;
      yaw-=horizontal*T.MathUtils.degToRad(12/zoom);
      pitch=T.MathUtils.clamp(pitch+vertical*T.MathUtils.degToRad(8/zoom),-1.45,1.45);
      zoom=T.MathUtils.clamp(zoom*2**magnify,1,16);
      point();
    },
    aim(lens:T.PerspectiveCamera,target?:WeatherTarget){
      point(target);
      lens.position.copy(origin);
      head.getWorldQuaternion(lens.quaternion);
      lens.fov=target ? T.MathUtils.clamp(T.MathUtils.radToDeg(2*Math.atan2(target.radius,delta.length())),4,112) : 64/zoom;
    }
  };
}
