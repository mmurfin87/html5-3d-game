import {edgeRuns,splineRun,WindowCurve,type Segment} from "./edgeCurve.ts";
import {localNetwork,type Stop} from "./planner.ts";
import type {Atlas} from "./region.ts";
import type {roads,project} from "./route.ts";
import {mapMetres} from "./worldScale.ts";

// Static-server substitute for a long-distance planner. Search the corridor
// first, then expand outwards if a connected detour leaves that corridor.
// Only the finished itinerary survives the request.
export async function pageRoute(atlas:Atlas,network:typeof roads,projection:typeof project,
  start:Stop,goal:Stop,signal:AbortSignal){
  function page(stop:Stop){
    const curve=network[stop.road].curve;
    const p=curve.getPointAt(stop.at/curve.getLength());
    const cell=(v:number)=>Math.floor(v*mapMetres/(atlas.size*8));
    return [cell(p.x),cell(p.z)];
  }
  const [x,z]=page(start),[u,v]=page(goal);
  const buckets=new Map<number,string[]>();
  for(const key of atlas.routing){
    const [i,j]=key.split("_").map(Number);
    const ring=Math.max(0,i-Math.max(x,u),Math.min(x,u)-i,j-Math.max(z,v),Math.min(z,v)-j);
    if(!buckets.has(ring)) buckets.set(ring,[]);
    buckets.get(ring)!.push(key);
  }
  const edges:Segment[]=[];
  for(const ring of [...buckets.keys()].sort((a,b)=>a-b)){
    const keys=buckets.get(ring)!;
    for(let i=0;i<keys.length;i+=6){
      const pages=await Promise.all(keys.slice(i,i+6).map(async key=>{
        const response=await fetch("./maps/orlando/"+atlas.version+"/route_"+key+".json",{signal});
        if(!response.ok) throw Error("Routing page unavailable "+key);
        return await response.json() as Segment[];
      }));
      for(const page of pages) edges.push(...page);
    }
    signal.throwIfAborted();
    const runs=edgeRuns(edges);
    const local=network.slice();
    // Construct exact splines only for the roads chosen by the search.
    const byRoad=new Map<number,Segment[][]>();
    for(const run of runs){
      const id=run[0][0];
      if(!byRoad.has(id)) byRoad.set(id,[]);
      byRoad.get(id)!.push(run);
    }
    const plan=localNetwork(runs,local,ids=>{
      for(const id of ids){
        const road=network[id],parts=byRoad.get(id)!;
        const curve=new WindowCurve([]);
        curve.distance=parts[0][0][4].length;
        curve.runs=parts.map(run=>splineRun(run,projection));
        local[id]={...road,curve};
      }
    })(start,goal);
    if(plan) return plan;
  }
}
