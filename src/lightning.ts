import * as T from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

// Subdivide in 3D, keeping both contacts and every fork junction exact.
export function dischargePaths(start:T.Vector3, end:T.Vector3, seed:number) {
  let state=Math.floor(seed*137831);
  const random=()=>((state=Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
  const trunk:number[]=[], forks:number[]=[];
  function arc(a:T.Vector3,b:T.Vector3,depth:number,points:number[]){
    if(!depth){
      points.push(a.x,a.y,a.z,b.x,b.y,b.z);
      return;
    }
    const span=a.distanceTo(b)*.35;
    const mid=a.clone().lerp(b,.5);
    mid.x+=(random()-.5)*span;
    mid.z+=(random()-.5)*span;
    arc(a,mid,depth-1,points);
    arc(mid,b,depth-1,points);
  }
  arc(start,end,6,trunk);
  for(let i=0;i<10;i++){
    const root=new T.Vector3().fromArray(trunk,6*(3+i*5+Math.floor(random()*4)));
    const length=(root.y-end.y)*(.22+.36*random());
    const angle=i*2.4+random();
    const dir=new T.Vector3(Math.cos(angle),-.5-random()*.45,Math.sin(angle));
    const tip=root.clone().addScaledVector(dir,length);
    const offset=forks.length;
    arc(root,tip,4,forks);
    const joint=new T.Vector3().fromArray(forks,offset+42);
    dir.applyAxisAngle(new T.Vector3(0,1,0),1.1);
    arc(joint,joint.clone().addScaledVector(dir,length*.32),3,forks);
  }
  return {trunk,forks};
}

export function lightning(scene:T.Scene){
  const group=new T.Group();
  scene.add(group);
  const blend={transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending};
  function stroke(color:number,linewidth:number){
    const line=new LineSegments2(new LineSegmentsGeometry(),new LineMaterial({...blend,color,linewidth}));
    // Feather both the sides and round caps so overlapping segments blend.
    if(linewidth>3) line.material.fragmentShader=line.material.fragmentShader.replace(
      "float alpha = opacity;",
      "float alpha = opacity * pow(max(0., 1. - length(vec2(vUv.x, max(abs(vUv.y)-1., 0.)))), 2.);"
    );
    group.add(line);
    return line;
  }
  const glow=stroke(0x525aff,34), sheath=stroke(0x66baff,12), core=stroke(0xffffff,2.6);
  const branches=stroke(0xb6deff,1.1), corona=stroke(0x5451ff,5);
  const pixels=new Uint8Array(128*128*4);
  for(let i=0;i<128*128;i++){
    const r=Math.hypot(i%128-63.5,Math.floor(i/128)-63.5)/64;
    pixels.set([255,255,255,255*Math.max(0,1-r)**3],4*i);
  }
  const map=new T.DataTexture(pixels,128,128);
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  function flare(color:number){
    const sprite=new T.Sprite(new T.SpriteMaterial({...blend,map,color}));
    group.add(sprite);
    return sprite;
  }
  const cloud=flare(0x868aff), impact=flare(0xc1eaff);
  const light=new T.PointLight(0xbadfff,0,52);
  // Keep the light count stable to avoid recompiling scene shaders on impact.
  scene.add(light);
  let strength=0, origin=0;
  function strike(start:T.Vector3,end:T.Vector3,time:number,intensity:number,road:number){
    const {trunk,forks}=dischargePaths(start,end,time);
    for(const lines of [[glow,sheath,core],[branches,corona]]){
      const geometry=new LineSegmentsGeometry().setPositions(lines[0]===glow?trunk:forks);
      for(const previous of new Set(lines.map(line=>line.geometry))) previous.dispose();
      for(const line of lines) line.geometry=geometry;
    }
    cloud.position.copy(start);
    impact.position.copy(end);
    light.position.copy(end);
    light.position.y+=2;
    origin=road;
    strength=intensity;
  }
  function update(flash:number,road:number,reduced:boolean){
    const power=reduced?0:flash*strength;
    group.visible=power>0;
    light.intensity=power**3*1900;
    if(!group.visible) return;
    group.position.z=(road-origin)/1.8;
    light.position.z=impact.position.z+group.position.z;
    core.material.opacity=power;
    sheath.material.opacity=power*.55;
    glow.material.opacity=power*.23;
    branches.material.opacity=power**2*.85;
    corona.material.opacity=power**2*.28;
    cloud.scale.set(115,68,1);
    cloud.material.opacity=power*.8;
    impact.scale.setScalar(18+36*(1-flash));
    impact.material.opacity=power**2;
  }
  return {strike,update};
}
