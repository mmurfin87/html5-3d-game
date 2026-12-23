import { lightning } from "./lightning.ts";
import type { Listener } from "./acoustics.ts";
import { thunderBus, propagation, strikeDistance, strikePan, type ThunderVoice } from "./thunder.ts";
import { mixer } from "./audio.ts";
import { tornadoShadow } from "./tornadoShadow.ts";
import { tornadoDust, rainCurtain } from "./tornadoDust.ts";
import * as T from "three";
import type { Strike } from "./severe.ts";
import { boltLimit, type Weather } from "./weather.ts";

import {project,horizonScale,funnelRadius,funnelHeight} from "./weatherProjection.ts";

export function funnel(scene:T.Scene) {
  const group=new T.Group();
  scene.add(group);
  const material=new T.MeshLambertMaterial({
    transparent:true, depthWrite:false, vertexColors:true, side:T.DoubleSide,
  });
  // Apply the road's fog curve at ground level. Reduce extinction aloft
  // so ground haze cannot erase the upper funnel as it approaches.
  const depth={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.funnelDepth=depth;
    shader.vertexShader="varying float heightAboveRoad; uniform float funnelDepth;\n"+
      shader.vertexShader.replace("#include <fog_vertex>",`
        #include <fog_vertex>
        heightAboveRoad=${funnelHeight}*(1.-funnelDepth)+position.y*funnelDepth;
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
  const geometry=new T.CylinderGeometry(1,1,1,96,48,true);
  const pos=geometry.attributes.position;
  const colors=[];
  for(let i=0;i<pos.count;i++){
    const h=pos.getY(i)+.5, angle=Math.atan2(pos.getZ(i),pos.getX(i));
    const band=Math.sin(7*angle+21*h+Math.sin(13*angle+33*h));
    const radius=funnelRadius*(1+.36*h+.74*h**5+.045*band*Math.min(1,h*10));
    pos.setXYZ(i,radius*Math.cos(angle)+16*Math.sin(h*5),h*funnelHeight,radius*Math.sin(angle));
    const shade=.14+.045*band+.035*Math.sin(19*angle+44*h)+.1*h;
    // Feather the wide end into the cloud base.
    colors.push(shade,shade*1.05,shade*1.12,T.MathUtils.smoothstep(h,-.02,.025)*(1-T.MathUtils.smoothstep(h,.72,1)));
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
  dust.mesh.scale.setScalar(funnelRadius/8);
  curtain.mesh.scale.setScalar(funnelHeight/70);
  group.add(debris,dust.mesh,curtain.mesh);
  const shadow=tornadoShadow(group);
  return (w:Weather,road:number,reduced:boolean,groundSnow:number)=>{
    const {funnel:v, sight}=w.local;
    group.visible=false;
    if(!v) return;
    const distance=Math.hypot(v.x,v.y-road);
    if(distance>3000) return;
    group.visible=true;
    group.position.copy(project(v.x,v.y,0,road));
    group.scale.setScalar(horizonScale(v.x,v.y,road));
    depth.value=v.depth;
    cone.position.y=funnelHeight*(1-v.depth);
    cone.scale.y=v.depth;
    cone.rotation.y=reduced?0:-w.climateTime*.28;
    const range=1500+2.5*sight.metres;
    material.opacity=.94*v.depth*(1-T.MathUtils.smoothstep(distance,2400,3000)) /
      (1+(distance/range)**2);
    // Sample the storm's core even when the observer is in clear air.
    const core=w.sample(w.local.hour,v.x,v.y);
    const wet=core.type==="Snow" ? 0 : Math.min(1,Math.sqrt(core.mm/24));
    const snow=T.MathUtils.smoothstep(groundSnow,0,.04);
    const strength=v.power*(.45+.55*T.MathUtils.smoothstep(core.shear,40,110));
    const clock=reduced ? 0 : w.climateTime;
    const plume=v.dust*(1-T.MathUtils.smoothstep(distance,950,1800)) /
      (1+(distance/(900+2*sight.metres))**2);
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
      const angle=clock*.36+(i%2)*Math.PI-age*1.3+seed*1.35;
      const height=age*(25+strength*80)*(1-.38*seed);
      const radius=funnelRadius*(1+seed*.25)+height*.19;
      const size=(.36+seed)*Math.min(1,age*12,(1-age)*5);
      matrix.makeRotationX(i+age*21).scale(scale.setScalar(size*3));
      debris.setMatrixAt(i,matrix.setPosition(Math.cos(angle)*radius,height,Math.sin(angle)*radius));
    }
    debris.instanceMatrix.needsUpdate=true;
  };
}

function stormAudio() {
  let thunder: ReturnType<typeof thunderBus> | undefined;
  let roar: GainNode | undefined;
  const active = new Map<Strike, ThunderVoice>();
  return (distance:number,ear:Listener,road:number,strikes:Strike[])=>{
    if (!mixer) return;
    const {ctx, storm: output, noise} = mixer;
    if (!roar) {
      const loop=ctx.createBufferSource(), filter=ctx.createBiquadFilter();
      loop.buffer=noise;
      loop.loop=true;
      filter.frequency.value=230;
      roar=ctx.createGain();
      roar.gain.value=0;
      loop.connect(filter).connect(roar).connect(output);
      loop.start();
    }
    roar.gain.setTargetAtTime(.36*Math.max(0,1-distance/500),ctx.currentTime,.15);
    for (const [source, voice] of active) {
      if (ctx.currentTime >= voice.end) active.delete(source);
      else voice.turn(strikePan(ear, source, road));
    }
    // Bound long, delayed rolls without muting successive impacts in a burst.
    for (const strike of strikes) {
      if (active.size>=16) break;
      thunder ??= thunderBus(ctx, output, noise);
      active.set(strike, thunder(strikeDistance(ear,strike,road), strike.intensity, strikePan(ear,strike,road)));
    }
  };
}

export function boltField(scene:T.Scene) {
  // Fixed light count avoids shader recompilation when a second bolt appears.
  const slots = Array.from({length:boltLimit},()=>({
    effect:lightning(scene), source:undefined as Strike|undefined,
  }));
  return (bolts:Weather["bolts"],road:number,reduced:boolean)=>{
    const fresh:Strike[] = [];
    for (const slot of slots) {
      if (slot.source && !bolts.some(b=>b.strike===slot.source)) slot.source=undefined;
    }
    for (const {strike:e,power} of bolts) {
      let slot = slots.find(s=>s.source===e);
      if (!slot) {
        slot = slots.find(s=>!s.source)!;
        slot.source=e;
        fresh.push(e);
        slot.effect.strike(project(e.originX,e.originY,175,road),project(e.x,e.y,e.altitude,road),e.time,e.intensity,road);
      }
      slot.effect.update(power,road,reduced);
    }
    for (const slot of slots) if (!slot.source) slot.effect.update(0,road,reduced);
    return fresh;
  };
}

export function hazards(scene:T.Scene) {
  const wind=funnel(scene), sound=stormAudio(), renderBolts=boltField(scene);
  const shocks:{age:number, impulse:number}[]=[];
  return (w:Weather,road:number,reduced:boolean,groundSnow:number,ear:Listener,dt:number,camera:T.Camera)=>{
    wind(w,road,reduced,groundSnow);
    const fresh=renderBolts(w.bolts,road,reduced);
    sound(w.local.nearest,ear,road,fresh);
    for (const shock of shocks) shock.age+=dt;
    for (const e of fresh) {
      const metres=strikeDistance(ear,e,road);
      const impulse=propagation(metres).shake*e.intensity;
      if (impulse) shocks.push({age:-metres/343,impulse});
    }
    let x=0,y=0;
    for (let i=shocks.length-1;i>=0;i--) {
      const {age,impulse}=shocks[i];
      if (age>=.55) shocks.splice(i,1);
      else if (!reduced && age>=0) {
        const kick=impulse*Math.exp(-age*8);
        y+=kick*Math.sin(age*89);
        x+=kick*Math.sin(age*67);
      }
    }
    if (y) camera.translateY(.045*T.MathUtils.clamp(y,-1,1));
    if (x) camera.translateX(.023*T.MathUtils.clamp(x,-1,1));
  };
}
