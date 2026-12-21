import * as T from "three";

export function batSwitch(monitor:T.Object3D,x:number,y:number){
  const chrome=new T.MeshStandardMaterial({color:0xcbd4d6,roughness:.34,metalness:.26});
  const bezel=new T.Mesh(new T.CylinderGeometry(.022,.023,.012,6).rotateX(Math.PI/2),chrome);
  bezel.position.set(x,y,.006);
  monitor.add(bezel);
  const lever=new T.Group();
  lever.position.set(x,y,.013);
  monitor.add(lever);
  const shaft=new T.Mesh(new T.CylinderGeometry(.008,.006,.044,12).rotateX(Math.PI/2),chrome);
  shaft.position.z=.022;
  const tip=new T.Mesh(new T.CapsuleGeometry(.012,.018,4,12).rotateX(Math.PI/2),
    new T.MeshBasicMaterial({color:0xffb542}));
  tip.position.z=.05;
  lever.add(shaft,tip);
  return {bezel,lever,tip};
}

// Keep the camera controls unchanged. Weather switches have translucent amber caps.
export function weatherSwitch(parent:T.Object3D,x:number,y:number){
  const {lever,tip}=batSwitch(parent,x,y);
  lever.name="toggle";
  tip.name="amber";
  const normals=tip.geometry.getAttribute("normal");
  const colors=[];
  for(let i=0;i<normals.count;i++){
    const light=Math.max(0,normals.getZ(i)*.85+normals.getY(i)*.45);
    colors.push(.64+.36*light,.18+.42*light*light,.015+.12*light**4);
  }
  tip.geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  tip.material.vertexColors=true;
  const halo=new T.Sprite(new T.SpriteMaterial({
    map:amberGlow,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  }));
  halo.raycast=()=>{}; // The glow is decorative and should never intercept a ray.
  halo.scale.setScalar(.062);
  halo.position.z=.01;
  tip.add(halo);
  function illuminate(live:boolean){
    tip.material.color.setHex(live?0xffffff:0x493d36);
    halo.visible=live;
  }
  return {lever,illuminate};
}

const amberGlow=(()=>{
  const data=new Uint8Array(32*32*4);
  for(let i=0;i<1024;i++){
    const radius=Math.hypot(i%32-15.5,Math.floor(i/32)-15.5)/16;
    data.set([255,147,35,160*Math.max(0,1-radius)**2],i*4);
  }
  const map=new T.DataTexture(data,32,32);
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
})();
