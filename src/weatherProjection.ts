import { tornadoRadiusMetres } from "./severe.ts";
import * as T from "three";

// Distances beyond the terrain draw radius are projected onto the horizon.
export function project(x:number,y:number,height:number,road:number) {
  const scale = horizonScale(x,y,road);
  return new T.Vector3(x*scale/1.8,height*scale/1.8-4.4,(road-y)*scale/1.8);
}

export function horizonScale(x:number,y:number,road:number){
  return Math.min(1,240/Math.max(1,Math.hypot(x,y-road)));
}

export const funnelRadius=tornadoRadiusMetres/1.8;
export const funnelHeight=850/1.8;
