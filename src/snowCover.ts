import {tileOffset,tileLength,type CarSurface} from "./highway.ts";
import type {GroundTracks} from "./groundTracks.ts";
import {falls,panelCols,panelRows} from "./eaveSnow.ts";
import {walkCover} from "./walkCover.ts";
import {width,rows,glassCols,glassRows} from "./roofSnow.ts";
import * as T from "three";
import { roofIndex, surfaces, type Deposit } from "./snow.ts";
import { solarPose, solarRail, sectionPosition } from "./solarGeometry.ts";
import { ridgeRise, rise } from "./model.ts";

// One instanced layer. Rounded edges taper back into the supporting face.
function blanket(cols=12,rows=20) {
  const geo=new T.PlaneGeometry(1,1,cols,rows).rotateX(-Math.PI/2);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    const edge=1-Math.max(Math.abs(2*x),Math.abs(2*z));
    p.setY(i, Math.sqrt(Math.min(1,edge*6))*(.9+.08*Math.cos(16*x+7*z)+.045*Math.sin(33*z)));
  }
  geo.computeVertexNormals();
  return geo;
}

function snowMaterial(atlas:T.DataTexture,tracks:GroundTracks) {
  const pixels=new Uint8Array(128*128);
  let state=437;
  for(let i=0;i<pixels.length;i++){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    pixels[i]=state>>>24;
  }
  const texture=new T.DataTexture(pixels,128,128,T.RedFormat);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  const mat=new T.MeshLambertMaterial({color:0xe3f0ff,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.trails={value:tracks.texture};
    shader.uniforms.mapping={value:tracks.mapping};
    shader.uniforms.grain={value:texture};
    shader.uniforms.heights={value:atlas};
    shader.vertexShader="uniform sampler2D heights; attribute vec4 coverage; varying vec3 snowUV; varying vec2 terrain;\n"+
      shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        vec2 span=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
        float cover=coverage.x;
        if(coverage.z!=0.0){
          vec2 size=abs(coverage.zw);
          vec2 coord=vec2(coverage.z<0.0 ? 1.0-uv.x : uv.x,1.0-uv.y);
          vec2 texel=clamp(coord*size,vec2(.5),size-.5);
          texel.y+=coverage.y*${panelRows}.0;
          float h=texture2D(heights,texel/vec2(${glassCols}.0,${panelRows*roofIndex}.0)).r*.6;
          transformed.y*=h;
          cover=min(1.0,sqrt(h/.085)*1.05);
        }
        terrain=vec2(1000.);
        if(coverage.w<0.0) terrain=(instanceMatrix*vec4(transformed,1.)).xz;
        snowUV=vec3(uv*span+coverage.y*3.72,cover);
      `);
    shader.fragmentShader="uniform sampler2D grain, trails; uniform vec4 mapping; varying vec3 snowUV; varying vec2 terrain;\n"+
      shader.fragmentShader.replace("#include <color_fragment>",`
        #include <color_fragment>
        float mottling=texture2D(grain,snowUV.xy*.125).r;
        float flakeMask=.45*texture2D(grain,snowUV.xy*.03125).r+
                    .35*mottling+.2*texture2D(grain,snowUV.xy*.5).r;
        if(flakeMask>snowUV.z) discard;
        diffuseColor.rgb*=.87+.18*mottling;
        vec2 at=terrain*mapping.xy+mapping.zw;
        if(all(greaterThanEqual(at,vec2(0.))) && all(lessThanEqual(at,vec2(1.)))){
          float printDepth=texture2D(trails,at).r;
          diffuseColor.rgb*=1.-.72*printDepth;
        }
      `);
  };
  return mat;
}

// A single connected lattice with one vertex per column and a tapered rim.
function gangway(scene:T.Scene) {
  const geo=new T.PlaneGeometry(.9,15,width+1,rows+1).rotateX(-Math.PI/2);
  const position=geo.attributes.position;
  const colors=new T.BufferAttribute(new Float32Array(position.count*3),3);
  geo.setAttribute("color",colors);
  const mesh=new T.Mesh(geo,new T.MeshLambertMaterial({
    color:0xe3f0ff,vertexColors:true,side:T.DoubleSide
  }));
  mesh.position.y=2*rise+ridgeRise+.023;
  // Broad scene shadow texels alias across the narrow trench. Use its
  // local normals and depth shading instead.
  mesh.frustumCulled=false;
  scene.add(mesh);
  let previous:Deposit|undefined, revision=-1, lastDepth=-1;
  return (d:Deposit,roof:boolean)=>{
    mesh.visible=roof && d.depth>.0001;
    if(!mesh.visible) return;
    const version=d.grid?.revision ?? 0;
    if(previous===d && version===revision && d.depth===lastDepth) return;
    previous=d;
    revision=version;
    lastDepth=d.depth;
    for(let r=-1;r<=rows;r++) for(let c=-1;c<=width;c++){
      const i=(r+1)*(width+2)+c+1;
      const rim=c<0 || c===width || r<0 || r===rows;
      const h=rim ? 0 : d.grid?.depth[r*width+c] ?? d.depth;
      position.setXYZ(i,.9*(Math.max(0,Math.min(1,(c+.5)/width))-.5),
        Math.min(h,1.2)/1.8,Math.max(-7.5,Math.min(7.5,(r+.5)/width-7.5)));
      const shade=(.59+.41*Math.min(1,h/Math.max(.01,d.depth)))*(.98+.02*Math.sin(173*i));
      colors.setXYZ(i,shade,shade,shade);
    }
    position.needsUpdate=colors.needsUpdate=true;
    // Central differences avoid rebuilding the triangle adjacency each step.
    const normal=geo.attributes.normal;
    const stride=width+2;
    for(let i=0;i<position.count;i++){
      const l=i%stride ? i-1 : i, right=(i+1)%stride ? i+1 : i;
      const front=i<stride ? i : i-stride, back=i+stride>=position.count ? i : i+stride;
      const nx=(position.getY(l)-position.getY(right))/(position.getX(right)-position.getX(l));
      const nz=(position.getY(front)-position.getY(back))/(position.getZ(back)-position.getZ(front));
      const k=1/Math.sqrt(1+nx*nx+nz*nz);
      normal.setXYZ(i,nx*k,k,nz*k);
    }
    normal.needsUpdate=true;
  };
}

export function snowCover(scene:T.Scene,tracks:GroundTracks,cars:CarSurface[]) {
  const updateRoof=gangway(scene), updateWalks=walkCover(scene);
  const geometry=blanket();
  const capacity=surfaces.length+6;
  // One atlas slot per surface. Only rewrite changed slots, even during retraction.
  const stride=glassCols*panelRows, pixels=new Uint8Array(stride*roofIndex);
  const atlas=new T.DataTexture(pixels,glassCols,panelRows*roofIndex,T.RedFormat);
  atlas.magFilter=atlas.minFilter=T.LinearFilter;
  atlas.needsUpdate=true;
  const previous:Deposit["grid"][]=[],versions:number[]=[];
  const coverage=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  geometry.setAttribute("coverage",coverage);
  const mesh=new T.InstancedMesh(geometry,snowMaterial(atlas,tracks),capacity);
  mesh.frustumCulled=false;
  mesh.receiveShadow=true;
  scene.add(mesh);
  // Distant cars need only a raised centre and a tapered rim.
  const carGeometry=blanket(4,4);
  const carCapacity=cars.length*3;
  const carCoverage=new T.InstancedBufferAttribute(new Float32Array(carCapacity*4),4);
  carGeometry.setAttribute("coverage",carCoverage);
  const caps=new T.InstancedMesh(carGeometry,mesh.material,carCapacity);
  caps.frustumCulled=false;
  caps.receiveShadow=true;
  scene.add(caps);
  const matrix=new T.Matrix4(), scale=new T.Vector3();
  const reduced=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const debris=new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.MeshLambertMaterial({color:0xe3f0ff}),96);
  debris.frustumCulled=false;
  scene.add(debris);
  let last:Deposit[]|undefined;
  const active:{x:number;y:number;z:number;side:number;size:number;age:number}[]=[];
  function falling(snow:Deposit[],roof:boolean,dt:number){
    if(last!==snow){
      last=snow;
      falls.set(snow,[]);
      active.length=0;
    }
    const events=falls.get(snow)!;
    for(const e of events) if(active.length<96 && roof)
      active.push({...e,y:e.y || 2*rise+1.7,age:0});
    events.length=0;
    let count=0;
    for(let i=active.length-1;i>=0;i--){
      const a=active[i];
      a.age+=dt;
      const y=a.y-2.725*a.age*a.age;
      if(!roof || (y<solarRail.y && a.y>5 && Math.abs(a.z-solarRail.z)<11.67/2) || y<0){
        active.splice(i,1);
        continue;
      }
      matrix.makeRotationZ(a.side*a.age*5).scale(scale.set(a.size,a.size*.6,a.size*1.5))
        .setPosition(a.x+a.side*a.age*1.5,y,a.z);
      debris.setMatrixAt(count++,matrix);
    }
    debris.count=active.length;
    debris.visible=!!debris.count;
    if(debris.visible) debris.instanceMatrix.needsUpdate=true;
  }
  return (snow:Deposit[],extension:number,distance:number,roof:boolean,decks:boolean,rear:boolean,top=rear,scaleY=1,dt=0)=>{
    falling(snow,roof && !reduced?.matches,dt);
    updateWalks(snow,decks,rear,top,scaleY);
    updateRoof(snow[roofIndex],roof);
    const pose=solarPose(extension);
    let n=0;
    caps.count=0;
    for(let i=0;i<snow.length;i++){
      const {depth}=snow[i];
      if(depth<.0001) continue;
      const {kind,side,index}=surfaces[i];
      function layer(x:number,y:number,z:number,width:number,length:number,tilt=0,terrain=false){
        const d=snow[i],g=d.grid;
        const cols=kind==="glass"?glassCols:panelCols, rows=kind==="glass"?glassRows:panelRows;
        if(g && (previous[i]!==g || versions[i]!==g.revision)){
          for(let r=0;r<rows;r++) for(let c=0;c<cols;c++)
            pixels[i*stride+r*glassCols+c]=Math.min(255,Math.ceil(g.depth[r*cols+c]*425));
          previous[i]=g;
          versions[i]=g.revision;
          atlas.needsUpdate=true;
        }
        const h=(g ? 1 : Math.min(depth,1.2))/1.8;
        matrix.makeRotationZ(tilt).scale(scale.set(width,h,length)).setPosition(x,y,z);
        mesh.setMatrixAt(n,matrix);
        coverage.setXYZW(n++,Math.min(1,.15+Math.sqrt(depth/.085)*.86),i,g?side*cols:0,terrain?-1:rows);
      }
      if(kind==="ground"){
        // Whole texture repeats keep drifts stationary as road tiles recycle.
        const z=distance%32;
        layer(0,-4.499,z,380,384,0,true);
        for(const x of [0,-28]) layer(x,-4.444,z,21,384,0,true);
        const offset=tileOffset(distance);
        for(const car of cars) for(let j=-1;j<=1;j++){
          const center=car.z+offset+j*tileLength;
          if(Math.abs(center)>=160) continue;
          matrix.makeScale(car.width,Math.min(depth,1.2)/1.8,car.length)
            .setPosition(car.x,car.y-4.469,center);
          caps.setMatrixAt(caps.count,matrix);
          carCoverage.setXYZW(caps.count++,Math.min(1,.15+Math.sqrt(depth/.085)*.86),i,0,0);
        }
      } else if(kind==="glass" && roof){
        layer(side*2.25,2*rise+2.382,(index-4.5)*1.5,4.68,1.48,-side*Math.atan(1.36/4.5));
      } else if(kind==="panel" && roof){
        const {x,y}=sectionPosition(pose,side,index);
        const sin=Math.sin(pose.tilt),cos=Math.cos(pose.tilt);
        layer(side*solarRail.x+x*cos-(y+.081)*sin,solarRail.y+x*sin+(y+.081)*cos,
          solarRail.z,2.05,11.67,pose.tilt);
      }
    }
    caps.visible=caps.count>0;
    if(caps.visible) caps.instanceMatrix.needsUpdate=carCoverage.needsUpdate=true;
    mesh.count=n;
    mesh.visible=n>0;
    mesh.instanceMatrix.needsUpdate=coverage.needsUpdate=true;
  };
}
