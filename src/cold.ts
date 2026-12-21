import * as T from "three";
import { breathDensity, rooms, type Readings, type Room } from "./thermal.ts";

// Bake branching ice needles once. UVs keep them attached to the glass as
// the camera turns or a door slides. Growth and thaw only change uniforms.
function crystalMap() {
  const canvas = document.createElement("canvas");
  const n = canvas.width = canvas.height = 512;
  const c = canvas.getContext("2d")!;
  let seed = 177;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  c.fillStyle = "black";
  c.fillRect(0,0,n,n);
  for (let i=0;i<32000;i++) {
    c.fillStyle = "rgba(255,255,255," + random()*.48 + ")";
    c.fillRect(random()*n,random()*n,1.4,1.4);
  }
  function branch(x:number,y:number,angle:number,length:number,level:number) {
    const dx = Math.cos(angle)*length, dy = Math.sin(angle)*length;
    c.beginPath(); c.moveTo(x,y); c.lineTo(x+dx,y+dy);
    c.lineWidth = .55 + level*.45;
    c.stroke();
    if (!level) return;
    for (let k=1;k<=5;k++) {
      const t = k*.16;
      for(const side of [-1,1])
        branch(x+t*dx,y+t*dy,angle+side*(.78+random()*.25),length*(1-t)*(.22+.28*random()),level-1);
    }
  }
  for(let side=0;side<4;side++) {
    for(let i=0;i<90;i++) {
      c.strokeStyle = "rgba(255,255,255," + (.26+random()*.7) + ")";
      branch(random()*n,0,Math.PI/2+random()*1.6-.8,12+random()*117,2);
    }
    c.translate(n,0); c.rotate(Math.PI/2);
  }
  return new T.CanvasTexture(canvas);
}

export function windowIce() {
  const texture = crystalMap();
  const amounts = Object.fromEntries(rooms.map(r=>[r,{value:0}])) as Record<Room,{value:number}>;
  function install(material:T.Material, room:Room) {
    const fog = material.onBeforeCompile;
    material.customProgramCacheKey = () => "frosted-glazing";
    material.onBeforeCompile = (shader,renderer) => {
      fog.call(material,shader,renderer);
      shader.uniforms.ice = amounts[room];
      shader.uniforms.crystals = {value:texture};
      shader.vertexShader = "varying vec2 paneUV;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\n paneUV = uv;");
      shader.fragmentShader = "varying vec2 paneUV; uniform float ice; uniform sampler2D crystals;\n" +
        shader.fragmentShader.replace("#include <opaque_fragment>",`
          if (ice > 0.003) {
            vec2 edge = min(paneUV, 1.0-paneUV);
            float dist = min(edge.x,edge.y);
            float grain = texture2D(crystals,paneUV).r;
            float rim = 1.0-smoothstep(0.0,0.035+ice*(0.13+grain*0.16),dist);
            float opacity = min(0.95,ice*rim*(0.64+1.7*grain));
            outgoingLight = mix(outgoingLight,vec3(0.55,0.79,0.95)+grain*0.22,opacity);
            diffuseColor.a += (1.0-diffuseColor.a)*opacity;
          }
          #include <opaque_fragment>`);
    };
  }
  return { install, update(frost:Readings) {
    for(const room of rooms) amounts[room].value=frost[room];
  }};
}

export function breath(scene:T.Scene) {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=128;
  const c=canvas.getContext("2d")!;
  for(let i=0;i<32;i++) {
    const x=42+Math.random()*44,y=42+Math.random()*44;
    const mist=c.createRadialGradient(x,y,0,x,y,15+Math.random()*26);
    mist.addColorStop(0,"rgba(232,248,255,.23)");
    mist.addColorStop(1,"rgba(205,230,255,0)");
    c.fillStyle=mist; c.fillRect(0,0,128,128);
  }
  const map=new T.CanvasTexture(canvas);
  const puffs=Array.from({length:4},()=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}));
    sprite.renderOrder=4;
    sprite.visible=false;
    scene.add(sprite);
    return {sprite, direction:new T.Vector3(), age:2};
  });
  let clock=0;
  return (dt:number,temp:number,camera:T.Camera,actor:T.Object3D,eyes:boolean,hidden:boolean)=>{
    const density=breathDensity(temp);
    const previous=clock;
    clock=(clock+dt)%3.3;
    puffs.forEach(({sprite,direction},i)=>{
      const puff=puffs[i];
      puff.age+=dt;
      if(hidden || !density) { sprite.visible=false; puff.age=2; return; }
      const birth=.08+i*.115;
      if(previous<birth && clock>=birth) {
        puff.age=0;
        const source=eyes?camera:actor;
        direction.set(0,0,-1).applyQuaternion(source.quaternion);
        sprite.position.copy(source.position).addScaledVector(direction,eyes ? .16 : .21);
        sprite.position.y+=eyes ? -.11 : .81;
        direction.y=direction.y*.65+.12;
        const drift = (i-1.5)*.065;
        direction.x += direction.z*drift;
        direction.z -= direction.x*drift;
      }
      const t=puff.age/1.28;
      sprite.visible=t<1;
      if(!sprite.visible) return;
      sprite.position.addScaledVector(direction,dt*(.48-.35*t));
      sprite.position.y+=.042*t*dt;
      sprite.material.rotation=i*2.2+t*.48;
      sprite.material.opacity=density*.41*Math.sin(Math.PI*t)*(1-t);
      sprite.scale.setScalar(.09+.39*t);
    });
  };
}
