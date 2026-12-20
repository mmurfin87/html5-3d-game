import * as T from "three";
import { us95, airportRoad, streets, buildings } from "./beatty.ts";

// Local east / south coordinates in the game's 1.8 metre units.
type Point = [string, number, number];
const [, lon, lat] = us95.points[0];
const scale = 111195 / 1.8;
function project([,x,y]: Point) {
  return new T.Vector3((x-lon)*scale*Math.cos(lat*Math.PI/180), 0, (lat-y)*scale);
}
function path(points: Point[]) {
  const curve = new T.CatmullRomCurve3(points.map(project));
  curve.arcLengthDivisions = points.length * 80;
  return curve;
}
export const mainRoad = path(us95.points);
export const branch = path(airportRoad.points);
export const blocks=buildings.map(ring=>ring.map(([x,y])=>project(["",x,y])));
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
const junctionIndex = us95.points.findIndex(([id]) => id === airportRoad.points[0][0]);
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
export const junction=junctionDistance();
export const turnLead=26;
export const turnCutoff=2;
export function roadLabel(j:Journey,beatty:boolean) {
  if(j.blocked) return "Obstacle";
  if(!onRoad(j,beatty)) return "Off road";
  if(j.turnStart) return j.reversed ? "↱ Airport Rd" : "↰ Airport Rd";
  if(j.street) return roads[j.street].name;
  if(j.airportRoad) return "Airport Rd";
  if(beatty) {
    const ahead=(junction-T.MathUtils.euclideanModulo(j.distance,length))*(j.reversed ? -1 : 1);
    const arrow=j.reversed ? "→" : "←";
    if(ahead>turnCutoff && ahead<=turnLead) return arrow+" Airport Rd now";
    if(ahead>turnLead && ahead<90) return arrow+" Airport Rd "+Math.round(ahead*1.8)+" m";
  }
  return Math.abs(j.lateral-center(j,beatty))>4 ? "Shoulder" : beatty ? "US 95" : "Highway";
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
  const local=T.MathUtils.euclideanModulo(distance,length);
  if(turnStart) {
    const turn=connector(turnStart,lateral,yaw,sign);
    return frame(turn,T.MathUtils.clamp(sign*(local-turnStart)/turn.getLength(),0,1)).invert();
  }
  const side=alignment.street ? roads[alignment.street].curve : branch;
  const pose=airportRoad || alignment.street
    ? frame(side,T.MathUtils.clamp((local-spurOrigin)/side.getLength(),0,1))
    : frame(mainRoad,local/length);
  return pose.multiply(new T.Matrix4().makeTranslation(lateral,0,alignment.longitudinal??0))
    .multiply(new T.Matrix4().makeRotationY((alignment.reversed ? Math.PI : 0)-yaw)).invert();
}

// Project onto a road only to identify pavement and provide a reference for
// the map and autopilot. Retain both residual coordinates, including at ends.
export const roads=[us95,airportRoad,...streets].map((way,index)=>{
  const curve=index===0 ? mainRoad : index===1 ? branch : path(way.points);
  const kind=way.tags.highway;
  const width=index===0 ? 21 : kind==="track" ? 10 : kind==="service" ? 11 : kind==="secondary" ? 17 : 15;
  const name=index===0 ? "US 95" : way.tags.name || (kind==="track" ? "Dirt track" : "Service road");
  const samples=curve.getSpacedPoints(Math.max(2,Math.ceil(curve.getLength()/3)));
  return {curve,index,kind,width,name,samples,bounds:new T.Box3().setFromPoints(samples)};
});
export function closestRoad(p:T.Vector3, current=-1) {
  let best=Infinity, index=0, t=0;
  for(const road of roads) {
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

// Keep scenery clear of every street, including driveways through town.
export function clearOfRoads(p:T.Vector3,radius:number) {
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
  let lap=Math.floor(previous/length);
  // Rebase into the neighboring copy without changing world heading.
  const seam=p.clone().applyMatrix4(endPlane).z<0 ? 1 :
    p.clone().applyMatrix4(startPlane).z>0 ? -1 : 0;
  if(seam) {
    const transform=seam>0 ? backwards : repeat;
    p.applyMatrix4(transform);
    heading-=Math.atan2(transform.elements[8],transform.elements[0]);
    lap+=seam;
  }
  const current=j.street || (j.airportRoad ? 1 : 0);
  const hit=closestRoad(p,current);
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

function center(j:Journey,beatty:boolean) {
  return !beatty && j.lateral < -14 ? -28 : 0;
}
export function onRoad(j:Journey,beatty:boolean) {
  return Math.abs(j.longitudinal)<.1 && Math.abs(j.lateral-center(j,beatty))<=roads[j.street || (j.airportRoad ? 1 : 0)].width/2;
}

function poseAt(j:Journey,distance:number,beatty:boolean) {
  if(!beatty) return {p:new T.Vector3(j.lateral,0,-distance),heading:j.yaw+(j.reversed ? Math.PI : 0)};
  const pose=viewAt(distance,j.airportRoad,j).invert();
  return {p:new T.Vector3().setFromMatrixPosition(pose),heading:Math.atan2(-pose.elements[8],pose.elements[10])};
}

export function driveStep(j:Journey,previous:number,beatty:boolean,obstacles?:import("./obstacles.ts").Obstacles) {
  const travel=j.distance-previous;
  if(!travel) return 0;
  j.distance=previous;
  const sign=j.reversed ? -1 : 1;
  if(j.autopilot && !onRoad(j,beatty)) {
    j.odometer=Math.max(0,j.odometer-Math.abs(travel));
    j.command("stop");
    return 0;
  }
  const blocked=(p:T.Vector3,heading:number)=>{
    if(!obstacles?.blocked(p.x,p.z,heading)) return false;
    j.odometer=Math.max(0,j.odometer-Math.abs(travel));
    j.command("stop");
    j.blocked=true;
    return true;
  };
  j.blocked=false;
  if(j.autopilot && !j.turnStart) {
    // Ease onto the selected centerline, then follow its exact tangent.
    const {lateral,longitudinal,yaw}=j;
    const fraction=Math.min(1,Math.abs(travel)*.16);
    j.lateral=T.MathUtils.lerp(lateral,center(j,beatty),fraction);
    j.longitudinal*=1-fraction;
    j.yaw*=1-fraction;
    if(Math.abs(j.lateral-center(j,beatty))<.01) j.lateral=center(j,beatty);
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
  if (!j.airportRoad && !j.street) return;
  const start = Math.floor(previous/length)*length+j.spurOrigin;
  const end = start + roads[j.street || 1].curve.getLength();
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
  if (beatty) {
    // At a seam the next (or previous) cloned tile becomes the central one.
    const crossing=Math.floor(j.distance/length)-Math.floor(previous.distance/length);
    if (crossing>0) current.multiply(repeat.clone().invert());
    if (crossing<0) current.multiply(repeat);
  } else {
    current.multiply(new T.Matrix4().makeTranslation(0,0,delta));
  }
  return current.multiply(previous.view.clone().invert());
}
