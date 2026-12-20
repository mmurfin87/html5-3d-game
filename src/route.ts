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
export function viewAt(distance: number, airportRoad = false) {
  if (airportRoad) return frame(branch,Math.min(1,T.MathUtils.euclideanModulo(distance,length)/branch.getLength())).invert();
  return frame(mainRoad,T.MathUtils.euclideanModulo(distance,length)/length).invert();
}

// Airport Road is a finite spur within each repeated highway section.
export function limitSpur(j: import("./power.ts").Journey, previous: number) {
  if (!j.airportRoad) return;
  const start = Math.floor(previous/length)*length;
  const end = start + branch.getLength();
  const bounded = T.MathUtils.clamp(j.distance,start,end);
  if (bounded !== j.distance) {
    j.odometer -= Math.abs(j.distance-bounded);
    j.distance = bounded;
    j.command("stop");
  }
}
