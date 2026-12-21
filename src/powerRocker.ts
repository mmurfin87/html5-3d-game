import * as T from "three";

const paddle=new T.BoxGeometry(.093,.054,.033);
const steel=new T.MeshStandardMaterial({color:0x516469});
const strip=new T.BoxGeometry(.012,.041,.003);
const plate=new T.BoxGeometry(.106,.068,.006);
const backing=new T.MeshBasicMaterial({color:0x233940});

export function indicatorColor(on:boolean,available:boolean){
  return !available ? 0x000000 : on ? 0x76ffbf : 0xffa359;
}

// The mechanical position follows the switch even when its circuit loses power.
export function rocker(parent:T.Object3D,x:number){
  const handle=new T.Mesh(paddle,steel);
  handle.name="rocker";
  handle.position.set(x,0,.024);
  const lamp=new T.Mesh(strip,new T.MeshBasicMaterial());
  lamp.name="indicator";
  lamp.position.set(.031,0,.018);
  handle.add(lamp);
  parent.add(handle);
  return (on:boolean,available:boolean)=>{
    handle.rotation.y=on ? .24 : -.24;
    lamp.material.color.setHex(indicatorColor(on,available));
  };
}

export function powerRocker(parent:T.Group,y:number,scale:number){
  const mount=new T.Group();
  mount.position.y=y;
  mount.scale.setScalar(scale);
  mount.add(new T.Mesh(plate,backing));
  parent.add(mount);
  return rocker(mount,0);
}
