import * as T from "three";
import type {Edge,NodePoint} from "./roadTiles.ts";

// Distance is measured from the start of the original carriageway. The
// integration seed makes small independent runs reproduce Three's arc table.
export type Context={
  count:number; length:number; lo:number; hi:number; seed:number; from:number; end:number;
  before:NodePoint[]; after:NodePoint[]; direction?:string;
};
export type Segment=[number,number,NodePoint,NodePoint,Context];

export function describeEdge(edge:Edge,way:typeof import("./orlando.ts").us95,curve:T.CatmullRomCurve3):Segment{
  const [r,i,a,b]=edge,points=way.points,count=points.length;
  const lengths=curve.getLengths(),div=lengths.length-1;
  function at(n:number){
    const u=n*div/(count-1),j=Math.floor(u);
    return T.MathUtils.lerp(lengths[j],lengths[Math.ceil(u)],u-j);
  }
  // A bridge quad can straddle the endpoint of its owning edge. Include
  // enough arc context for both ends and the driving index's 3-unit samples.
  let left=i,right=i+1;
  while(left>0 && at(i)-at(left)<4) left--;
  while(right<count-1 && at(right)-at(i+1)<4) right++;
  const lo=Math.floor(left*div/(count-1)),hi=Math.ceil(right*div/(count-1));
  const margin=2+Math.ceil(count*.0001);
  return [r,i,a,b,{count,lo,hi,length:curve.getLength(),from:at(i),end:at(i+1),
    seed:lengths[lo],direction:way.tags.oneway,
    before:points.slice(Math.max(0,left-margin),i),after:points.slice(i+2,right+margin+1)}];
}

type Projection=(p:NodePoint)=>T.Vector3;
export function edgeRuns(edges:Segment[]){
  const groups=new Map<number,Map<number,Segment>>();
  for(const edge of edges){
    const [r,i]=edge;
    if(!groups.has(r)) groups.set(r,new Map());
    groups.get(r)!.set(i,edge);
  }
  const runs:Segment[][]=[];
  for(const [,group] of [...groups].sort(([a],[b])=>a-b)){
    let run:Segment[]=[];
    for(const edge of [...group.values()].sort((a,b)=>a[1]-b[1])){
      const last=run.at(-1);
      if(!last || last[1]+1!==edge[1]){
        run=[];
        runs.push(run);
      }else if(last[3][0]!==edge[2][0] || last[4].end!==edge[4].from) throw Error("Disconnected road edge");
      run.push(edge);
    }
  }
  return runs;
}

export function splineRun(run:Segment[],project:Projection){
  const [,first,a,,meta]=run[0],last=run.at(-1)!;
  const count=meta.count,div=count*80;
  // Retain only the loaded controls, with their original parameter indices.
  const points:T.Vector3[]=[];
  points.length=count;
  let k=first-meta.before.length;
  for(const p of [...meta.before,a,...run.map(e=>e[3]),...last[4].after]) points[k++]=project(p);
  const curve=new T.CatmullRomCurve3(points);
  const lo=meta.lo,hi=last[4].hi;
  const arc=[meta.seed];
  let prev=curve.getPoint(lo/div);
  for(let i=lo+1;i<=hi;i++){
    const p=curve.getPoint(i/div);
    arc.push(arc[arc.length-1]+p.distanceTo(prev));
    prev=p;
  }
  const from=meta.from,end=last[4].end;
  function parameter(d:number){
    let l=0,h=arc.length-1;
    while(h-l>1){
      const mid=(l+h)>>1;
      if(arc[mid]<=d) l=mid; else h=mid;
    }
    const f=arc[h]===arc[l]?0:(d-arc[l])/(arc[h]-arc[l]);
    return (lo+l+T.MathUtils.clamp(f,0,1))/div;
  }
  return {from,end,curve,parameter,min:arc[0],max:arc.at(-1)!};
}

// An unloaded location uses the paper chart only for preview and initial
// tile selection. Driving, snapping and draping use the installed runs.
export class WindowCurve extends T.CatmullRomCurve3 {
  runs:ReturnType<typeof splineRun>[]=[];
  distance=0;
  override getLength(){return this.distance;}
  override getPointAt(u:number,target=new T.Vector3()){
    const d=u*this.distance;
    const run=this.runs.find(r=>d>=r.min-1e-7 && d<=r.max+1e-7);
    if(run) return run.curve.getPoint(run.parameter(d),target);
    const n=this.points.length-1,p=u*n,i=Math.max(0,Math.min(n-1,Math.floor(p)));
    return target.lerpVectors(this.points[i],this.points[i+1],p-i);
  }
  override getTangentAt(u:number,target=new T.Vector3()){
    const d=u*this.distance;
    const run=this.runs.find(r=>d>=r.min-1e-7 && d<=r.max+1e-7);
    if(run) return run.curve.getTangent(run.parameter(d),target);
    return target.copy(this.getPointAt(Math.min(1,u+.0001))).sub(this.getPointAt(Math.max(0,u-.0001))).normalize();
  }
}
