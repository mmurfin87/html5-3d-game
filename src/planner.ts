import * as T from "three";
import type { Way } from "./beatty.ts";

export type Stop = {road:number; at:number};
export type Edge = {to:string; road:number; from:number; end:number};
type Link = {id:string; at:number};
type Road = {curve:T.CatmullRomCurve3; name:string};
type Graph = Map<string,Edge[]>;

// OSM points are equally spaced in spline parameter, not in arc length.
function stations(way:Way,road:Road) {
  const lengths=road.curve.getLengths();
  return way.points.map(([id],i)=>{
    const k=i*(lengths.length-1)/(way.points.length-1);
    const lo=Math.floor(k);
    return {id,at:T.MathUtils.lerp(lengths[lo],lengths[Math.ceil(k)],k-lo)};
  });
}

function add(graph:Graph,a:Link,b:Link,road:number) {
  const edge={to:b.id,road,from:a.at,end:b.at};
  const edges=graph.get(a.id);
  if(edges) edges.push(edge);
  else graph.set(a.id,[edge]);
}

export function network(ways:Way[], roads:Road[]) {
  return routes(ways.map((way,road)=>({list:stations(way,roads[road]),road,direction:way.tags.oneway})),roads);
}

export function directions(direction:string|undefined,cost:number){
  return [cost<1e-7 || direction!=="-1",cost<1e-7 || !["yes","1","true"].includes(direction??"")];
}

type Prepare=(ids:Set<number>)=>void;
export function localNetwork(runs:import("./edgeCurve.ts").Segment[][],roads:Road[],prepare?:Prepare){
  return routes(runNodes(runs),roads,prepare);
}

export function runNodes(runs:import("./edgeCurve.ts").Segment[][]){
  return runs.map(run=>{
    const [road,,a,,meta]=run[0];
    return {road,direction:meta.direction,list:[{id:a[0],at:meta.from},...run.map(e=>({id:e[3][0],at:e[4].end}))]};
  });
}

function routes(nodes:{road:number;list:Link[];direction?:string}[],roads:Road[],prepare?:Prepare){
  return (start:Stop,goal:Stop)=>{
    const legs=search(nodes,start,goal);
    if(!legs) return;
    prepare?.(new Set([goal.road,...legs.map(l=>l.road)]));
    return itinerary(legs,roads,goal);
  };
}

export type Shortcut=[string,string,number,string];
export function search(nodes:{road:number;list:Link[];direction?:string}[],start:Stop,goal:Stop,links:Shortcut[]=[]){
  // Insert the two exact road positions as temporary nodes. Shared OSM
  // node IDs are the only places the search can switch streets.
  const graph:Graph=new Map();
  // Negative road IDs identify directed shortcuts during corridor selection only.
  links.forEach(([a,b,cost],i)=>add(graph,{id:a,at:0},{id:b,at:cost},-1-i));
  nodes.forEach(({list,road,direction})=>{
    let links=list;
    if(road===start.road || road===goal.road) {
      links=list.slice();
      const covers=(at:number)=>at>=list[0].at && at<=list.at(-1)!.at;
      if(road===start.road && covers(start.at)) links.push({id:"start",at:start.at});
      if(road===goal.road && covers(goal.at)) links.push({id:"goal",at:goal.at});
      links.sort((a,b)=>a.at-b.at);
    }
    for(let i=1;i<links.length;i++) {
      const a=links[i-1], b=links[i];
      const [forward,back]=directions(direction,b.at-a.at);
      if(forward) add(graph,a,b,road);
      if(back) add(graph,b,a,road);
    }
  });
  const costs=new Map([["start",0]]);
  const via=new Map<string,{id:string;edge:Edge}>();
  const open=new Set(["start"]);
  while(open.size) {
    let next="", cost=Infinity;
    for(const id of open) {
      const value=costs.get(id)!;
      if(value<cost) { next=id; cost=value; }
    }
    if(next==="goal") break;
    open.delete(next);
    for(const edge of graph.get(next)??[]) {
      const value=cost+Math.abs(edge.end-edge.from);
      if(value >= (costs.get(edge.to)??Infinity)) continue;
      costs.set(edge.to,value);
      via.set(edge.to,{id:next,edge});
      open.add(edge.to);
    }
  }
  if(!via.has("goal")) return;
  const path:Edge[]=[];
  for(let at="goal";at!=="start";) {
    const {id,edge}=via.get(at)!;
    if(Math.abs(edge.end-edge.from)>1e-7) path.push(edge);
    at=id;
  }
  const legs:Edge[]=[];
  for(const edge of path.reverse()) {
    const last=legs.at(-1);
    if(last && last.road===edge.road && Math.abs(last.end-edge.from)<1e-6)
      last.end=edge.end;
    else legs.push({...edge});
  }
  return legs;
}

export function itinerary(legs:Edge[],roads:Road[],goal:Stop) {
  const points:T.Vector3[]=[];
  const turns:{at:number;road:number;symbol:string}[]=[];
  let total=0;
  function append(p:T.Vector3) {
    const last=points.at(-1);
    if(last && last.distanceTo(p)<1e-6) return;
    if(last) total+=last.distanceTo(p);
    points.push(p);
  }
  function point(road:number,at:number) {
    const c=roads[road].curve;
    return c.getPointAt(T.MathUtils.clamp(at/c.getLength(),0,1));
  }
  const trim=legs.map(l=>Math.min(9,Math.abs(l.end-l.from)*.35));
  for(const [i,leg] of legs.entries()) {
    const sign=Math.sign(leg.end-leg.from), next=legs[i+1];
    const a=leg.from+(i ? sign*trim[i] : 0);
    const b=leg.end-(next ? sign*trim[i] : 0);
    const count=Math.max(1,Math.ceil(Math.abs(b-a)/1.5));
    for(let k=0;k<=count;k++) append(point(leg.road,T.MathUtils.lerp(a,b,k/count)));
    if(!next) continue;
    // Round each junction within the width of the two pavement strips.
    const entry=points.at(-1)!;
    const corner=point(leg.road,leg.end);
    const exit=point(next.road,next.from+Math.sign(next.end-next.from)*trim[i+1]);
    const incoming=corner.clone().sub(entry).normalize();
    const outgoing=exit.clone().sub(corner).normalize();
    const cross=incoming.cross(outgoing).y;
    turns.push({at:total,road:next.road,symbol:Math.abs(cross)<.25?"↑":cross>0?"←":"→"});
    const bend=new T.QuadraticBezierCurve3(entry,corner,exit);
    for(let k=1;k<=16;k++) append(bend.getPoint(k/16));
  }
  if(!points.length) append(point(goal.road,goal.at));
  const curve=points.length>1 ? new T.CatmullRomCurve3(points) : undefined;
  if(curve) {
    curve.arcLengthDivisions=points.length*6;
    total=curve.getLength();
  }
  return {points,turns,total,curve,legs};
}
export type Itinerary=ReturnType<typeof itinerary>;

export function straightPlan(from:number,to:number,x:number):Itinerary {
  const lane=x < -14 ? -28 : 0;
  const points=[new T.Vector3(lane,0,-from),new T.Vector3(lane,0,-to)];
  return {points,curve:from===to ? undefined : new T.CatmullRomCurve3(points),
    total:Math.abs(from-to),turns:[],legs:[]};
}
