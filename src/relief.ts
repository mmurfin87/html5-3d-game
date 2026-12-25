import {asked,source} from "./mapFiles.ts";
import {terrainMeshes} from "./terrainMeshes.ts";
import * as T from "three";

import {block,spacing,cells,floridaGrid,ElevationWindow} from "./elevationTiles.ts";
export {floridaGrid};
const standardGrid={columns:385,rows:465,eastOrigin:160,southOrigin:304};


export function elevationGrid(buffer: ArrayBuffer, grid=standardGrid) {
  const {columns,rows,eastOrigin,southOrigin}=grid;
  if (buffer.byteLength !== columns*rows*2) throw new Error("Incomplete elevation grid");
  const heights = new Uint16Array(buffer);
  function elevation(east: number, south: number) {
    const x = T.MathUtils.clamp(east/spacing+eastOrigin,0,columns-1);
    const z = T.MathUtils.clamp(south/spacing+southOrigin,0,rows-1);
    const i = Math.min(Math.floor(x),columns-2), j = Math.min(Math.floor(z),rows-2);
    const at = (row:number) => T.MathUtils.lerp(heights[row*columns+i],heights[row*columns+i+1],x-i);
    return T.MathUtils.lerp(at(j),at(j+1),z-j);
  }
  return {heights,elevation,...grid};
}

const step = spacing/1.8;
export type Land = ReturnType<typeof landscape>;
type Grid=typeof standardGrid;

// The height of the ground between samples, where `y` is the height at each one.
// The plane's index buffer divides each square along its NE–SW diagonal, so
// everything resting on the mesh uses the same two planes.
export function surface(y:(i:number,j:number)=>number,{columns,rows,eastOrigin,southOrigin}:Grid) {
  return (x:number,z:number)=>{
    const u=T.MathUtils.clamp(x/step+eastOrigin,0,columns-1);
    const v=T.MathUtils.clamp(z/step+southOrigin,0,rows-1);
    const i=Math.min(columns-2,Math.floor(u)), j=Math.min(rows-2,Math.floor(v));
    const a=u-i,b=v-j;
    return a+b<=1 ? (1-a-b)*y(i,j)+a*y(i+1,j)+b*y(i,j+1)
      : (a+b-1)*y(i+1,j+1)+(1-b)*y(i+1,j)+(1-a)*y(i,j+1);
  };
}
// The same for a streamed map, with nothing to draw.
export function streamedSurface(stream:ElevationWindow,grid:Grid=floridaGrid) {
  return surface((i,j)=>(stream.at(i,j)-stream.datum)/1.8,grid);
}

export function landscape(buffer:ArrayBuffer|ElevationWindow,color=0xb59a78,grid=standardGrid) {
  const {columns,rows,eastOrigin,southOrigin}=grid;
  const stream=buffer instanceof ElevationWindow?buffer:undefined;
  const heights=buffer instanceof ElevationWindow?undefined:elevationGrid(buffer,grid).heights;
  const datum=stream?.datum??heights![southOrigin*columns+eastOrigin];
  const y=(i:number,j:number)=>((stream?stream.at(i,j):heights![j*columns+i])-datum)/1.8;
  const height=surface(y,grid);
  const material=new T.MeshLambertMaterial({color,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 land;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nland=position;');
    shader.fragmentShader=`
      varying vec3 land;
      float hashLand(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noiseLand(vec2 p) {
        vec2 f=smoothstep(vec2(0.),vec2(1.),fract(p)), i=floor(p);
        return mix(mix(hashLand(i),hashLand(i+vec2(1,0)),f.x),
                   mix(hashLand(i+vec2(0,1)),hashLand(i+1.),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float field=noiseLand(land.xz*.034);
      float grain=noiseLand(land.xz*.32);
      float stone=smoothstep(.004,.10,1.-abs(normalize(cross(dFdx(land),dFdy(land))).y));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.58,.61,.69),stone);
      diffuseColor.rgb*=.74+.32*field+.2*grain;
    `);
  };
  function resident(){
    const geometry=new T.PlaneGeometry((columns-1)*step,(rows-1)*step,columns-1,rows-1);
    geometry.rotateX(-Math.PI/2);
    const p=geometry.attributes.position as T.BufferAttribute;
    for(let j=0;j<rows;j++) for(let i=0;i<columns;i++)
      p.setXYZ(j*columns+i,(i-eastOrigin)*step,y(i,j),(j-southOrigin)*step);
    geometry.computeVertexNormals();
    const mesh=new T.Mesh(geometry,material);
    mesh.receiveShadow=true;
    return mesh;
  }
  // Reuse one local texture and uniform object across shader recompiles and
  // moves. Its center follows the road window in integer DEM coordinates.
  const width=stream?cells+1:columns,depth=stream?cells+1:rows;
  const gridOrigin=new T.Vector2(eastOrigin,southOrigin);
  const textureData=new Float32Array(width*depth);
  const samples=new T.DataTexture(textureData,width,depth,T.RedFormat,T.FloatType);
  function updateSnow(left:number,top:number){
    for(let j=0;j<depth;j++) for(let i=0;i<width;i++)
      textureData[j*width+i]=y(left+i,top+j);
    gridOrigin.set(eastOrigin-left,southOrigin-top);
    samples.needsUpdate=true;
  }
  if(!stream) updateSnow(0,0);
  const tiles=stream?terrainMeshes(material,y):undefined;
  const mesh=tiles?.root??resident();
  // Beyond the detailed track patches the same deposit still covers
  // terrain and pavement. Tint shared materials once per depth change.
  const surfaces=new Map([[material.color,material.color.clone()]]);
  const snow=new T.Color(0xe3f0ff);
  let last=0;
  function snowCover(depth:number) {
    if(depth===last) return;
    last=depth;
    const amount=T.MathUtils.smoothstep(depth,0,.035);
    for(const [color,base] of surfaces) color.copy(base).lerp(snow,amount);
  }
  function refresh(dirty:number[],east:number,south:number){
    const left=T.MathUtils.clamp(Math.round(east/spacing)+eastOrigin-(width-1)/2,0,columns-width);
    const top=T.MathUtils.clamp(Math.round(south/spacing)+southOrigin-(depth-1)/2,0,rows-depth);
    updateSnow(left,top);
    tiles?.move(east,south,dirty);
  }
  return {height,mesh,tiles,samples,stream,refresh,gridOrigin,toMap:new T.Matrix4(),surfaces,snowCover};
}

// The heights of a streamed map, loaded a window at a time.
export async function elevationStream(region:string) {
  const root="./maps/"+region+"/terrain/";
  const manifest=await (await source.read(root+"manifest.json")).json();
  for(const [k,v] of Object.entries({...floridaGrid,spacing,cells,block}))
    if(manifest[k]!==v) throw Error("Incompatible terrain grid");
  const read=async(key:string,signal?:AbortSignal)=>{
    const response=await source.read(root+manifest.version+"/"+key+".bin",signal);
    if(!response.ok) throw Error("Elevation request failed "+key);
    return response.arrayBuffer();
  };
  if(!Number.isFinite(manifest.datum)) throw Error("Missing terrain datum");
  return new ElevationWindow(manifest.datum,read);
}

export async function loadLandscape(region:"i4west"|"tampa"|"beatty"|"orlando"|"breckenridge"="beatty") {
  if(region==="i4west" || region==="tampa" || region==="orlando" && asked().get("stream")==="1"){
    try{
      return landscape(await elevationStream(region),0x799255,floridaGrid);
    }catch(error){
      if(region==="i4west" || region==="tampa") throw error;
      console.warn("Using resident Orlando elevation",error);
    }
  }
  const url=region==="orlando" ? new URL("./orlando-dem.bin",import.meta.url)
    : region==="breckenridge" ? new URL("./breckenridge-dem.bin",import.meta.url)
    : new URL("./beatty-dem.bin",import.meta.url);
  const response=await fetch(url);
  if(!response.ok) throw new Error(response.statusText);
  return landscape(await response.arrayBuffer(),region==="orlando"?0x799255:region==="breckenridge"?0x61704c:undefined,region==="orlando"?floridaGrid:standardGrid);
}

// Cut each OSM triangle at every grid edge and diagonal it crosses. Merely
// lifting its original vertices would leave long chords across valleys.
export function drape(source:T.BufferGeometry, transform:T.Matrix4, height:Land["height"]) {
  const positions=source.attributes.position, index=source.index;
  const out:number[]=[];
  function cut(poly:T.Vector3[],axis:number) {
    if(axis===3) {
      for(let i=2;i<poly.length;i++) for(const p of [poly[0],poly[i-1],poly[i]])
        out.push(p.x,p.y+height(p.x,p.z),p.z);
      return;
    }
    const coord=(p:T.Vector3)=>axis===0?p.x:axis===1?p.z:p.x+p.z;
    let min=Infinity,max=-Infinity;
    for(const p of poly) { min=Math.min(min,coord(p)); max=Math.max(max,coord(p)); }
    const first=Math.floor((min+1e-6)/step)+1,last=Math.ceil((max-1e-6)/step)-1;
    if(first>last) return cut(poly,axis+1);
    const boundary=Math.floor((first+last)/2)*step;
    const left:T.Vector3[]=[],right:T.Vector3[]=[];
    let a=poly[poly.length-1];
    for(const b of poly) {
      const u=coord(a)-boundary,v=coord(b)-boundary;
      if(u*v<0) {
        const crossing=a.clone().lerp(b,u/(u-v));
        left.push(crossing); right.push(crossing);
      }
      if(v<=0) left.push(b);
      if(v>=0) right.push(b);
      a=b;
    }
    cut(left,axis); cut(right,axis);
  }
  const point=(i:number)=>new T.Vector3().fromBufferAttribute(positions,index?index.getX(i):i).applyMatrix4(transform);
  for(let i=0;i<(index?.count??positions.count);i+=3) cut([point(i),point(i+1),point(i+2)],0);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(out,3));
  geometry.computeVertexNormals();
  return geometry;
}

// Sample in game units relative to the vehicle, just like the CPU surface.
export const snowTerrainGLSL=`
  uniform sampler2D heights;
  uniform mat4 toMap;
  uniform vec2 gridOrigin;
  float landY(vec2 p) {
    ivec2 size=textureSize(heights,0);
    vec2 uv=clamp(p/${step}+gridOrigin,vec2(0.),vec2(size-1));
    ivec2 i=min(ivec2(uv),size-2);
    vec2 f=uv-vec2(i);
    float a=texelFetch(heights,i+ivec2(1,0),0).r;
    float b=texelFetch(heights,i+ivec2(0,1),0).r;
    float d=1.-f.x-f.y;
    if(d>=0.) return a*f.x+b*f.y+d*texelFetch(heights,i,0).r;
    return a*(1.-f.y)+b*(1.-f.x)-d*texelFetch(heights,i+ivec2(1),0).r;
  }
`;
