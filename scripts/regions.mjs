import {edgeRuns} from "../src/edgeCurve.ts";
import {edgeId} from "../src/roadTiles.ts";
import {directions} from "../src/planner.ts";

// Routing has one owner per edge. Render tiles retain every intersecting edge.
export function regions(pages){
  const owners=[],links=[],seen=new Set(),first=new Map(),portals=new Set();
  const files=new Map();
  for(const [key,page] of [...pages].sort()){
    const edges=[];
    for(const edge of page.values()){
      const id=edgeId(edge);
      if(seen.has(id)) continue;
      seen.add(id);
      edges.push(edge);
      for(const [node] of [edge[2],edge[3]]){
        if(first.has(node) && first.get(node)!==key) portals.add(node);
        first.set(node,key);
      }
    }
    if(edges.length) files.set(key,edges);
  }
  for(const [key,edges] of files){
    const graph=new Map();
    function add(a,b,cost){
      if(!graph.has(a)) graph.set(a,[]);
      graph.get(a).push([b,cost]);
    }
    for(const run of edgeRuns(edges)){
      const [road,,,,meta]=run[0];
      (owners[road]??=[]).push([meta.from,run.at(-1)[4].end,key]);
      for(const [,,[a],[b],m] of run){
        const cost=m.end-m.from,[forward,back]=directions(m.direction,cost);
        if(forward) add(a,b,cost);
        if(back) add(b,a,cost);
      }
    }
    // Stop at the next portal. Longer paths compose in the overlay search.
    for(const start of graph.keys()){
      if(!portals.has(start)) continue;
      const dist=new Map([[start,0]]),open=new Set([start]);
      while(open.size){
        let node,cost=Infinity;
        for(const id of open) if(dist.get(id)<cost){node=id;cost=dist.get(id);}
        open.delete(node);
        if(node!==start && portals.has(node)){
          links.push([start,node,cost,key]);
          continue;
        }
        for(const [next,d] of graph.get(node)??[]){
          if(cost+d >= (dist.get(next)??Infinity)) continue;
          dist.set(next,cost+d);
          open.add(next);
        }
      }
    }
  }
  return {files,index:{owners,links}};
}
