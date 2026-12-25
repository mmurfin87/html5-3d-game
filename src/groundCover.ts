import {verticalScale} from "./worldScale.ts";
import {snowTerrainGLSL,type Land} from "./relief.ts";
import * as T from "three";
import {width,height,type GroundTracks,type Patches} from "./groundTracks.ts";

// Keep sample centres and add a shared vertex at each edge crossing.
export function patchGeometry(b:Patches){
  const n=b.n,geo=new T.InstancedBufferGeometry();
  const points:number[]=[],indices:number[]=[];
  const axis=(i:number)=>Math.max(-.5,Math.min(.5,(i-.5)/n-.5));
  const stride=n+2;
  for(let r=0;r<stride;r++) for(let c=0;c<stride;c++){
    const k=r*stride+c;
    points.push(axis(c),0,axis(r));
    if(c && r) indices.push(k-stride-1,k-1,k,k,k-stride,k-stride-1);
  }
  geo.setAttribute("position",new T.Float32BufferAttribute(points,3));
  geo.setAttribute("centerXZ",new T.InstancedBufferAttribute(b.centers,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// How far the sheet reaches over a map, sideways and along the road, and
// how wide a margin it fades out over.
const mappedSide=190,mappedReach=192,rimWidth=24;

// Merge untouched cells along each row, splitting at road edges. The
// flat and detailed meshes meet at identical positions even with MSAA.
export function flatGeometry(tracks:GroundTracks,mapped=false,reach=mappedReach){
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute([0,0,0,0,0,1,1,0,1,1,0,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  geo.computeVertexNormals();
  const side=reach>mappedReach?reach:mappedSide;
  const edges=[-side,-38,-17,-10,11,side];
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
      if(band && !mapped) run(left,left,-reach,reach);
      run(left,right,-reach,-height/2);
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
      run(left,right,height/2,reach);
    }
    geo.instanceCount=count;
    runs.clearUpdateRanges();
    runs.addUpdateRange(0,count*4);
    runs.needsUpdate=true;
  }
  return {geo,rebuild};
}

// A building near someone on foot: where the corner of its grid is, which way
// its columns run, and which of its cells have a floor.
export type Sheltered={x:number;z:number;ux:number;uz:number;outline:{columns:number;rows:number;has(i:number,j:number):boolean}};

export function groundCover(scene:T.Scene,tracks:GroundTracks,grain:T.DataTexture,land?:Land){
  const snow=new T.Vector4(),pack={value:0};
  // Floors that snow must not cover: a corner and direction, then the size.
  // Only the cells with a floor are kept clear, not the whole of the grid, or
  // a forecourt between two wings would be bare.
  const indoors={value:Array.from({length:4},()=>new T.Vector4())};
  const nowhere=new T.DataTexture(new Uint8Array(1),1,1,T.RedFormat);
  nowhere.needsUpdate=true;
  const floorPlans=[{value:nowhere},{value:nowhere}];
  const plans=new Map<Sheltered["outline"],T.DataTexture>();
  function floorPlan(outline:Sheltered["outline"]){
    let plan=plans.get(outline);
    if(!plan){
      const {columns,rows}=outline,cells=new Uint8Array(columns*rows);
      for(let j=0;j<rows;j++) for(let i=0;i<columns;i++) if(outline.has(i,j)) cells[j*columns+i]=255;
      plan=new T.DataTexture(cells,columns,rows,T.RedFormat);
      plan.needsUpdate=true;
      plans.set(outline,plan);
    }
    return plan;
  }
  function material(b?:Patches,map?:T.DataTexture){
    const mat=new T.MeshLambertMaterial({color:0xe3f0ff,flatShading:true});
    const stride=b ? b.n+2 : 0,count=stride*stride;
    mat.customProgramCacheKey=()=>"terrain"+count+!!land;
    mat.onBeforeCompile=shader=>{
      if(land) {
        shader.uniforms.heights={value:land.samples};
        shader.uniforms.toMap={value:land.toMap};
        shader.uniforms.gridOrigin={value:land.gridOrigin};
      }
      shader.uniforms.snow={value:snow};
      shader.uniforms.pack=pack;
      shader.uniforms.indoors=indoors;
      shader.uniforms.floorPlan0=floorPlans[0];
      shader.uniforms.floorPlan1=floorPlans[1];
      shader.uniforms.grain={value:grain};
      if(map) shader.uniforms.field={value:map};
      const common="uniform vec4 indoors[4]; uniform vec4 snow; uniform float pack; varying vec3 groundUV; varying vec3 basePosition; varying vec2 slope; varying float rim;\n";
      shader.vertexShader=common+(land?snowTerrainGLSL:"")+(b ? "attribute vec2 centerXZ; uniform highp sampler2D field; float sampleHeight(int k){return texelFetch(field,ivec2(k%256,k/256),0).r/128.;}\n" : "attribute vec4 bounds;\n")+
        shader.vertexShader.replace("#include <begin_vertex>",`
          #include <begin_vertex>
          float relief=0.;
          rim=1.;
          ${b ? `
            transformed.xz+=centerXZ;
            transformed.z+=snow.z;
            transformed.y=abs(centerXZ.x)<=10. || abs(centerXZ.x+28.)<=10. ? -4.444 : -4.499;
            int k=gl_InstanceID*${count}+gl_VertexID;
            relief=sampleHeight(k);
            int col=gl_VertexID%${stride}, row=gl_VertexID/${stride};
            int left=min(col,1), right=min(${stride-1}-col,1);
            int back=min(row,1), ahead=min(${stride-1}-row,1);
            vec2 delta=vec2(sampleHeight(k+right)-sampleHeight(k-left),
                            sampleHeight(k+ahead*${stride})-sampleHeight(k-back*${stride}));
            vec2 span=vec2(col==0 || col==${stride-1} ? .5 : col==1 || col==${stride-2} ? 1.5 : 2.,
                           row==0 || row==${stride-1} ? .5 : row==1 || row==${stride-2} ? 1.5 : 2.);
            slope=delta*${stride-2}./span;
          ` : `
            slope=vec2(0.);
            transformed.xz=mix(bounds.xz,bounds.yw,position.xz)-.5;
            ${land ? `rim=smoothstep(0.,${rimWidth}.,min(${mappedSide}.-abs(transformed.x+.5),${mappedReach}.-abs(transformed.z+.5)));` : ""}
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
          basePosition=transformed;
          // Tracks press into the visible surface. Shoveled pits are measured
          // from the true surface, which can be higher than the visible limit.
          float press=max(relief,-1.)*min(.12/1.8,snow.x*.65);
          float pit=min(relief+1.,0.)*.12/1.8;
          // The sheet thins out where it ends, well away from the vehicle,
          // down onto ground that is only tinted.
          transformed.y+=rim*(pit<0. ? min(snow.x+press,max(0.,pack+press+pit)) : snow.x+press);
          groundUV=vec3(transformed.xz,relief);
        `);
      shader.fragmentShader=common+`uniform sampler2D grain; uniform sampler2D floorPlan0, floorPlan1;
        bool floored(vec4 corner,vec4 size,sampler2D plan){
          vec2 q=groundUV.xy-corner.xy;
          vec2 cell=vec2(dot(q,corner.zw),dot(q,vec2(-corner.w,corner.z)));
          return all(greaterThan(cell,vec2(0.))) && all(lessThan(cell,size.xy)) && texelFetch(plan,ivec2(cell),0).r>.5;
        }
        `+
        shader.fragmentShader.replace("#include <normal_fragment_begin>",`
          #include <normal_fragment_begin>
          vec3 base=normalize(cross(dFdx(basePosition),dFdy(basePosition)));
          base.xz-=slope*base.y*min(.12/1.8,snow.x*.65);
          normal=normalize(mix(mat3(viewMatrix)*normalize(base),viewMatrix[1].xyz,.4));
        `).replace("#include <color_fragment>",`
          #include <color_fragment>
          if(floored(indoors[0],indoors[1],floorPlan0) || floored(indoors[2],indoors[3],floorPlan1)) discard;
          vec2 p=groundUV.xy-vec2(0.,snow.w);
          float mottling=texture2D(grain,p*.125).r;
          float mask=.45*texture2D(grain,p*.03125).r+.35*mottling+.2*texture2D(grain,p*.5).r;
          if(mask>snow.y*rim) discard;
          diffuseColor.rgb*=(.87+.18*mottling)*(1.+.32*clamp(groundUV.z,-1.,0.));
        `);
    };
    return mat;
  }
  // Nothing beyond the highway is tinted, so its snow has to reach a long way.
  // Over a map the rows are cut short enough to lie on the ground between samples.
  const rows=flatGeometry(tracks,!!land,land?mappedReach:4096);
  const flat=new T.Mesh(rows.geo,material());
  flat.frustumCulled=false;
  flat.receiveShadow=true;
  scene.add(flat);
  const layers=tracks.batches.map(b=>{
    const rows=Math.ceil(b.centers.length/2*(b.n+2)**2/256);
    const data=new Float32Array(rows*256);
    const map=new T.DataTexture(data,256,rows,T.RedFormat,T.FloatType);
    const geo=patchGeometry(b),mesh=new T.Mesh(geo,material(b,map));
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    scene.add(mesh);
    return {b,map,geo,mesh,data};
  });
  function shelter(floors:readonly Sheltered[]){
    for(let i=0;i<2;i++){
      const f=floors[i];
      indoors.value[2*i].set(f?.x??0,f?.z??0,f?.ux??1,f?.uz??0);
      indoors.value[2*i+1].set(f?.outline.columns??0,f?.outline.rows??0,0,0);
      floorPlans[i].value=f ? floorPlan(f.outline) : nowhere;
    }
    for(const [outline,plan] of plans) if(floorPlans.every(p=>p.value!==plan)){
      plan.dispose();
      plans.delete(outline);
    }
  }
  return Object.assign((depth:number,distance:number)=>{
    land?.snowCover(depth);
    flat.visible=depth>=.0001;
    pack.value=depth/1.8;
    snow.set(Math.min(depth,1.2)/1.8,Math.min(1,.15+Math.sqrt(depth/.085)*.86),tracks.scroll,distance%32);
    if(tracks.changed){
      rows.rebuild();
      tracks.changed=false;
    }
    // A change can affect the corners of a neighbouring detail level.
    const refresh=tracks.batches.some(b=>b.dirty);
    for(const {b,map,geo,mesh,data} of layers){
      mesh.visible=flat.visible && b.count>0;
      geo.instanceCount=b.count;
      if(!refresh || !flat.visible) continue;
      b.dirty=false;
      if(!b.count) continue;
      const n=b.n;
      let k=0;
      for(let i=0;i<b.count;i++){
        const x=b.centers[2*i],z=b.centers[2*i+1];
        for(let r=-1;r<=n;r++) for(let c=-1;c<=n;c++){
          data[k++]=tracks.vertex(x,z,n,c,r);
        }
      }
      // Compaction and snowfall change samples without moving the patches.
      if(b.centersDirty){
        const centers=geo.getAttribute("centerXZ") as T.InstancedBufferAttribute;
        centers.clearUpdateRanges();
        centers.addUpdateRange(0,b.count*2);
        centers.needsUpdate=true;
        b.centersDirty=false;
      }
      map.needsUpdate=true;
    }
  },{shelter});
}
