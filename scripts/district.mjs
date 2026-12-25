import {decode} from "@msgpack/msgpack";
import {readFile} from "node:fs/promises";
import {inflateSync} from "node:zlib";
import {vectorRuns} from "../src/binaryMap.ts";
import {floridaGrid} from "../src/elevationTiles.ts";
import * as T from "three";
import {profiles} from "../src/interchange.ts";

import {intersected,tileIndex} from "../src/roadTiles.ts";
import {cellMetres} from "../src/worldScale.ts";
import {compile} from "./blueprint.mjs";

function tags(bytes){
  const unescape=s=>s.replace(/%([a-f0-9]+)%/gi,(_,v)=>String.fromCodePoint(parseInt(v,16)));
  return Object.fromEntries(new TextDecoder().decode(bytes).split(",").map(t=>{
    const i=t.indexOf("=");
    return [unescape(t.slice(0,i)),unescape(t.slice(i+1))];
  }));
}
function* records(blocks){
  for(const b of blocks) yield* vectorRuns(inflateSync(b.subarray(16)));
}
export async function district(path){
  const data=decode(await readFile(path));
  const {lon,lat}=data;
  const east=111195*Math.cos(lat*Math.PI/180);
  const project=([,x,y])=>new T.Vector3((x-lon)*east/1.8,0,(lat-y)*111195/1.8);
  const ways=new Map(),roads=[];
  for(const run of records(data.roads)){
    if(!ways.has(run.road)) ways.set(run.road,{tags:tags(run.tags),nodes:new Map(),edges:new Set()});
    const {nodes,edges}=ways.get(run.road);
    for(let i=1;i<run.points.length;i++) edges.add(run.ordinal+i-1);
    run.points.forEach((p,i)=>nodes.set(run.ordinal+i,p));
  }
  for(const [id,{tags:t,nodes,edges}] of ways){
    if(["no","private"].includes(t.access)||t.area==="yes") continue;
    const ordinals=[...nodes.keys()].sort((a,b)=>a-b);
    for(let i=0,j;i<ordinals.length;i=j){
      j=i+1;
      while(j<ordinals.length && edges.has(ordinals[j-1])) j++;
      const points=ordinals.slice(i,j).map(k=>nodes.get(k));
      if(points.length<2) continue;
      const curve=new T.CatmullRomCurve3(points.map(project));
      curve.arcLengthDivisions=points.length*80;
      if(!(curve.getLength()>.01)) continue;
      const kind=t.highway==="living_street"?"residential":t.highway;
      const name=t.ref||t.name||(kind.endsWith("_link")?"Ramp":kind);
      const layer=t.bridge && t.bridge!=="no"?Math.min(2,Math.max(1,Number(t.layer)||1)):0;
      const lanes=Math.min(8,Math.max(1,parseInt(t.lanes)|| (kind.endsWith("_link")?1:2)));
      const attrs={...t,highway:kind,name,oneway:t.oneway??(kind.startsWith("motorway")||t.junction==="roundabout"?"yes":"no"),
        sections:JSON.stringify([[0,points.length-1,lanes,layer]])};
      const key=id+"@"+ordinals[i];
      roads.push({curve,kind,name,key,width:(lanes*3.65+2.4)/1.8,way:{id:String(id),tags:attrs,points}});
    }
  }
  return {roads,data,project};
}

// Resample from the statewide 75 m grid into the district projection.
function elevation(data){
  const {columns,rows,eastOrigin,southOrigin}=floridaGrid;
  const heights=new Uint16Array(columns*rows);
  const c=Math.cos(28.291974*Math.PI/180);
  const ox=(data.lon+81.4078027)*111195*c/75,oz=(28.291974-data.lat)*111195/75;
  const ratio=c/Math.cos(data.lat*Math.PI/180);
  // The westbound corridor uses the source projection and native grid.
  if(ox===0 && oz===0){
    for(const block of data.terrain){
      const b=Buffer.from(block),x=b.readInt32LE()+eastOrigin,z=b.readInt32LE(4)+southOrigin;
      const w=b.readUInt16LE(8),h=b.readUInt16LE(10),samples=inflateSync(b.subarray(16));
      for(let j=0;j<h;j++) for(let i=0;i<w;i++){
        if(x+i<0 || x+i>=columns || z+j<0 || z+j>=rows) continue;
        heights[(z+j)*columns+x+i]=Math.max(0,samples.readInt16LE(2*(j*w+i)));
      }
    }
    return heights;
  }
  const blocks=data.terrain.map(b=>{
    const header=Buffer.from(b);
    return {x:header.readInt32LE(),z:header.readInt32LE(4),w:header.readUInt16LE(8),
      h:header.readUInt16LE(10),samples:inflateSync(b.subarray(16))};
  });
  function sample(x,z){
    const b=blocks.find(b=>x>=b.x && z>=b.z && x<b.x+b.w && z<b.z+b.h);
    return b?Math.max(0,b.samples.readInt16LE(2*((z-b.z)*b.w+x-b.x))):0;
  }
  for(let j=0;j<rows;j++) for(let i=0;i<columns;i++){
    const x=ox+(i-eastOrigin)*ratio,z=oz+j-southOrigin;
    const a=Math.floor(x),b=Math.floor(z);
    const row=k=>T.MathUtils.lerp(sample(a,k),sample(a+1,k),x-a);
    heights[j*columns+i]=Math.round(T.MathUtils.lerp(row(b),row(b+1),z-b));
  }
  return heights;
}

// `drawings` are buildings of the source that were drawn by hand, floor by floor, each under its ID.
export async function buildDistrict(path,ends,drawings={}){
  // Buildings with mounted guns, in the order the guns are numbered: `Ground.posts`.
  const posts=[];
  const {roads,data,project}=await district(path);

  for(const [i,key] of ends.entries()){
    const j=roads.findIndex(r=>r.key===key);
    if(j<0) throw Error("Missing Tampa road "+key);
    [roads[i],roads[j]]=[roads[j],roads[i]];
  }
  const tiles=new Map(),scenery=new Map();
  function tile(k){
    if(!tiles.has(k)) tiles.set(k,[]);
    return tiles.get(k);
  }
  for(const [index,r] of roads.entries()){
    r.index=index;
    const p=r.way.points;
    for(let i=1;i<p.length;i++){
      const a=project(p[i-1]),b=project(p[i]);
      for(const key of intersected(a.x*1.8,a.z*1.8,b.x*1.8,b.z*1.8))
        tile(key).push([index,i-1,p[i-1],p[i]]);
    }
  }
  function place(feature,points){
    const box=new T.Box3().setFromPoints(points.map(([x,y])=>project([0,x,y]))).expandByScalar(2);
    for(let x=tileIndex(box.min.x);x<=tileIndex(box.max.x);x++)
      for(let z=tileIndex(box.min.z);z<=tileIndex(box.max.z);z++){
        const key=x+"_"+z;
        tile(key);
        if(!scenery.has(key)) scenery.set(key,[]);
        scenery.get(key).push(feature);
      }
  }
  const known=new Set();
  for(const kind of ["buildings","land"]) for(const run of records(data[kind])){
    const t=tags(run.tags),p=run.points;
    const waterway=t.waterway && p.length>=2 && p[0][0]!==p.at(-1)[0];
    if(!waterway && (p.length<4 || p[0][0]!==p.at(-1)[0])) continue;
    if(kind==="land" && !waterway && !t.natural && t.amenity!=="parking" &&
       !["forest","grass"].includes(t.landuse)) continue;
    const points=(waterway?p:p.slice(0,-1)).map(([,x,y])=>[x,y]);
    const id=String(run.road);
    if(kind==="buildings") known.add(id);
    if(kind==="buildings" && drawings[id]){
      // A drawing may reach beyond the footprint the source has, so it goes wherever its own grid does.
      const plan=compile(drawings[id],data.lat), [lon,lat]=plan.at;
      if(plan.guns.length) posts.push({site:id,guns:plan.guns.length});
      place({key:"b"+id,building:{id,tags:t,ring:points,plan}},[[lon,lat],
        [lon+plan.columns*cellMetres/(111195*Math.cos(data.lat*Math.PI/180)),lat-plan.rows*cellMetres/111195]]);
      continue;
    }
    place(kind==="buildings"?{key:"b"+id,building:{id,tags:t,ring:points}}:
      {key:"l"+id,layer:{points,tags:t,kind:waterway?"waterway":t.natural?"natural":t.amenity?"parking":"landuse"}},
      p.map(([,x,y])=>[x,y]));
  }
  for(const id of Object.keys(drawings)) if(!known.has(id)) throw Error("The source has no building "+id+" to draw");
  const grades=profiles(roads);
  for(const [id,g] of grades) if(!roads[id].kind.startsWith("motorway") && !g.nodes.some(([d])=>g.lift(d)>0)) grades.delete(id);
  const starts={transfer:{street:0,distance:0,goal:{road:1,at:roads[1].curve.getLength()-10}}};
  return {tiles,scenery,roads,grades,starts,posts,junction:0,origin:["",data.lon,data.lat],heights:elevation(data)};
}
