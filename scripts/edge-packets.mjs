import {Group} from "three";
import {Obstacles} from "../src/obstacles.ts";
import {interchange} from "../src/interchange.ts";
import {describeEdge} from "../src/edgeCurve.ts";
import {tileIndex,edgeId} from "../src/roadTiles.ts";

// The chart has no navigable links or spline controls. Equal-distance
// samples locate a remote selection well inside its first fetch window.
export async function packets(tiles,source){
  const {roads,grades,floridaEntry,rampDrive,junction}=source??await import("../src/route.ts");
  const chart=roads.map(({key,name,kind,curve})=>{
    const length=curve.getLength();
    const line=curve.getSpacedPoints(Math.max(1,Math.ceil(length/35))).map(p=>[Math.round(p.x*2),Math.round(p.z*2)]);
    return {key,name,kind,length,line};
  });
  const starts=source?.starts??{};
  if(!source){
    for(const name of ["downtown","stcloud","i4","turnpike","interchange"]) starts[name]=floridaEntry(name);
    for(const name of ["offramp","onramp"]) starts[name]=rampDrive(name);
  }
  const fixtures=new Map(),records=[];
  interchange(new Group(),roads,grades,()=>0,new Obstacles(),"fixtures",records);
  for(const f of records){
    const [x,z]=f.type==="span"?f.args:[f.x,f.z];
    const key=tileIndex(x)+"_"+tileIndex(z);
    if(!tiles.has(key)) tiles.set(key,[]);
    if(!fixtures.has(key)) fixtures.set(key,[]);
    fixtures.get(key).push(f);
  }
  const pages=new Map(),cache=new Map(),payload=new Map();
  for(const [key,list] of tiles){
    const page=key.split("_").map(n=>Math.floor(Number(n)/8)).join("_");
    const profiles={},attributes={};
    const edges=list.map(e=>{
      const id=edgeId(e),r=roads[e[0]];
      attributes[r.index]??={key:r.key,kind:r.kind,name:r.name,width:r.width};
      if(!cache.has(id)) cache.set(id,describeEdge(e,r.way,r.curve));
      if(!pages.has(page)) pages.set(page,new Map());
      pages.get(page).set(id,cache.get(id));
      if(grades.has(r.index)){
        const {sections,nodes}=grades.get(r.index);
        profiles[r.index]={sections,nodes};
      }
      return cache.get(id);
    });
    payload.set(key,{edges,attributes,profiles,fixtures:fixtures.get(key)??[]});
  }
  return {payload,pages,chart,starts,junction,posts:source?.posts??[]};
}
