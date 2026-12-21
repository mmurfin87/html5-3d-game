import * as T from "three";
import {cells,floridaGrid,spacing} from "./elevationTiles.ts";
import {mapMetres} from "./worldScale.ts";

const {columns,rows,eastOrigin,southOrigin}=floridaGrid;
const step=spacing/mapMetres;
// The road window center can be half a road tile from the camera. Keep
// coverage past the 13.68 km far plane even before the next window arrives.
const radius=6;
const nx=(columns-1)/cells,nz=(rows-1)/cells;

// Reuse a scratch plane with one extra cell on each available side. Three
// accumulates the same incident triangles in the same order as the full DEM.
export function terrainMeshes(material:T.Material,heights:Float32Array){
  const root=new T.Group();
  const patches=new Map<string,T.Mesh<T.PlaneGeometry>>();
  const scratch=new Map<string,T.PlaneGeometry>();
  function fill(x:number,z:number,geometry:T.PlaneGeometry){
    const left=Number(x>0),top=Number(z>0);
    const w=cells+1+left+Number(x<nx-1),h=cells+1+top+Number(z<nz-1);
    const key=w+"_"+h;
    let halo=scratch.get(key);
    if(!halo){
      halo=new T.PlaneGeometry(1,1,w-1,h-1);
      scratch.set(key,halo);
    }
    for(let j=0;j<h;j++) for(let i=0;i<w;i++){
      const a=x*cells+i-left,b=z*cells+j-top;
      halo.attributes.position.setXYZ(j*w+i,(a-eastOrigin)*step,heights[b*columns+a],(b-southOrigin)*step);
    }
    halo.computeVertexNormals();
    for(const name of ["position","normal"]){
      const dst=geometry.attributes[name] as T.BufferAttribute;
      const src=halo.attributes[name] as T.BufferAttribute;
      for(let j=0;j<=cells;j++) for(let i=0;i<=cells;i++)
        dst.copyAt(j*(cells+1)+i,src,(j+top)*w+i+left);
      dst.needsUpdate=true;
    }
    geometry.boundingSphere=null;
  }

  function move(east:number,south:number,dirty:number[]){
    const center=(n:number,origin:number,count:number)=>
      Math.max(0,Math.min(count-1,Math.floor((n/spacing+origin)/cells)));
    const cx=center(east,eastOrigin,nx),cz=center(south,southOrigin,nz);
    const wanted=new Set<string>();
    for(let x=Math.max(0,cx-radius);x<=Math.min(nx-1,cx+radius);x++)
      for(let z=Math.max(0,cz-radius);z<=Math.min(nz-1,cz+radius);z++)
        wanted.add(x+"_"+z);
    const changed=new Set<string>();
    for(const n of dirty){
      const i=n%columns,j=Math.floor(n/columns);
      // A changed sample one cell inside a neighbor affects the shared normal.
      for(let x=Math.floor((i-2)/cells);x<=Math.floor((i+1)/cells);x++)
        for(let z=Math.floor((j-2)/cells);z<=Math.floor((j+1)/cells);z++)
          changed.add(x+"_"+z);
    }
    for(const [key,mesh] of patches) if(!wanted.has(key)){
      root.remove(mesh);
      mesh.geometry.dispose();
      patches.delete(key);
    }
    for(const key of wanted){
      const existing=patches.get(key);
      if(existing && !changed.has(key)) continue;
      const [x,z]=key.split("_").map(Number);
      const geometry=existing?.geometry??new T.PlaneGeometry(1,1,cells,cells);
      fill(x,z,geometry);
      if(!existing){
        const mesh=new T.Mesh(geometry,material);
        mesh.receiveShadow=true;
        mesh.name=key;
        patches.set(key,mesh);
        root.add(mesh);
      }
    }
  }
  return {root,patches,move};
}
