import {verticalScale} from "./worldScale.ts";
import {snowTerrainGLSL,type Land} from "./relief.ts";
import * as T from "three";
import {width,height,type GroundTracks,type Patches} from "./groundTracks.ts";

// A fixed-height perimeter meets flat snow and every neighbouring LOD
// without stitching. Interior vertices sample the actual cell centres.
export function patchGeometry(b:Patches){
  const n=b.n,geo=new T.InstancedBufferGeometry();
  const points:number[]=[],indices:number[]=[];
  for(let r=0;r<n;r++) for(let c=0;c<n;c++){
    const k=r*n+c;
    points.push((c+.5)/n-.5,0,(r+.5)/n-.5);
    if(c && r) indices.push(k-n-1,k-1,k,k,k-n,k-n-1);
  }
  const rim=n*n;
  points.push(-.5,0,-.5,.5,0,-.5,.5,0,.5,-.5,0,.5);
  const corners=[0,n-1,rim-1,rim-n],steps=[1,n,-1,-n];
  for(let side=0;side<4;side++){
    let a=rim+side,k=corners[side];
    const d=steps[side];
    // Short rim triangles keep the sides of close prints local.
    if(n===8){
      const corner=a;
      for(let j=0;j<n;j++){
        const next=points.length/3;
        points.push(side===1 ? .49 : side===3 ? -.49 : points[k*3],0,
                    side===0 ? -.49 : side===2 ? .49 : points[k*3+2]);
        indices.push(a,k,next);
        if(j) indices.push(corner,a,next);
        if(j<n-1) indices.push(next,k,k+d);
        a=next;
        if(j<n-1) k+=d;
      }
      indices.push(corner,a,rim+(side+1)%4);
    } else {
      for(let i=0;i<n-1;i++,k+=d) indices.push(a,k,k+d);
    }
    indices.push(a,k,rim+(side+1)%4);
  }
  geo.setAttribute("position",new T.Float32BufferAttribute(points,3));
  geo.setAttribute("centerXZ",new T.InstancedBufferAttribute(b.centers,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Merge untouched cells along each row, splitting at road edges. The
// flat and detailed meshes meet at identical positions even with MSAA.
export function flatGeometry(tracks:GroundTracks,mapped=false){
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute([0,0,0,0,0,1,1,0,1,1,0,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  geo.computeVertexNormals();
  const edges=[-190,-38,-17,-10,11,190];
  // At most one run per alternating pair, plus the five road bands.
  const runs=new T.InstancedBufferAttribute(new Int16Array((mapped ? 380*384 : (width/2+5)*height+14)*4),4);
  geo.setAttribute("bounds",runs);
  function rebuild(){
    let count=0;
    function run(a:number,b:number,c:number,d:number){
      if(!mapped) return runs.setXYZW(count++,a,b,c,d);
      // Long merged snow rows need intermediate samples on a hillside.
      const step=a>=-17 && b<=11 ? 1 : 2;
      for(let z=c;z<d;z+=step) for(let x=a;x<b;x+=step)
        runs.setXYZW(count++,x,Math.min(x+step,b),z,Math.min(z+step,d));
    }
    for(let band=0;band<5;band++){
      const left=edges[band],right=edges[band+1];
      if(band && !mapped) run(left,left,-192,192);
      run(left,right,-192,-height/2);
      for(let z=-height/2;z<height/2;z++){
        let start=left;
        const row=(z+height/2)*width+width/2;
        for(let x=Math.max(left,-width/2);x<Math.min(right,width/2);x++){
          if(!tracks.slots[row+x]) continue;
          if(start<x) run(start,x,z,z+1);
          start=x+1;
        }
        if(start<right) run(start,right,z,z+1);
      }
      run(left,right,height/2,192);
    }
    geo.instanceCount=count;
    runs.clearUpdateRanges();
    runs.addUpdateRange(0,count*4);
    runs.needsUpdate=true;
  }
  return {geo,rebuild};
}

export function groundCover(scene:T.Scene,tracks:GroundTracks,grain:T.DataTexture,land?:Land){
  const snow=new T.Vector4();
  function material(b?:Patches,map?:T.DataTexture){
    const mat=new T.MeshLambertMaterial({color:0xe3f0ff,flatShading:true});
    const count=b ? b.n*b.n : 0;
    mat.customProgramCacheKey=()=>"terrain"+count+!!land;
    mat.onBeforeCompile=shader=>{
      if(land) {
        shader.uniforms.heights={value:land.samples};
        shader.uniforms.toMap={value:land.toMap};
        shader.uniforms.gridOrigin={value:land.gridOrigin};
      }
      shader.uniforms.snow={value:snow};
      shader.uniforms.grain={value:grain};
      if(map) shader.uniforms.field={value:map};
      const common="uniform vec4 snow; varying vec3 groundUV;\n";
      shader.vertexShader=common+(land?snowTerrainGLSL:"")+(b ? "attribute vec2 centerXZ; uniform sampler2D field;\n" : "attribute vec4 bounds;\n")+
        shader.vertexShader.replace("#include <begin_vertex>",`
          #include <begin_vertex>
          float relief=0.;
          ${b ? `
            transformed.xz+=centerXZ;
            transformed.z+=snow.z;
            transformed.y=abs(centerXZ.x)<=10. || abs(centerXZ.x+28.)<=10. ? -4.444 : -4.499;
            if(gl_VertexID<${count}){
              int k=gl_InstanceID*${count}+gl_VertexID;
              relief=(texelFetch(field,ivec2(k%256,k/256),0).r*255.-128.)/128.;
            }
          ` : `
            transformed.xz=mix(bounds.xz,bounds.yw,position.xz)-.5;
            transformed.z+=snow.z;
            bool road=abs(bounds.x)<=10. || abs(bounds.x+28.)<=10.;
            transformed.y=road ? -4.444 : -4.499;
            if(bounds.x==bounds.y)
              transformed.y=mix(-4.499,-4.444,road ? position.x : 1.-position.x);
          `}
          ${land ? `
            vec2 mapXZ=(toMap*vec4(transformed,1.)).xz;
            transformed.y=-4.39+${verticalScale.toFixed(8)}*(landY(mapXZ)-landY(toMap[3].xz));
          ` : ""}
          transformed.y+=snow.x+relief*min(.12/1.8,snow.x*.65);
          groundUV=vec3(transformed.xz,relief);
        `);
      shader.fragmentShader=common+"uniform sampler2D grain;\n"+
        shader.fragmentShader.replace("#include <normal_fragment_begin>",`
          #include <normal_fragment_begin>
          normal=normalize(mix(normal,viewMatrix[1].xyz,.4));
        `).replace("#include <color_fragment>",`
          #include <color_fragment>
          vec2 p=groundUV.xy-vec2(0.,snow.w);
          float mottling=texture2D(grain,p*.125).r;
          float mask=.45*texture2D(grain,p*.03125).r+.35*mottling+.2*texture2D(grain,p*.5).r;
          if(mask>snow.y) discard;
          diffuseColor.rgb*=(.87+.18*mottling)*(1.+.32*min(0.,groundUV.z));
        `);
    };
    return mat;
  }
  const rows=flatGeometry(tracks);
  const flat=new T.Mesh(rows.geo,material());
  flat.frustumCulled=false;
  flat.receiveShadow=true;
  scene.add(flat);
  const layers=tracks.batches.map(b=>{
    const map=new T.DataTexture(b.samples,256,b.samples.length/256,T.RedFormat);
    const geo=patchGeometry(b),mesh=new T.Mesh(geo,material(b,map));
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    scene.add(mesh);
    return {b,map,geo,mesh};
  });
  return (depth:number,distance:number)=>{
    land?.snowCover(depth);
    flat.visible=depth>=.0001;
    snow.set(Math.min(depth,1.2)/1.8,Math.min(1,.15+Math.sqrt(depth/.085)*.86),tracks.scroll,distance%32);
    if(tracks.changed){
      rows.rebuild();
      tracks.changed=false;
    }
    for(const {b,map,geo,mesh} of layers){
      mesh.visible=flat.visible && b.count>0;
      geo.instanceCount=b.count;
      if(!b.dirty || !mesh.visible) continue;
      // Compaction and snowfall change samples without moving the patches.
      if(b.centersDirty){
        const centers=geo.getAttribute("centerXZ") as T.InstancedBufferAttribute;
        centers.clearUpdateRanges();
        centers.addUpdateRange(0,b.count*2);
        centers.needsUpdate=true;
        b.centersDirty=false;
      }
      map.needsUpdate=true;
      b.dirty=false;
    }
  };
}
