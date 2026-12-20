import { tornadoShadow } from "./tornadoShadow.ts";
import { tornadoDust, rainCurtain } from "./tornadoDust.ts";
import * as T from "three";
import type { Strike } from "./severe.ts";
import type { Weather } from "./weather.ts";

// Distances beyond the terrain draw radius are projected onto the horizon.
function project(x:number,y:number,height:number,road:number) {
  const scale = Math.min(1,240/Math.max(1,Math.hypot(x,y-road)));
  return new T.Vector3(x*scale/1.8,height*scale/1.8-4.4,(road-y)*scale/1.8);
}

function channel(event:Strike,road:number) {
  const start=project(event.originX,event.originY,175,road);
  const end=project(event.x,event.y,event.altitude,road);
  const points:T.Vector3[]=[];
  let previous=start;
  for(let i=1;i<=26;i++) {
    const p=start.clone().lerp(end,i/26);
    if(i<26) {
      p.x+=Math.sin(event.time+i*13.7)*2.4;
      p.z+=Math.cos(event.time+i*9.2)*2;
    }
    points.push(previous,p);
    if(i%5===0) points.push(p,p.clone().add(new T.Vector3(i%2?5:-6,-5,3)));
    previous=p;
  }
  return new T.BufferGeometry().setFromPoints(points);
}

export function funnel(scene:T.Scene) {
  const group=new T.Group();
  scene.add(group);
  const material=new T.MeshLambertMaterial({
    transparent:true, depthWrite:false, vertexColors:true,
  });
  // Apply the road's fog curve at ground level. Reduce extinction aloft
  // so ground haze cannot erase the upper funnel as it approaches.
  const depth={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.funnelDepth=depth;
    shader.vertexShader="varying float heightAboveRoad; uniform float funnelDepth;\n"+
      shader.vertexShader.replace("#include <fog_vertex>",`
        #include <fog_vertex>
        heightAboveRoad=77.*(1.-funnelDepth)+position.y*funnelDepth;
      `);
    shader.fragmentShader="varying float heightAboveRoad;\n"+
      shader.fragmentShader.replace("#include <fog_fragment>",`
        #ifdef USE_FOG
          float haze=smoothstep(fogNear,fogFar,vFogDepth);
          float extinction=mix(1.,.12,smoothstep(0.,17.,heightAboveRoad));
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze*extinction);
        #endif
      `);
  };
  const geometry=new T.CylinderGeometry(1,1,1,32,28,true);
  const pos=geometry.attributes.position;
  const colors=[];
  for(let i=0;i<pos.count;i++){
    const h=pos.getY(i)+.5, angle=Math.atan2(pos.getZ(i),pos.getX(i));
    const band=Math.sin(5*angle+31*h);
    const radius=(4+7*h+21*h**5)*(1+.08*band);
    pos.setXYZ(i,radius*Math.cos(angle)+5*Math.sin(h*5),h*77,radius*Math.sin(angle));
    const shade=.22+.04*band+.08*h;
    // Feather the wide end into the cloud base.
    colors.push(shade,shade*1.05,shade*1.12,T.MathUtils.smoothstep(h,0,.055)*(1-T.MathUtils.smoothstep(h,.72,1)));
  }
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,4));
  geometry.computeVertexNormals();
  const cone=new T.Mesh(geometry,material);
  group.add(cone);
  const debris=new T.InstancedMesh(new T.BoxGeometry(.55,.32,.75),
    new T.MeshLambertMaterial({color:0x574638,transparent:true,depthWrite:false}),100);
  // Fog-colored opaque flecks would stand out against the darker plume.
  debris.material.onBeforeCompile=shader=>{
    shader.vertexShader="varying float lift;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      lift=smoothstep(1.,12.,instanceMatrix[3].y);
    `);
    shader.fragmentShader="varying float lift;\n"+shader.fragmentShader.replace("#include <fog_fragment>",`
      #ifdef USE_FOG
        gl_FragColor.a *= 1.-(1.-.38*lift)*smoothstep(fogNear,fogFar,vFogDepth);
      #endif
    `);
  };
  debris.frustumCulled=false;
  const matrix=new T.Matrix4(), scale=new T.Vector3();
  const dust=tornadoDust(), curtain=rainCurtain();
  group.add(debris,dust.mesh,curtain.mesh);
  const shadow=tornadoShadow(group);
  return (w:Weather,road:number,reduced:boolean)=>{
    const {funnel:v, sight}=w.local;
    group.visible=false;
    if(!v) return;
    const distance=Math.hypot(v.x,v.y-road);
    if(distance>3000) return;
    group.visible=true;
    group.position.copy(project(v.x,v.y,0,road));
    group.scale.setScalar(Math.min(1,240/Math.max(1,distance)));
    depth.value=v.depth;
    cone.position.y=77*(1-v.depth);
    cone.scale.y=v.depth;
    cone.rotation.y=reduced?0:-w.climateTime*1.7;
    const range=80+2.5*sight.metres;
    material.opacity=.94*v.depth*(1-T.MathUtils.smoothstep(distance,2400,3000)) /
      (1+(distance/range)**2);
    // Sample the storm's core even when the observer is in clear air.
    const core=w.sample(w.local.hour,v.x,v.y);
    const wet=core.type==="Snow" ? 0 : Math.min(1,Math.sqrt(core.mm/24));
    const snow=T.MathUtils.smoothstep(w.snow.at(-1)!.depth,0,.04);
    const strength=v.power*(.45+.55*T.MathUtils.smoothstep(core.shear,40,110));
    const clock=reduced ? 0 : w.climateTime;
    const plume=v.dust*(1-T.MathUtils.smoothstep(distance,240,600)) /
      (1+(distance/(120+2*sight.metres))**2);
    shadow(plume);
    dust.mesh.visible=plume>0;
    dust.uniforms.density.value=plume*(.88-.56*wet)*(1+.25*snow);
    dust.uniforms.clock.value=clock;
    dust.uniforms.wet.value=wet;
    dust.uniforms.snow.value=snow;
    curtain.uniforms.clock.value=clock;
    curtain.uniforms.density.value=wet*material.opacity*.43;
    curtain.mesh.visible=curtain.uniforms.density.value>0;

    // Fragments spiral up in two loose streams. Taper their size at
    // launch and release so the periodic animation has no visible reset.
    debris.visible=v.depth===1 && plume>0 && !reduced;
    if(!debris.visible) return;
    debris.material.opacity=plume*strength*(1-.55*snow);
    debris.count=Math.round(28+72*strength);
    for(let i=0;i<debris.count;i++){
      const seed=(i*.75487766)%1;
      const age=(i*.618034+clock*.28)%1;
      const angle=clock*3.2+(i%2)*Math.PI-age*6+seed*1.35;
      const height=age*(6+strength*24)*(1-.38*seed);
      const radius=5+seed*5+height*.19;
      const size=(.36+seed)*Math.min(1,age*12,(1-age)*5);
      matrix.makeRotationX(i+age*21).scale(scale.setScalar(size));
      debris.setMatrixAt(i,matrix.setPosition(Math.cos(angle)*radius,height,Math.sin(angle)*radius));
    }
    debris.instanceMatrix.needsUpdate=true;
  };
}

function stormAudio() {
  let nextThunder=0;
  let context:AudioContext|undefined, noise:AudioBuffer, roar:GainNode;
  function enable() {
    if(!window.AudioContext || context) return;
    const ctx=context=new AudioContext();
    noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate);
    const data=noise.getChannelData(0);
    for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
    const loop=ctx.createBufferSource(), filter=ctx.createBiquadFilter();
    loop.buffer=noise;
    loop.loop=true;
    filter.frequency.value=230;
    roar=ctx.createGain();
    roar.gain.value=0;
    loop.connect(filter).connect(roar).connect(ctx.destination);
    loop.start();
  }
  // A paused game stops rendering, so explicitly silence the looping wind.
  const menu=document.getElementById("manage");
  if (menu) new MutationObserver(()=>{
    if (context && menu.hasAttribute("open"))
      roar.gain.setTargetAtTime(0,context.currentTime,.1);
  }).observe(menu,{attributeFilter:["open"]});
  window.addEventListener("pointerdown",enable,{once:true});
  window.addEventListener("keydown",enable,{once:true});
  return (distance:number,strike?:Strike,road=0)=>{
    const ctx=context;
    if(!ctx) return;
    roar.gain.setTargetAtTime(.36*Math.max(0,1-distance/500),ctx.currentTime,.15);
    if(!strike || ctx.currentTime<nextThunder) return;
    nextThunder=ctx.currentTime+1.5;
    const d=Math.hypot(strike.x,strike.y-road,strike.altitude);
    const start=ctx.currentTime+d/343;
    const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), amp=ctx.createGain();
    source.buffer=noise;
    filter.frequency.setValueAtTime(230+2400/(1+d/60),start);
    filter.frequency.exponentialRampToValueAtTime(95,start+.7);
    amp.gain.setValueAtTime(.6*strike.intensity/(1+d/300),start);
    amp.gain.exponentialRampToValueAtTime(.001,start+2.8);
    source.connect(filter).connect(amp).connect(ctx.destination);
    source.start(start);
  };
}

export function hazards(scene:T.Scene) {
  const wind=funnel(scene), sound=stormAudio();
  const bolt=new T.LineSegments(new T.BufferGeometry(),
    new T.LineBasicMaterial({color:0xe2f5ff,fog:false,transparent:true}));
  scene.add(bolt);
  let last:Strike|undefined;
  return (w:Weather,road:number,reduced:boolean)=>{
    wind(w,road,reduced);
    const fresh=last!==w.strike && w.strike.time>=0 && w.climateTime-w.strike.time<2;
    sound(w.local.nearest,fresh?w.strike:undefined,road);
    last=w.strike;
    bolt.visible=w.flash>0 && !reduced && w.strike.time>=0;
    if(bolt.visible && fresh){
      bolt.geometry.dispose();
      bolt.geometry=channel(w.strike,road);
    }
    bolt.material.opacity=w.flash;
  };
}
