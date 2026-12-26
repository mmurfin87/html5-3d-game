import {pageRoute} from "./pageRoute.ts";
import {WindowCurve,edgeRuns,splineRun} from "./edgeCurve.ts";
import {size as tileSize,type Tile} from "./roadTiles.ts";
import {articulate,maxBend} from "./trailer.ts";
import {mapMetres} from "./worldScale.ts";
import {gradeProfile,profiles,halfWidth} from "./interchange.ts";
import {localNetwork,network,straightPlan,type Itinerary,type Stop} from "./planner.ts";
import * as T from "three";
import {atlas,mainWay,spurWay,streets,buildings,layers,mainName,spurName,city} from "./region.ts";

// Local east / south coordinates in the game's 1.8 metre units.
type Point = [string, number, number];
const [, lon, lat] = mainWay.points[0];
const scale = 111195 / 1.8;
export function project([,x,y]: Point) {
  return new T.Vector3((x-lon)*scale*Math.cos(lat*Math.PI/180), 0, (lat-y)*scale);
}
function path(points: Point[],index:number):T.CatmullRomCurve3 {
  if(atlas){
    const {line,length}=atlas.chart[index];
    const curve=new WindowCurve(line.map(([x,z])=>new T.Vector3(x/2,0,z/2)));
    curve.distance=length;
    return curve;
  }
  const curve = new T.CatmullRomCurve3(points.map(project));
  curve.arcLengthDivisions = points.length * 80;
  return curve;
}
export const mainRoad = path(mainWay.points,0);
export const branch = path(spurWay.points,1);
export const terrain=layers.map(({points,kind,tags})=>({
  kind,tags,points:points.map(([x,y])=>project(["",x,y]))
}));
export const blocks=buildings.map(b=>b.ring.map(([x,y])=>project(["",x,y])));
export const length = mainRoad.getLength();

// Local -Z points along the highway. Use the same frame for pavement and driving.
export function frame(curve: T.Curve<T.Vector3>, t: number) {
  const tangent = curve.getTangentAt(t);
  return new T.Matrix4().makeRotationY(Math.atan2(-tangent.x,-tangent.z))
    .setPosition(curve.getPointAt(t));
}
export const repeat = frame(mainRoad,1).multiply(frame(mainRoad,0).invert());
type Journey = import("./power.ts").Journey;
export type Alignment = Partial<Pick<Journey,"street"|"turnStart"|"spurOrigin"|"lateral"|"longitudinal"|"yaw"|"reversed">>;
const junctionIndex = mainWay.points.findIndex(([id]) => id === spurWay.points[0][0]);
// Invert Three's arc-length mapping at the shared OSM node.
function junctionDistance() {
  const t=junctionIndex/(mainRoad.points.length-1);
  let low=0, high=1;
  for(let i=0;i<40;i++) {
    const mid=(low+high)/2;
    if(mainRoad.getUtoTmapping(mid,0)<t) low=mid;
    else high=mid;
  }
  return high*length;
}
export const junction=atlas?.junction??junctionDistance();
export const turnLead=26;
export const turnCutoff=2;
export function roadLabel(j:Journey,beatty:boolean) {
  if(j.blocked) return j.clearance ? "Low bridge · "+j.clearance.toFixed(1)+" m" : "Obstacle";
  if(j.arrived) return "Arrived";
  const state=guidance.get(j);
  if(j.autopilot && j.destinationRoad>=0 && state) {
    const turn=state.plan.turns.find(t=>t.at>state.progress-2);
    if(turn) return turn.symbol+" "+roads[turn.road].name+" "+Math.round(Math.max(0,turn.at-state.progress)*1.8)+" m";
    return Math.round((state.plan.total-state.progress)*1.8)+" m to go";
  }
  if(!onRoad(j,beatty)) return "Off road";
  if(j.turnStart) return (j.reversed ? "↱ " : "↰ ")+spurName;
  if(j.street) return roads[j.street].name;
  if(j.airportRoad) return spurName;
  if(beatty) {
    const ahead=(junction-(city ? j.distance : T.MathUtils.euclideanModulo(j.distance,length)))*(j.reversed ? -1 : 1);
    const arrow=j.reversed ? "→" : "←";
    if(ahead>turnCutoff && ahead<=turnLead) return arrow+" "+spurName+" now";
    if(ahead>turnLead && ahead<90) return arrow+" "+spurName+" "+Math.round(ahead*1.8)+" m";
  }
  return Math.abs(j.lateral-center(j,beatty))>4 ? "Shoulder" : beatty ? mainName : "Highway";
}
const exitDistance = 22;

// Join the actual approach pose to the outbound tangent at constant arc speed.
function connector(start:number, offset:number, yaw:number, sign:number) {
  const approach=frame(mainRoad,start/length);
  const a=new T.Vector3(offset,0,0).applyMatrix4(approach);
  const forward=new T.Vector3(sign*Math.sin(yaw),0,-sign*Math.cos(yaw)).transformDirection(approach);
  const exit=exitDistance/branch.getLength();
  const d=branch.getPointAt(exit);
  const b=a.clone().addScaledVector(forward,Math.max(4,Math.abs(junction-start)*.64));
  const c=d.clone().addScaledVector(branch.getTangentAt(exit),-(exitDistance+offset)*.64);
  return new T.CubicBezierCurve3(a,b,c,d);
}

export function viewAt(distance:number, airportRoad=false, alignment:Alignment={}) {
  const {turnStart=0,spurOrigin=0,lateral=0,yaw=0}=alignment;
  const sign=alignment.reversed ? -1 : 1;
  const local=city ? distance : T.MathUtils.euclideanModulo(distance,length);
  if(turnStart) {
    const turn=connector(turnStart,lateral,yaw,sign);
    return frame(turn,T.MathUtils.clamp(sign*(local-turnStart)/turn.getLength(),0,1)).invert();
  }
  const side=alignment.street ? roads[alignment.street].curve : branch;
  const pose=airportRoad || alignment.street
    ? frame(side,T.MathUtils.clamp((local-spurOrigin)/side.getLength(),0,1))
    : frame(mainRoad,T.MathUtils.clamp(local/length,0,1));
  return pose.multiply(new T.Matrix4().makeTranslation(lateral,0,alignment.longitudinal??0))
    .multiply(new T.Matrix4().makeRotationY((alignment.reversed ? Math.PI : 0)-yaw)).invert();
}

// Project onto a road only to identify pavement and provide a reference for
// the map and autopilot. Retain both residual coordinates, including at ends.
export const roads=[mainWay,spurWay,...streets].map((way,index)=>{
  const curve=index===0 ? mainRoad : index===1 ? branch : path(way.points,index);
  const kind=way.tags.highway;
  const width=city ? (index===0 ? 12 : kind==="motorway" ? 10 : kind==="motorway_link" ? 6 : kind==="residential" ? 7 : 9) : index===0 ? 21 : kind==="track" ? 10 : kind==="service" ? 11 : ["primary","secondary"].includes(kind) ? 17 : 15;
  const name=index===0 ? mainName : way.tags.name || (kind.endsWith("_link") ? "Ramp" : kind==="track" ? "Dirt track" : "Service road");
  const samples=atlas ? curve.points : curve.getSpacedPoints(Math.max(2,Math.ceil(curve.getLength()/3)));
  const key=atlas ? atlas.chart[index].key : !city && index===0 ? "us95" : !city && index===1 ? "airport" : way.id+"@"+way.points[0][0]+"@"+way.points[way.points.length-1][0];
  return {curve,index,key,way,kind,width,name,samples,bounds:new T.Box3().setFromPoints(samples)};
});
export const grades=profiles(roads);
export function pavementLift(index:number,distance:number){
  return grades.get(index)?.lift(distance) ?? 0;
}
// Dense towns query the pavement tens of thousands of times while placing
// buildings. Include every sampled segment within 24 units of a grid cell.
type Segment={road:typeof roads[number]; a:T.Vector3;b:T.Vector3;i:number;count:number};
const nearby=new Map<string,Segment[]>();
// Those of them on roads that rise off the land, which are few. Every zombie asks for
// these each tick, so they are filed more finely, by the cells they could lie over.
type Grade=NonNullable<ReturnType<typeof grades.get>>;
const lifted=new Map<number,(Segment & {grade:Grade;reach:number})[]>();
const fine=(value:number)=>Math.floor(value/8);
const plot=(x:number,z:number)=>(x+32768)*65536+z+32768;
// Half the width of a graded road where it has the most lanes.
const widths=new WeakMap<Grade,number>();
function widest(grade:Grade){
  let width=widths.get(grade);
  if(width===undefined) widths.set(grade,width=Math.max(...grade.sections.map(s=>halfWidth(s.lanes))));
  return width;
}
const cell=(value:number)=>Math.floor(value/32);
if(city && !atlas) for(const road of roads) for(let i=1;i<road.samples.length;i++)
  indexSegment({road,a:road.samples[i-1],b:road.samples[i],i,count:road.samples.length-1});
function indexSegment(segment:Segment){
  const {a,b}=segment;
  for(let x=cell(Math.min(a.x,b.x)-24);x<=cell(Math.max(a.x,b.x)+24);x++)
    for(let z=cell(Math.min(a.z,b.z)-24);z<=cell(Math.max(a.z,b.z)+24);z++){
      const key=x+","+z;
      if(!nearby.has(key)) nearby.set(key,[]);
      nearby.get(key)!.push(segment);
    }
  const grade=grades.get(segment.road.index);
  if(!grade) return;
  const reach=widest(grade)+1e-6,over={...segment,grade,reach};
  for(let x=fine(Math.min(a.x,b.x)-reach);x<=fine(Math.max(a.x,b.x)+reach);x++)
    for(let z=fine(Math.min(a.z,b.z)-reach);z<=fine(Math.max(a.z,b.z)+reach);z++){
      const key=plot(x,z),there=lifted.get(key);
      if(there) there.push(over); else lifted.set(key,[over]);
    }
}
function localRoad(p:T.Vector3,current:number,lift?:number) {
  let best=Infinity,index=0,t=0;
  for(const {road,i,a,b,count} of nearby.get(cell(p.x)+","+cell(p.z))??[]) {
    const x=b.x-a.x,z=b.z-a.z;
    const f=T.MathUtils.clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1),0,1);
    const gap=Math.sqrt((p.x-a.x-f*x)**2+(p.z-a.z-f*z)**2)-(road.index===current?.3:0);
    if(lift!==undefined && Math.abs(pavementLift(road.index,(i-1+f)/count*road.curve.getLength())-lift)>.7) continue;
    if(gap<best-1e-8) {best=gap;index=road.index;t=(i-1+f)/count;}
  }
  return {index,t,gap:best+(index===current?.3:0)};
}
const none:readonly number[]=[];
// Heights of the raised pavement over a point, above the land.
export function pavementsAt(x:number,z:number):readonly number[] {
  const near=lifted.get(plot(fine(x),fine(z)));
  if(!near) return none;
  const lifts:number[]=[];
  for(const {road,i,a,b,count,grade,reach} of near) {
    const dx=b.x-a.x,dz=b.z-a.z;
    const f=T.MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
    // Most of these are too far off to be under this point, however wide the road is.
    const px=x-a.x-f*dx,pz=z-a.z-f*dz;
    if(px*px+pz*pz>reach*reach) continue;
    const at=(i-1+f)/count*road.curve.getLength();
    const section=grade.sections.find(s=>s.a<=at && at<=s.b);
    if(!section || Math.hypot(x-a.x-f*dx,z-a.z-f*dz)>halfWidth(section.lanes)) continue;
    const lift=grade.lift(at);
    if(lift>.02) lifts.push(lift);
  }
  return lifts;
}
// A streamed map has tens of thousands of roads, and most buildings ask which is
// nearest. These find the few that could be, without looking at the rest.
const coarse=192;
let charted:{dots:Map<string,T.Vector3[]>;spans:Map<string,number[]>}|undefined;
function chartIndex(){
  if(charted) return charted;
  const dots=new Map<string,T.Vector3[]>(),spans=new Map<string,number[]>();
  const put=<V>(map:Map<string,V[]>,key:string,value:V)=>{
    const list=map.get(key);
    if(list) list.push(value); else map.set(key,[value]);
  };
  const at=(v:number)=>Math.floor(v/coarse);
  for(const road of roads){
    for(const s of road.samples) put(dots,at(s.x)+","+at(s.z),s);
    const {min,max}=road.bounds;
    for(let x=at(min.x);x<=at(max.x);x++) for(let z=at(min.z);z<=at(max.z);z++) put(spans,x+","+z,road.index);
  }
  return charted={dots,spans};
}
// Every road that could be the closest to `p`, in order. Nothing if that is not
// worth narrowing down.
function candidates(p:T.Vector3,bias:number){
  const {dots,spans}=chartIndex(),at=(v:number)=>Math.floor(v/coarse);
  // Some point of some road this close means the closest road is no further.
  let limit=Infinity;
  for(let x=at(p.x)-1;x<=at(p.x)+1;x++) for(let z=at(p.z)-1;z<=at(p.z)+1;z++)
    for(const s of dots.get(x+","+z)??[]) limit=Math.min(limit,Math.hypot(s.x-p.x,s.z-p.z));
  if(limit>4*coarse) return;
  const reach=limit+bias+1e-6,found=new Set<number>();
  for(let x=at(p.x-reach);x<=at(p.x+reach);x++) for(let z=at(p.z-reach);z<=at(p.z+reach);z++)
    for(const index of spans.get(x+","+z)??[]) found.add(index);
  return [...found].sort((a,b)=>a-b).map(index=>roads[index]);
}
export function closestRoad(p:T.Vector3, current=-1) {
  if(city){
    const local=localRoad(p,current);
    if(local.gap<23) return local;
  }
  let best=Infinity, index=0, t=0;
  for(const road of atlas && candidates(p,.3) || roads) {
    const bias=road.index===current ? .3 : 0;
    if(road.bounds.distanceToPoint(p)>best+bias) continue;
    const hit=nearest(p,road);
    if(hit.gap-bias<best) {
      best=hit.gap-bias;
      t=hit.t;
      index=road.index;
    }
  }
  return {index,t,gap:best+(index===current ? .3 : 0)};
}

// How far a place is from the nearest road, for choosing which wall of a building
// faces the street. On a streamed map this goes by the chart of the whole map, and
// not by whichever roads are loaded: then a building's door is in the same wall
// whichever way the vehicle came, and on a server and each of its browsers.
export function roadGap(p:T.Vector3) {
  if(!atlas) return closestRoad(p).gap;
  let best=Infinity;
  for(const road of candidates(p,0) ?? roads) {
    if(road.bounds.distanceToPoint(p)>best) continue;
    best=Math.min(best,nearest(p,road).gap);
  }
  return best;
}

// Whether the chart has a road within `reach` of a place.
function roadWithin(p:T.Vector3,reach:number) {
  const {spans}=chartIndex(),at=(v:number)=>Math.floor(v/coarse);
  for(let x=at(p.x-reach);x<=at(p.x+reach);x++) for(let z=at(p.z-reach);z<=at(p.z+reach);z++)
    for(const index of spans.get(x+","+z)??[]) {
      const road=roads[index];
      if(road.bounds.distanceToPoint(p)<=reach && nearest(p,road).gap<=reach) return true;
    }
  return false;
}

// Keep scenery clear of every street, including driveways through town. A streamed
// map goes by its chart here too, so that walls come out the same everywhere.
export function clearOfRoads(p:T.Vector3,radius:number) {
  if(atlas && radius<=12) return !roadWithin(p,radius+11.3);
  if(city && radius<=12) return localRoad(p,-1).gap>radius+11.3;
  return roads.every(road=>{
    const clearance=radius+Math.max(11.3,road.width/2+1);
    return road.bounds.distanceToPoint(p)>clearance || nearest(p,road).gap>clearance;
  });
}
function nearest(p:T.Vector3,road:typeof roads[number]) {
  const {curve,samples}=road;
  let best=Infinity, t=0;
  for(let i=1;i<samples.length;i++) {
    const a=samples[i-1], b=samples[i], x=b.x-a.x, z=b.z-a.z;
    const f=T.MathUtils.clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z),0,1);
    const error=(p.x-a.x-f*x)**2+(p.z-a.z-f*z)**2;
    if(error<best) {best=error; t=(i-1+f)/(samples.length-1);}
  }
  return {t,gap:Math.sqrt(best)};
}

const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const startPlane=frame(mainRoad,0).invert(), endPlane=frame(mainRoad,1).invert();
const backwards=repeat.clone().invert();

function locate(j:Journey, previous:number, p:T.Vector3, heading:number) {
  let lap=city ? 0 : Math.floor(previous/length);
  // Rebase into the neighboring copy without changing world heading.
  const seam=p.clone().applyMatrix4(endPlane).z<0 ? 1 :
    p.clone().applyMatrix4(startPlane).z>0 ? -1 : 0;
  if(!city && seam) {
    const transform=seam>0 ? backwards : repeat;
    p.applyMatrix4(transform);
    heading-=Math.atan2(transform.elements[8],transform.elements[0]);
    lap+=seam;
  }
  const current=alignedRoad(j);
  const sameLevel=grades.size ? localRoad(p,current,pavementLift(current,previous-j.spurOrigin)) : undefined;
  const hit=sameLevel && sameLevel.gap<23 ? sameLevel : closestRoad(p,current);
  const curve=roads[hit.index].curve;
  const t=hit.index ? hit.t : Math.min(hit.t,1-1e-10);
  const base=frame(curve,t);
  const relative=wrap(heading+Math.atan2(base.elements[8],base.elements[0]));
  const local=p.applyMatrix4(base.invert());
  j.spurOrigin=hit.index===1 ? (j.airportRoad ? j.spurOrigin : junction) : 0;
  j.airportRoad=hit.index===1;
  j.street=hit.index>1 ? hit.index : 0;
  j.distance=lap*length+j.spurOrigin+t*curve.getLength();
  j.lateral=local.x;
  j.longitudinal=local.z;
  j.reversed=Math.abs(relative)>Math.PI/2;
  j.yaw=wrap(relative-(j.reversed ? Math.PI : 0));
  j.turnStart=0;
}

// On even-lane divided roads the OSM centreline is a lane divider.
export function laneCenter(index:number,distance:number){
  const section=grades.get(index)?.sections.find(s=>s.a<=distance && distance<=s.b);
  return section && section.lanes%2===0 ? 3.65/(2*mapMetres) : 0;
}
function center(j:Journey,beatty:boolean) {
  return !beatty && j.lateral < -14 ? -28 : 0;
}
// Legacy saves encode the second road as street zero plus airportRoad.
export function alignedRoad(j:Journey){
  return j.street || (j.airportRoad ? 1 : 0);
}
export function onRoad(j:Journey,beatty:boolean) {
  const index=alignedRoad(j);
  const at=j.distance-j.spurOrigin;
  const section=grades.get(index)?.sections.find(s=>s.a<=at && at<=s.b);
  return Math.hypot(j.longitudinal,j.lateral-center(j,beatty))<=(section ? halfWidth(section.lanes) : roads[index].width/2);
}

function poseAt(j:Journey,distance:number,beatty:boolean) {
  if(!beatty) return {p:new T.Vector3(j.lateral,0,-distance),heading:j.yaw+(j.reversed ? Math.PI : 0)};
  const pose=viewAt(distance,j.airportRoad,j).invert();
  return {p:new T.Vector3().setFromMatrixPosition(pose),heading:Math.atan2(-pose.elements[8],pose.elements[10])};
}

// A vehicle part of the way from one place to another, when the two are measured
// along different roads: as a place on the first road. Further apart than `leap`,
// it did not drive there, so it stays where it was.
type Lay=Pick<Journey,"distance"|"lateral"|"longitudinal"|"yaw"|"reversed"|"street"|"airportRoad"|"turnStart"|"spurOrigin">;
export function slide(from:Lay,to:Lay,t:number,leap:number):Pick<Journey,"lateral"|"longitudinal"|"yaw"> {
  const {lateral,longitudinal,yaw}=from;
  if(from.turnStart) return {lateral,longitudinal,yaw};
  const a=poseAt(from as Journey,from.distance,true), b=poseAt(to as Journey,to.distance,true);
  if(a.p.distanceTo(b.p)>leap) return {lateral,longitudinal,yaw};
  const p=a.p.lerp(b.p,t), heading=a.heading+wrap(b.heading-a.heading)*t;
  const curve=from.street ? roads[from.street].curve : from.airportRoad ? branch : mainRoad;
  const local=city ? from.distance : T.MathUtils.euclideanModulo(from.distance,length);
  const base=frame(curve,T.MathUtils.clamp((local-(from.street || from.airportRoad ? from.spurOrigin : 0))/curve.getLength(),0,1));
  const relative=wrap(heading+Math.atan2(base.elements[8],base.elements[0]));
  p.applyMatrix4(base.invert());
  return {lateral:p.x,longitudinal:p.z,yaw:wrap(relative-(from.reversed ? Math.PI : 0))};
}

// Where a vehicle is on the map, in map units, and its heading in radians. The
// highway and Beatty repeat, so there it is the place within one repeat.
export function mapPose(j:Journey,mapped:boolean) {
  const {p:{x,z},heading}=poseAt(j,j.distance,mapped);
  return {x,z,heading};
}

export let planRoute=atlas ? localNetwork([],roads) : network([mainWay,spurWay,...streets],roads);
const installed=new Set<WindowCurve>();
// Each road's loaded stretches, as curves and as the pieces they are indexed by.
let laid=new Map<number,{key:string;runs:WindowCurve["runs"];segments:Segment[]}>();
let loadedCenter:{east:number;south:number}|undefined;
export function installRoads(tiles:Map<string,Tile>,east:number,south:number){
  if(!atlas) return;
  const runs=edgeRuns([...tiles.values()].flatMap(tile=>tile.edges));
  for(const curve of installed) curve.runs=[];
  installed.clear();
  grades.clear();
  nearby.clear();
  lifted.clear();
  loadedCenter={east,south};
  for(const tile of tiles.values()){
    for(const [id,profile] of Object.entries(tile.profiles)) grades.set(Number(id),gradeProfile(profile));
    for(const [id,attributes] of Object.entries(tile.attributes)) Object.assign(roads[Number(id)],attributes);
  }
  const stretches=new Map<number,typeof runs>();
  for(const edges of runs){
    const r=edges[0][0];
    if(!stretches.has(r)) stretches.set(r,[]);
    stretches.get(r)!.push(edges);
  }
  const next:typeof laid=new Map();
  for(const [r,group] of stretches){
    const road=roads[r],curve=road.curve as WindowCurve;
    // Moving on by a tile leaves most roads loaded just as they were. Fitting
    // curves to them and sampling those is most of the work, so keep it.
    const key=group.map(edges=>edges[0][1]+"+"+edges.length).join();
    let kept=laid.get(r);
    if(kept?.key!==key){
      kept={key,runs:[],segments:[]};
      curve.runs=kept.runs;
      for(const edges of group){
        const run=splineRun(edges,project);
        kept.runs.push(run);
        // Keep the same sampling phase used by the resident road's spatial index.
        const count=Math.max(2,Math.ceil(curve.distance/3));
        const start=Math.floor(run.from/curve.distance*count);
        const end=Math.min(count,Math.ceil(run.end/curve.distance*count));
        let a=curve.getPointAt(start/count);
        for(let i=start+1;i<=end;i++){
          const b=curve.getPointAt(i/count);
          kept.segments.push({road,a,b,i,count});
          a=b;
        }
      }
    }
    curve.runs=kept.runs;
    installed.add(curve);
    kept.segments.forEach(indexSegment);
    next.set(r,kept);
  }
  laid=next;
  planRoute=localNetwork(runs,roads);
}
const straightLength=5000/1.8;
type Guidance={
  plan:Itinerary;
  progress:number;
  goal:Stop;
  distance:number;
  road:number;
  origin:T.Vector3;
  initialHeading:number;
  offset:number;
};
const guidance=new WeakMap<Journey,Guidance>();

function routeStart(j:Journey,beatty:boolean) {
  const road=beatty ? alignedRoad(j) : 0;
  const at=(city ? j.distance : T.MathUtils.euclideanModulo(j.distance,beatty ? length : straightLength))-(beatty ? j.spurOrigin : 0);
  return {road,at:T.MathUtils.clamp(at,0,roads[road].curve.getLength())};
}

const searches=new WeakMap<Journey,AbortController>();
const restoring=new WeakMap<Journey,Stop>();
export function restoreDestination(j:Journey,loaded:Promise<void>){
  if(!atlas || !j.destinationBeatty || j.destinationRoad<0 || j.arrived) return;
  const goal={road:j.destinationRoad,at:j.destinationAt};
  restoring.set(j,goal);
  void loaded.then(()=>{
    if(restoring.get(j)===goal) return requestDestination(j,true,goal);
  }).catch(error=>{
    if(restoring.get(j)===goal) console.warn("Saved route unavailable",error);
  }).finally(()=>{
    if(restoring.get(j)===goal) restoring.delete(j);
  });
}
export function clearRoute(j:Journey) {
  searches.get(j)?.abort();
  searches.delete(j);
  restoring.delete(j);
  guidance.delete(j);
  j.destinationRoad=-1;
  j.destinationAt=0;
  j.arrived=false;
}

export function downtownViaTurnpike(j:Journey){
  const stop=(key:string)=>{
    const {street,distance}=floridaEntry(key);
    return {road:street,at:distance};
  };
  return requestDestination(j,true,stop("downtown"),[stop("turnpike")]);
}

export async function requestDestination(j:Journey,beatty:boolean,goal:Stop,via:Stop[]=[]){
  searches.get(j)?.abort();
  const local=via.length?undefined:selectDestination(j,beatty,goal);
  if(local || !atlas || !beatty) return local;
  const search=new AbortController();
  searches.set(j,search);
  try{
    const start=routeStart(j,true);
    const plan=await pageRoute(atlas,roads,project,start,goal,search.signal,via);
    if(search.signal.aborted || !plan) return;
    const current=routeStart(j,true);
    if(current.road!==start.road || Math.abs(current.at-start.at)>1) throw Error("Start moved during search");
    return selectDestination(j,true,goal,plan);
  }finally{
    if(searches.get(j)===search) searches.delete(j);
  }
}

export function selectDestination(j:Journey,beatty:boolean,goal:Stop,prepared?:Itinerary) {
  const start=routeStart(j,beatty);
  const plan=prepared??(beatty ? planRoute(start,goal) : straightPlan(start.at,goal.at,j.lateral));
  if(!plan) return;
  const pose=poseAt(j,j.distance,beatty);
  if(!beatty) pose.p.z=-start.at;
  j.destinationBeatty=beatty;
  j.destinationRoad=goal.road;
  j.destinationAt=goal.at;
  j.arrived=false;
  const state={plan,goal,offset:laneCenter(start.road,start.at),progress:0,distance:j.distance,road:start.road,
    origin:pose.p,initialHeading:pose.heading};
  guidance.set(j,state);
  return state;
}

// A server plans the route, and its browsers only show it. This is what they need
// for that: where it goes, how far along the vehicle is and the turns to come. The
// line is thinned out and packed, because a long trip has tens of thousands of points.
export type RouteNews={goal:Stop;total:number;progress:number;turns:Itinerary["turns"];line:string};
const lines=new WeakMap<Itinerary,string>();
const lineSpacing=16;
function packLine(points:T.Vector3[]) {
  const numbers:number[]=[];
  let last:T.Vector3|undefined,x=0,z=0;
  points.forEach((p,i)=>{
    if(last && i<points.length-1 && last.distanceTo(p)<lineSpacing) return;
    last=p;
    const a=Math.round(p.x*10),b=Math.round(p.z*10);
    numbers.push(a-x,b-z);
    x=a;z=b;
  });
  return numbers.map(n=>n.toString(36)).join();
}
function unpackLine(line:string) {
  const numbers=line ? line.split(",").map(n=>parseInt(n,36)) : [],points:T.Vector3[]=[];
  let x=0,z=0;
  for(let i=0;i+1<numbers.length;i+=2) points.push(new T.Vector3((x+=numbers[i])/10,0,(z+=numbers[i+1])/10));
  return points;
}
export function routeNews(j:Journey):RouteNews|undefined {
  const state=j.destinationRoad>=0 ? guidance.get(j) : undefined;
  if(!state || state.goal.road!==j.destinationRoad || state.goal.at!==j.destinationAt) return;
  let line=lines.get(state.plan);
  if(line===undefined) lines.set(state.plan,line=packLine(state.plan.points));
  return {goal:state.goal,total:state.plan.total,progress:Math.round(state.progress*10)/10,turns:state.plan.turns,line};
}
// The journeys that are shown what a server planned, and the line each last heard of.
const followed=new WeakMap<Journey,string>();
export function adoptRoute(j:Journey,news?:RouteNews|null) {
  let state=news ? guidance.get(j) : undefined;
  if(!news) guidance.delete(j);
  else if(!state || followed.get(j)!==news.line) {
    const points=unpackLine(news.line);
    state={plan:{points,turns:news.turns,total:news.total,curve:undefined,legs:[]},goal:news.goal,progress:news.progress,
      distance:j.distance,road:alignedRoad(j),origin:points[0]??new T.Vector3(),initialHeading:0,offset:0};
    guidance.set(j,state);
  }
  followed.set(j,news?.line??"");
  if(!state || !news) return;
  Object.assign(state.plan,{turns:news.turns,total:news.total});
  Object.assign(state,{goal:news.goal,progress:news.progress});
}

export function activeRoute(j:Journey,beatty:boolean) {
  if(j.destinationRoad<0) return;
  const state=guidance.get(j);
  if(followed.has(j)) return state;
  if(state && state.goal.road===j.destinationRoad && state.goal.at===j.destinationAt &&
     state.distance===j.distance && state.road===alignedRoad(j)) return state;
  const arrived=j.arrived;
  const rebuilt=selectDestination(j,beatty,{road:j.destinationRoad,at:j.destinationAt});
  j.arrived=arrived;
  return rebuilt;
}

export function routeSpeed(j:Journey,beatty:boolean) {
  if(!j.autopilot || j.destinationRoad<0) return Infinity;
  if(restoring.has(j)) return 0;
  const state=activeRoute(j,beatty);
  if(!state) {j.command("stop"); return 0;}
  const left=state.plan.total-state.progress;
  const turning=state.plan.turns.some(t=>t.at-state.progress<6 && t.at-state.progress>-14);
  return Math.min(turning ? 2 : 5, Math.max(.25,Math.sqrt(5*Math.max(0,left))));
}

function follow(j:Journey, beatty:boolean, travel:number, camper:boolean, blocked:(p:T.Vector3,h:number)=>boolean) {
  const state=activeRoute(j,beatty);
  if(!state) {
    j.odometer=Math.max(0,j.odometer-travel);
    j.command("stop");
    return 0;
  }
  const {plan,progress,goal}=state;
  const next=Math.min(progress+travel,plan.total);
  const t=plan.total ? next/plan.total : 1;
  const p=plan.curve?.getPointAt(t) ?? plan.points[0].clone();
  const forward=plan.curve?.getTangentAt(t);
  let heading=forward ? Math.atan2(forward.x,-forward.z) : state.initialHeading;
  // Blend from the actual start pose when resuming on a shoulder or facing back.
  const blend=Math.min(1,next/Math.min(12,plan.total || 1));
  if(camper && beatty && grades.size){
    const lane=laneCenter(alignedRoad(j),j.distance-j.spurOrigin);
    state.offset=T.MathUtils.lerp(state.offset,lane,Math.min(1,travel*.16));
    const offset=state.offset*blend;
    p.x+=Math.cos(heading)*offset;
    p.z+=Math.sin(heading)*offset;
  }
  p.addScaledVector(state.origin.clone().sub(plan.points[0]),1-blend);
  heading+=wrap(state.initialHeading-heading)*(1-blend);
  const previous=j.distance;
  const lap=city ? 0 : Math.floor(previous/(beatty ? length : straightLength));
  if(!beatty) p.z-=lap*straightLength;
  if(blocked(p,heading)) return 0;
  if(beatty) locate(j,previous,p,heading);
  else {
    j.distance=-p.z;
    j.lateral=p.x;
    j.reversed=Math.cos(heading)<0;
    j.yaw=wrap(heading-(j.reversed ? Math.PI : 0));
  }
  state.progress=next;
  if(next===plan.total) {
    if(beatty) {
      j.street=goal.road>1 ? goal.road : 0;
      j.airportRoad=goal.road===1;
      j.distance=city ? goal.at : lap*length+Math.min(length-.0001,goal.at);
      j.spurOrigin=j.lateral=j.longitudinal=j.yaw=0;
      if(camper) j.lateral=laneCenter(goal.road,goal.at);
      const tangent=roads[goal.road].curve.getTangentAt(goal.at/roads[goal.road].curve.getLength());
      j.reversed=tangent.x*Math.sin(heading)-tangent.z*Math.cos(heading)<0;
    }
    j.odometer=Math.max(0,j.odometer-(travel-(next-progress)));
    j.command("stop");
    j.arrived=true;
  }
  state.distance=j.distance;
  state.road=alignedRoad(j);
  return next-progress;
}

// Leave out the surroundings to drive through everything. `piloted` is whether the
// autopilot drove this stride. It has let go by now if the stride emptied the battery.
export function driveStep(j:Journey,previous:number,beatty:boolean,
    surroundings?:{obstacles:import("./obstacles.ts").Obstacles; extent:import("./extent.ts").Extent},piloted=j.autopilot) {
  const obstacles=surroundings?.obstacles, extent=surroundings?.extent;
  const travel=j.distance-previous;
  if(!travel) return 0;
  j.distance=previous;
  // Keep one tile of margin for the trailer and road furniture while a
  // replacement window is delayed. Do not drive on the coarse chart.
  const ground=atlas?poseAt(j,previous,beatty).p:undefined;
  if(ground && (restoring.has(j) || !loadedCenter ||
    Math.max(Math.abs(ground.x*mapMetres-loadedCenter.east),Math.abs(ground.z*mapMetres-loadedCenter.south))>tileSize*2.5)){
    j.odometer=Math.max(0,j.odometer-Math.abs(travel));
    return 0;
  }
  const sign=j.reversed ? -1 : 1;
  if(piloted && !onRoad(j,beatty)) {
    j.odometer=Math.max(0,j.odometer-Math.abs(travel));
    j.command("stop");
    return 0;
  }
  const before=extent && obstacles ? poseAt(j,previous,beatty) : undefined;
  const blocked=(p:T.Vector3,heading:number)=>{
    if(!obstacles || !extent) return false;
    const floor=pavementLift(alignedRoad(j),j.distance-j.spurOrigin);
    const bend=before && extent.trailer ? articulate(before,{p,heading},j.trailerAngle,extent.scale) : 0;
    const free=obstacles.clearance(extent,p.x,p.z,heading,floor,bend);
    // Something built around an old save's parking spot does not trap it there.
    if(Math.abs(bend)<=maxBend && free>=extent.height && (!obstacles.blocked(extent,p.x,p.z,heading,bend) ||
      !!before && obstacles.blocked(extent,before.p.x,before.p.z,before.heading,j.trailerAngle))){
      j.trailerAngle=bend;
      return false;
    }
    j.clearance=free<extent.height ? free*1.8 : 0;
    j.odometer=Math.max(0,j.odometer-Math.abs(travel));
    j.command("stop");
    j.blocked=true;
    return true;
  };
  j.blocked=false;
  if(piloted && j.destinationRoad>=0 && travel>0) return follow(j,beatty,travel,!!extent?.keepsLane,blocked);
  if(piloted && !j.turnStart) {
    // Ease onto the selected centerline, then follow its exact tangent.
    const {lateral,longitudinal,yaw}=j;
    const fraction=Math.min(1,Math.abs(travel)*.16);
    const target=extent?.keepsLane && beatty ? laneCenter(alignedRoad(j),j.distance-j.spurOrigin) : center(j,beatty);
    j.lateral=T.MathUtils.lerp(lateral,target,fraction);
    j.longitudinal*=1-fraction;
    j.yaw*=1-fraction;
    if(Math.abs(j.lateral-target)<.01) j.lateral=target;
    if(Math.abs(j.yaw)<.0005) j.yaw=0;
    if(Math.abs(j.longitudinal)<.001) j.longitudinal=0;
    j.distance=previous+sign*travel;
    limitSpur(j,previous);
    const next=poseAt(j,j.distance,beatty);
    if(blocked(next.p,next.heading)) {
      Object.assign(j,{lateral,longitudinal,yaw,distance:previous});
      return 0;
    }
    return sign*(j.distance-previous);
  }

  // Constant curvature over this step. Centered wheels hold world heading.
  const {p,heading}=poseAt(j,previous,beatty);
  const angle=travel*j.steering/15;
  const chord=angle ? travel*2*Math.sin(angle/2)/angle : travel;
  p.x+=chord*Math.sin(heading+angle/2);
  p.z-=chord*Math.cos(heading+angle/2);
  const nextHeading=heading+angle;
  if(blocked(p,nextHeading)) return 0;
  if(beatty) locate(j,previous,p,nextHeading);
  else {
    j.lateral=p.x;
    j.distance=-p.z;
    j.reversed=Math.cos(nextHeading)<0;
    j.yaw=wrap(nextHeading-(j.reversed ? Math.PI : 0));
  }
  return travel;
}

// Airport Road is a finite spur within each repeated highway section.
export function limitSpur(j: import("./power.ts").Journey, previous: number) {
  if (!city && !j.airportRoad && !j.street) return;
  const start = (city ? 0 : Math.floor(previous/length)*length)+j.spurOrigin;
  const end = start + roads[alignedRoad(j)].curve.getLength();
  const bounded = T.MathUtils.clamp(j.distance,start,end);
  if (bounded !== j.distance) {
    j.odometer -= Math.abs(j.distance-bounded);
    j.distance = bounded;
    j.command("stop");
  }
}

// Transform a fixed roadside point from the previous cab frame to the current one.
export function roadFrame(j:Journey, beatty:boolean) {
  return {
    distance:j.distance,
    view:beatty ? viewAt(j.distance,j.airportRoad,j) :
      new T.Matrix4().makeRotationY(j.yaw+(j.reversed ? Math.PI : 0)).multiply(new T.Matrix4().makeTranslation(-j.lateral,0,0))
  };
}

export function roadMotion(previous:ReturnType<typeof roadFrame>, j:Journey, beatty:boolean) {
  const delta=j.distance-previous.distance;
  const current=roadFrame(j,beatty).view;
  if (!delta && previous.view.equals(current)) return;
  if (beatty && !city) {
    // At a seam the next (or previous) cloned tile becomes the central one.
    const crossing=Math.floor(j.distance/length)-Math.floor(previous.distance/length);
    if (crossing>0) current.multiply(repeat.clone().invert());
    if (crossing<0) current.multiply(repeat);
  } else if(!beatty) {
    current.multiply(new T.Matrix4().makeTranslation(0,0,delta));
  }
  return current.multiply(previous.view.clone().invert());
}

export function floridaEntry(start:string) {
  if(atlas) return atlas.starts[start];
  if(start==="downtown") return {street:0,distance:length-975};
  if(start==="interchange"){
    const road=roads.find(r=>r.name==="I-4 E")!;
    const target=new T.Vector3();
    const turnpike=roads.find(r=>r.name==="Florida's Turnpike N")!;
    const span=grades.get(turnpike.index)!.sections.find(s=>s.layer)!;
    turnpike.curve.getPointAt((span.a+span.b)/2/turnpike.curve.getLength(),target);
    return {street:road.index,distance:nearest(target,road).t*road.curve.getLength()-110};
  }
  const name=start==="stcloud" ? "US 192 E" : start==="i4" ? "I-4 E" : "Florida's Turnpike N";
  const road=roads.find(r=>r.name===name)!;
  let distance=road.curve.getLength()/2;
  if(start==="stcloud"){
    // Approach New York Avenue on 13th Street.
    const points=road.way.points, i=points.findIndex(p=>p[0]==="617508853");
    const lengths=road.curve.getLengths();
    distance=lengths[Math.round(i*(lengths.length-1)/(points.length-1))]-180;
  }
  return {street:road.index,distance};
}

// Anchor the two demonstration drives to ramp nodes, independent of the
// order in which ways appear in the next Orlando extract.
export function rampDrive(start:string){
  if(atlas) return atlas.starts[start];
  const exit=start==="offramp";
  const ramp=roads.find(r=>r.way.id===(exit?"710290090":"603480680"))!;
  const merge=roads.find(r=>r.way.id===(exit?"975286324":"603480678"))!;
  const from=exit ? roads.find(r=>r.name==="I-4 E")! : ramp;
  const to=roads.find(r=>r.name===(exit?"Florida's Turnpike S":"I-4 W"))!;
  const distance=exit ? nearest(ramp.samples[0],from).t*from.curve.getLength()-65 : 0;
  const at=nearest(merge.samples.at(-1)!,to).t*to.curve.getLength()+90;
  return {street:from.index,distance,goal:{road:to.index,at}};
}
