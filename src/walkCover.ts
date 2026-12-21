import * as T from "three";
import { elevation, rise } from "./model.ts";
import { n, zones, type Tile } from "./walkSnow.ts";
import type { Deposit } from "./snow.ts";

// Batch by cutaway visibility and transform. A tread has a flat snowy top
// and a front skirt. No geometry connects vertically overlapping flights.
export function walkCover(scene:T.Scene) {
  // Only continuous flat supports share a bank. A flight occupies a tile
  // at both elevations but cannot support the edge of either platform.
  const flats=zones.flatMap(s=>s.lower ? [] : s.tiles).filter(t=>!t.inward?.side);
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,alphaTest:.01});
  const layers=(["deck","wheel","rear","top","front","lift"] as const).map(layer=>{
    const xyz:number[]=[],indices:number[]=[],source:number[]=[],skirt:boolean[]=[];
    const fade:number[]=[];
    const edges=new Map<string,number[]>();
    const blocks:{index:number;start:number;end:number;last?:Deposit;version?:number;depth?:number}[]=[];
    function patch(t:Tile,step=-1) {
      const inside=t.inward;
      const flight=step>=0, count=flight?1:n;
      const y0=elevation(t.deck);
      const wheel=flight && layer==="wheel";
      const y=y0+t.trim+(flight?(elevation(t.high)-y0)*(step+(wheel?1:.5))/(t.rows+(wheel?1:0)):0);
      const start=source.length;
      const open=(dx:number,dz:number)=>!flight && !inside && !flats.some(other=>
        other.deck===t.deck && other.x===t.x+dx && other.z===t.z+dz);
      const left=open(-1,0),right=open(1,0),front=open(0,-1),back=open(0,1);
      for(let r=flight?-1:0;r<=count;r++) for(let c=0;c<=n;c++){
        const across=(c/n-.5)*t.size;
        const along=flight ? (step+Math.max(0,r))/t.rows-.5 : r/n-.5;
        const x=t.x+(t.dx ? t.dx*along : across);
        const z=t.z+(t.dx ? across : flight ? t.dz*along : along);
        if(!flight && (r===0 || c===0 || r===n || c===n)){
          // Keep the sheltered shoulders separate from the snow outside
          // a solid wall. Only the doorway itself shares boundary heights.
          const lateral=inside?.z ? c : r;
          const wall=inside?.side && (inside.side<0 ? lateral<n : lateral>0);
          const key=t.deck+":"+x+":"+z+(wall?":room":"");
          if(!edges.has(key)) edges.set(key,[]);
          edges.get(key)!.push(source.length);
        }
        // Round the advancing front and shoulders down to the room floor.
        const inward=inside?.z ? (inside.z>0 ? r : n-r) : (inside?.x===1 ? c : n-c);
        const lateral=inside?.z ? c : r;
        const shoulder=inside?.side===-1 ? lateral : inside?.side===1 ? n-lateral : n;
        const rim=Math.min(left?c:n,right?n-c:n,front?r:n,back?n-r:n);
        fade.push(inside ? Math.min(1,shoulder*.65,(n-inward)*.65) : Math.min(1,rim*.7));
        xyz.push(x,inside || !rim ? y0-.005 : y,z);
        source.push(t.offset+(flight?step:Math.min(n-1,r))*n+Math.min(n-1,c));
        skirt.push(r<0);
        if(c && (flight || r>0) && r>=0){
          const i=source.length-1;
          indices.push(i-n-2,i-1,i,i-n-2,i,i-n-1);
        }
      }
      // Reverse the winding where the ascending axis is mirrored.
      if(t.dx>0 || t.dz<0){
        const faces=(source.length-start-n-1)/(n+1)*n*6;
        for(let j=indices.length-faces;j<indices.length;j+=3){
          const a=indices[j]; indices[j]=indices[j+1]; indices[j+1]=a;
        }
      }
    }
    for(const s of zones){
      const start=source.length;
      for(const t of s.tiles) if(t.layer===layer){
        if(s.lower) for(let i=0;i<t.rows;i++) patch(t,i);
        else patch(t);
      }
      if(source.length>start) blocks.push({index:s.index,start,end:source.length});
    }
    const geo=new T.BufferGeometry();
    const position=new T.Float32BufferAttribute(xyz,3);
    const colors=new T.BufferAttribute(new Float32Array(source.length*4),4);
    geo.setIndex(indices);
    geo.setAttribute("position",position);
    geo.setAttribute("color",colors);
    const normal=new T.BufferAttribute(new Float32Array(source.length*3),3);
    geo.setAttribute("normal",normal);
    // Cache the horizontal stencil once. A missing slope uses two equal
    // indices, including the vertical aprons below each stair.
    const stride=n+1;
    const neighbors=new Uint16Array(source.length*4);
    for(let i=0;i<source.length;i++){
      if(skirt[i]) continue;
      const l=i%stride ? i-1 : i, r=(i+1)%stride ? i+1 : i;
      const axis=xyz[3*l]===xyz[3*r] ? 2 : 0;
      neighbors[4*i+axis]=l;
      neighbors[4*i+axis+1]=r;
      if(i>=stride && i+stride<source.length && !skirt[i-stride] && !skirt[i+stride] &&
          xyz[3*(i+stride)+2]-xyz[3*(i-stride)+2]===2/n){
        neighbors[4*i+2]=i-stride;
        neighbors[4*i+3]=i+stride;
      }
    }
    const seams=[...edges.values()].filter(edge=>edge.length>1);
    // Interpolate tile boundaries in world space, including raised stripes.
    const heights=new Float32Array(source.length);
    const mesh=new T.Mesh(geo,material);
    mesh.frustumCulled=false;
    scene.add(mesh);
    return (snow:Deposit[],shown:boolean,scale:number)=>{
      if(layer==="lift"){
        mesh.scale.y=scale;
        mesh.position.y=-rise*(1-scale);
      }
      mesh.visible=shown && blocks.some(b=>snow[b.index].depth>.0001);
      if(!mesh.visible) return;
      let dirty=false;
      for(const b of blocks){
        const d=snow[b.index];
        if(d===b.last && b.version===d.grid?.revision && d.depth===b.depth) continue;
        b.last=d;
        b.version=d.grid?.revision;
        b.depth=d.depth;
        dirty=true;
        const mean=Math.max(.01,d.depth);
        for(let i=b.start;i<b.end;i++){
          const h=fade[i]*(d.grid?.depth[source[i]] ?? d.depth);
          heights[i]=xyz[i*3+1]+(skirt[i]?0:Math.min(1.2,h)/1.8);
          position.setY(i,heights[i]);
          const tone=skirt[i] ? .68 : .55+.43*Math.min(1,h/mean);
          colors.setXYZW(i,tone*.89,tone*.95,tone,h>.0001?1:0);
        }
      }
      if(!dirty) return;
      for(const edge of seams){
        let sum=0,covered=false;
        for(const i of edge){
          sum+=heights[i];
          if(heights[i]>xyz[3*i+1]+.00005) covered=true;
        }
        const height=sum/edge.length;
        for(const i of edge){
          position.setY(i,height);
          colors.setW(i,covered ? 1 : 0);
        }
      }
      for(let i=0;i<source.length;i++){
        const j=4*i;
        const nx=(position.getY(neighbors[j])-position.getY(neighbors[j+1]))*n*.5;
        const nz=(position.getY(neighbors[j+2])-position.getY(neighbors[j+3]))*n*.5;
        const k=1/Math.sqrt(1+nx*nx+nz*nz);
        normal.setXYZ(i,nx*k,k,nz*k);
      }
      position.needsUpdate=colors.needsUpdate=normal.needsUpdate=true;
    };
  });
  return (snow:Deposit[],decks:boolean,rear:boolean,top:boolean,scale:number)=>{
    layers[0](snow,decks,1);
    layers[1](snow,true,1);
    layers[2](snow,rear,1);
    layers[3](snow,top,1);
    layers[4](snow,true,1);
    layers[5](snow,true,scale);
  };
}
