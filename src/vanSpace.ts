import type { Position } from "./ship.ts";
import { roadDeck } from "./exterior.ts";

// The cockpit uses shared deck coordinates. Road positions are relative to
// the vehicle centre, like footprints, weather and other outdoor actors.
export const vanOrigin = {x:1.5, z:5.75, height:.89};

export function vanLocal(p:Position): Position {
  return p.deck === roadDeck
    ? {deck:0,x:p.x-vanOrigin.x,z:p.z-vanOrigin.z}
    : p;
}

export function vanRoad(x:number,z:number): Position {
  return {deck:roadDeck,x:x+vanOrigin.x,z:z+vanOrigin.z};
}

export function vanDoorway(x:number,z:number) {
  return Math.abs(z+8) <= .300001 && Math.abs(Math.abs(x+1.5)-2) <= .46;
}

export function vanRoadFits(p:Position) {
  const {x,z} = vanLocal(p);
  if (Math.abs(p.x)>7 || Math.abs(p.z)>9) return false;
  return (Math.abs(p.x)>=2 && vanDoorway(x,z)) || Math.abs(p.x)>=2.45 || z<=-10.55 || z>=-1.2;
}

// The running boards bridge the height difference over the first metre.
export function vanFloorHeight(p:Position) {
  if (p.deck !== roadDeck) return 0;
  const {z} = vanLocal(p);
  if (Math.abs(z+8)>.5) return -vanOrigin.height;
  return -vanOrigin.height*Math.min(1,(Math.abs(p.x)-2)/.45);
}
