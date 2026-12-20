import * as T from "three";
import { us95, airportRoad } from "./beatty.ts";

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
export const length = mainRoad.getLength();

// Local -Z points along the highway. Use the same frame for pavement and driving.
export function frame(curve: T.Curve<T.Vector3>, t: number) {
  const tangent = curve.getTangentAt(t);
  return new T.Matrix4().makeRotationY(Math.atan2(-tangent.x,-tangent.z))
    .setPosition(curve.getPointAt(t));
}
export const repeat = frame(mainRoad,1).multiply(frame(mainRoad,0).invert());
type Journey = import("./power.ts").Journey;
export type Alignment = Partial<Pick<Journey,"turnStart"|"spurOrigin"|"lateral"|"yaw">>;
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
  if(j.turnStart) return "↰ Airport Rd";
  if(j.airportRoad) return "Airport Rd";
  if(beatty) {
    const ahead=junction-T.MathUtils.euclideanModulo(j.distance,length);
    if(ahead>turnCutoff && ahead<=turnLead) return "← Airport Rd now";
    if(ahead>turnLead && ahead<90) return "← Airport Rd "+Math.round(ahead*1.8)+" m";
  }
  return Math.abs(j.lateral)>4 ? "Shoulder" : beatty ? "US 95" : "Highway";
}
const exitDistance = 22;

// Join the actual approach pose to the outbound tangent at constant arc speed.
function connector(start:number, offset:number, yaw:number) {
  const approach=frame(mainRoad,start/length);
  const a=new T.Vector3(offset,0,0).applyMatrix4(approach);
  const forward=new T.Vector3(Math.sin(yaw),0,-Math.cos(yaw)).transformDirection(approach);
  const exit=exitDistance/branch.getLength();
  const d=branch.getPointAt(exit);
  const b=a.clone().addScaledVector(forward,Math.max(4,(junction-start)*.64));
  const c=d.clone().addScaledVector(branch.getTangentAt(exit),-(exitDistance+offset)*.64);
  return new T.CubicBezierCurve3(a,b,c,d);
}

export function viewAt(distance:number, airportRoad=false, alignment:Alignment={}) {
  const {turnStart=0,spurOrigin=0,lateral=0,yaw=0}=alignment;
  const local=T.MathUtils.euclideanModulo(distance,length);
  if(turnStart) {
    const turn=connector(turnStart,lateral,yaw);
    return frame(turn,T.MathUtils.clamp((local-turnStart)/turn.getLength(),0,1)).invert();
  }
  const pose=airportRoad
    ? frame(branch,T.MathUtils.clamp((local-spurOrigin)/branch.getLength(),0,1))
    : frame(mainRoad,local/length);
  return pose.multiply(new T.Matrix4().makeTranslation(lateral,0,0))
    .multiply(new T.Matrix4().makeRotationY(-yaw)).invert();
}

export function driveStep(j:Journey, previous:number, beatty:boolean) {
  const travel=j.distance-previous;
  if(!travel) return;
  const local=T.MathUtils.euclideanModulo(previous,length);
  if(beatty && !j.airportRoad && !j.turnStart && travel>0 && j.steering<-.45 &&
     local+travel>=junction-turnLead && local<junction-turnCutoff) {
    j.turnStart=Math.max(local,junction-turnLead);
  }
  if(j.turnStart) {
    const finish=j.turnStart+connector(j.turnStart,j.lateral,j.yaw).getLength();
    if(local+travel>=finish) {
      // Keep journey distance continuous for weather, tracks and moving actors.
      j.spurOrigin=finish-exitDistance;
      j.airportRoad=true;
      j.turnStart=j.lateral=j.yaw=0;
    } else if(local+travel<j.turnStart) j.turnStart=0;
    return;
  }

  // Road-relative steering. Neutral straightens without recentering.
  const target=j.autopilot ? T.MathUtils.clamp(-j.lateral*.3,-.28,.28) : j.steering*.36;
  const rate=Math.abs(travel)*.16;
  j.yaw+=T.MathUtils.clamp(target-j.yaw,-rate,rate);
  const limit=j.airportRoad ? 2.4 : beatty ? 6.4 : 5.2;
  const next=j.lateral+travel*Math.sin(j.yaw);
  j.lateral=T.MathUtils.clamp(next,-limit,limit);
  j.distance=previous+travel*Math.cos(j.yaw);
  if(next!==j.lateral) j.yaw=0;
  limitSpur(j,previous);
}

// Airport Road is a finite spur within each repeated highway section.
export function limitSpur(j: import("./power.ts").Journey, previous: number) {
  if (!j.airportRoad) return;
  const start = Math.floor(previous/length)*length+j.spurOrigin;
  const end = start + branch.getLength();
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
      new T.Matrix4().makeRotationY(j.yaw).multiply(new T.Matrix4().makeTranslation(-j.lateral,0,0))
  };
}

export function roadMotion(previous:ReturnType<typeof roadFrame>, j:Journey, beatty:boolean) {
  const delta=j.distance-previous.distance;
  if (!delta) return;
  const current=roadFrame(j,beatty).view;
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
