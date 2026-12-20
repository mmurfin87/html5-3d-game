import * as T from "three";
import { surfaces, type Deposit } from "./snow.ts";
import { solarPose, solarRail, sectionPosition } from "./solarGeometry.ts";
import { ridgeRise, rise } from "./model.ts";

// One instanced layer. Rounded edges taper back into the supporting face.
function blanket() {
  const geo=new T.PlaneGeometry(1,1,12,20).rotateX(-Math.PI/2);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    const edge=1-Math.max(Math.abs(2*x),Math.abs(2*z));
    p.setY(i, Math.sqrt(Math.min(1,edge*6))*(.9+.08*Math.cos(16*x+7*z)+.045*Math.sin(33*z)));
  }
  geo.computeVertexNormals();
  return geo;
}

function snowMaterial() {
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
    shader.uniforms.grain={value:texture};
    shader.vertexShader="attribute vec2 coverage; varying vec3 snowUV;\n"+
      shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        vec2 span=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
        snowUV=vec3(uv*span+coverage.y*3.72,coverage.x);
      `);
    shader.fragmentShader="uniform sampler2D grain; varying vec3 snowUV;\n"+
      shader.fragmentShader.replace("#include <color_fragment>",`
        #include <color_fragment>
        float mottling=texture2D(grain,snowUV.xy*.125).r;
        float flakeMask=.45*texture2D(grain,snowUV.xy*.03125).r+
                    .35*mottling+.2*texture2D(grain,snowUV.xy*.5).r;
        if(flakeMask>snowUV.z) discard;
        diffuseColor.rgb*=.87+.18*mottling;
      `);
  };
  return mat;
}

export function snowCover(scene:T.Scene) {
  const geometry=blanket();
  const capacity=surfaces.length+6;
  const coverage=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2);
  geometry.setAttribute("coverage",coverage);
  const mesh=new T.InstancedMesh(geometry,snowMaterial(),capacity);
  mesh.frustumCulled=false;
  mesh.receiveShadow=true;
  scene.add(mesh);
  const matrix=new T.Matrix4(), scale=new T.Vector3();
  return (snow:Deposit[],extension:number,distance:number,roof:boolean,decks:boolean,rear:boolean)=>{
    const pose=solarPose(extension);
    let n=0;
    for(let i=0;i<snow.length;i++){
      const {depth}=snow[i];
      if(depth<.0001) continue;
      const {kind,side,index,name}=surfaces[i];
      function layer(x:number,y:number,z:number,width:number,length:number,tilt=0,limit=.16){
        // Walkable snow rises past the blocking threshold. Keep clearance
        // limits on glass and moving solar hardware.
        const h=kind==="deck" || kind==="ground" ? Math.min(depth,1.2)/1.8 : Math.min(limit,depth/1.8);
        matrix.makeRotationZ(tilt).scale(scale.set(width,h,length)).setPosition(x,y,z);
        mesh.setMatrixAt(n,matrix);
        coverage.setXY(n++,Math.min(1,.15+Math.sqrt(depth/.085)*.86),i);
      }
      if(kind==="ground"){
        // Whole texture repeats keep drifts stationary as road tiles recycle.
        const z=distance%32;
        layer(0,-4.499,z,380,384);
        for(const x of [0,-28]) layer(x,-4.444,z,21,384);
      } else if(kind==="glass" && roof){
        layer(side*2.25,2*rise+2.382,(index-4.5)*1.5,4.68,1.48,-side*Math.atan(1.36/4.5));
      } else if(kind==="panel" && roof){
        const {x,y}=sectionPosition(pose,side,index);
        const sin=Math.sin(pose.tilt),cos=Math.cos(pose.tilt);
        layer(side*solarRail.x+x*cos-(y+.081)*sin,solarRail.y+x*sin+(y+.081)*cos,
          solarRail.z,2.05,11.67,pose.tilt,index>0 && pose.slide<1 ? .05 : .16);
      } else if(name==="Roof gangway" && roof) layer(0,2*rise+ridgeRise+.023,0,.9,14.96);
      else if(name==="Rear gangway" && rear) layer(0,2*rise+.024,8,8.95,.91);
      else if(name==="Patio" && decks) {
        layer(2.5,.016,-8.5,3.98,1.98);
        layer(3,.012,-10,2.98,.98);
      } else if(name.endsWith("catwalk") && decks) layer(side*5,.023,0,.92,15);
      else if(name.endsWith("wheel deck") && decks) layer(side*7,-rise+.022,0,.91,15);
    }
    mesh.count=n;
    mesh.visible=n>0;
    mesh.instanceMatrix.needsUpdate=coverage.needsUpdate=true;
  };
}
