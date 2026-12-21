import {edgeRuns,splineRun,WindowCurve,type Segment} from "./edgeCurve.ts";
import {itinerary,runNodes,search,type Stop,type Shortcut,type Edge} from "./planner.ts";
import type {Atlas} from "./region.ts";
import type {roads,project} from "./route.ts";

type Directory={owners:[number,number,string][][];links:Shortcut[]};

export async function pageRoute(atlas:Atlas,network:typeof roads,projection:typeof project,
  start:Stop,goal:Stop,signal:AbortSignal,via:Stop[]=[]){
  async function read<T>(name:string):Promise<T>{
    const response=await fetch("./maps/orlando/"+atlas.version+"/"+name+".json",{signal});
    if(!response.ok) throw Error("Routing data unavailable "+name);
    return response.json();
  }
  const {owners,links}=await read<Directory>("regions");
  const stops=[start,...via,goal],keys=new Set<string>();
  for(const stop of stops){
    for(const [a,b,key] of owners[stop.road]??[])
      if(a<=stop.at && stop.at<=b) keys.add(key);
  }
  const edges:Segment[]=[];
  async function load(){
    const pending=[...keys];
    keys.clear();
    for(let i=0;i<pending.length;i+=6){
      const groups=await Promise.all(pending.slice(i,i+6).map(key=>read<Segment[]>("route_"+key)));
      for(const group of groups) for(const edge of group) edges.push(edge);
    }
    signal.throwIfAborted();
  }
  const endpoints=new Set(keys);
  await load();
  const local=runNodes(edgeRuns(edges));
  const overlay=links.filter(link=>!endpoints.has(link[3]));
  for(let i=1;i<stops.length;i++){
    const path=search(local,stops[i-1],stops[i],overlay);
    if(!path) return;
    for(const leg of path) if(leg.road<0) keys.add(overlay[-1-leg.road][3]);
  }
  await load();
  // Resolve every shortcut to original connected edges before publishing.
  const runs=edgeRuns(edges),nodes=runNodes(runs),legs:Edge[]=[];
  for(let i=1;i<stops.length;i++){
    const path=search(nodes,stops[i-1],stops[i]);
    if(!path) return;
    for(const leg of path){
      const last=legs.at(-1);
      if(last && last.road===leg.road && Math.abs(last.end-leg.from)<1e-6 &&
        Math.sign(last.end-last.from)===Math.sign(leg.end-leg.from)){
        last.end=leg.end;
        last.to=leg.to;
      }else legs.push(leg);
    }
  }
  const detailed=network.slice();
  for(const id of new Set([goal.road,...legs.map(l=>l.road)])){
    const parts=runs.filter(run=>run[0][0]===id);
    const curve=new WindowCurve([]);
    curve.distance=parts[0][0][4].length;
    curve.runs=parts.map(run=>splineRun(run,projection));
    detailed[id]={...network[id],curve};
  }
  return itinerary(legs,detailed,goal);
}
