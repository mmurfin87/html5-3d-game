import * as T from "three";
import type { Eagle, Flock } from "./birds.ts";

const fallen = {phase:"down",time:Infinity} as const;
// Draws every bird. The one on this player's own head has a close-up of its own.
export function birds(scene:T.Scene, flock:Flock) {
  const {eagles} = flock;
  let mesh = new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.84}),256);
  mesh.frustumCulled=false;
  scene.add(mesh);
  const pose = new T.Object3D(), base = new T.Object3D(), color = new T.Color();
  function part(c:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0,pitch=0) {
    pose.position.set(x,y,z);
    pose.rotation.set(pitch,0,roll);
    pose.scale.set(w,h,d);
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count,pose.matrix.premultiply(base.matrix));
    mesh.setColorAt(mesh.count++,color.setHex(c));
  }
  function draw(p:T.Vector3,v:T.Vector3,beat:number,eagle?:Pick<Eagle,"phase"|"time">,dead=false,falling=false) {
    const large=!!eagle;
    base.position.copy(p);
    base.rotation.set(-Math.atan2(v.y,Math.hypot(v.x,v.z))*(large ? .38 : .75),Math.atan2(v.x,v.z),0,"YXZ");
    if (dead) base.rotation.z=falling ? -1.1 : Math.PI;
    base.scale.setScalar(large?4:1);
    base.updateMatrix();
    const dark=0x282431, rust=0x774037, bone=0xe4d5ac;
    part(dark,0,0,0,.21,.19,.58);
    part(large?bone:dark,0,.075,.28,.2,.18,.23);
    part(large?bone:dark,0,.02,-.37,.31,.045,.25);
    const flap=dead ? -.12 : Math.sin(beat)*.52+.12;
    for (const side of [-1,1]) {
      const x = side*Math.cos(flap), y = Math.sin(flap);
      part(large?rust:dark,.32*x,.32*y,0,.57,.07,.29,side*flap);
      if (!eagle) continue;
      for (let j=0;j<6;j++) {
        const a=flap+.26*Math.cos(beat)-j*.035;
        const r=.32-j*.035;
        part(j%2?dark:0x453542, .55*x+side*r*Math.cos(a),.55*y+r*Math.sin(a),.12-j*.082,
          2*r,.044,.09,side*a);
      }
      part(0xb22218,side*.098,.11,.34,.05,.064,.14);
      part(0xffbb22,side*.117,.113,.37,.03,.032,.054);
      const reach=dead ? .02 : ["dive","grip","carry"].includes(eagle.phase) ? .19 : .05+.14*Math.max(0,1-eagle.time*4)*Number(eagle.phase==="climb");
      part(0xbd7627,side*.09,-.1-reach/2,.04,.063,reach+.06,.08);
      for (let j=-1;j<=1;j++) {
        const toe=side*.09+j*.045;
        part(bone,toe,-.1-reach,.13,.03,.038,.21);
        part(dark,toe,-.134-reach,.236,.032,.085,.04,0,-.38);
        part(0x16121a,toe,-.182-reach,.226,.022,.03,.064,0,-.56);
      }
    }
    if (large) {
      part(0xe29b27,0,.05,.46,.14,.092,.19,0,.18);
      part(0x382328,0,-.012,.546,.085,.102,.06,0,.32);
      for (let j=0;j<4;j++) part(rust,0,.18-j*.022,.23-j*.087,.05,.155,.066,0,-.6);
    }
  }
  const wings = new WeakMap<Eagle,number>();
  function step(dt:number,viewer?:object) {
    const calm=eagles.wild.filter(b=>!b.gone), t=flock.time;
    // Budget instances only for nearby bodies.
    const visible=eagles.remains.filter(body=>body.p.lengthSq()<150*150);
    const required=5*(calm.length+eagles.minions.length)+48*(eagles.members.length+visible.length);
    if (mesh.instanceMatrix.count<required) {
      const old=mesh;
      mesh=new T.InstancedMesh(old.geometry,old.material,required*2);
      mesh.frustumCulled=false;
      scene.remove(old);
      old.dispose();
      scene.add(mesh);
    }
    mesh.count=0;
    calm.forEach((b,i)=>draw(b.p,b.v,t*(b.flight ? 21 : 15)+i));
    for (const eagle of eagles.members) eagle.crows.filter(c=>!c.gone).forEach((c,i)=>
      draw(c.p,c.v,t*(c.flight || c.phase==="attack" ? 21 : 15)+i));
    for (const body of visible) draw(body.p,body.heading,0,fallen,true);
    for (const [i,eagle] of eagles.members.entries()) {
      const beat=(wings.get(eagle) ?? i*2)+dt*(["climb","carry"].includes(eagle.phase) ? 9 : eagle.phase==="grip" ? 13 : eagle.phase==="dive" ? 1.6 : 5);
      wings.set(eagle,beat);
      if (eagle.p.y>-5 && !(viewer && eagle.clutching && eagle.catch?.victim===viewer)) draw(eagle.p,eagle.v,beat,eagle,!eagle.hp,!eagle.hp && !eagle.grounded);
    }
    mesh.instanceMatrix.needsUpdate=true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
  }
  mesh.count=0;
  return {step};
}
