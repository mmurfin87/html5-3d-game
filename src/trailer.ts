import {semiSize} from "./worldScale.ts";

export const pin=6.97;
export const rear=semiSize.trailerFront+semiSize.trailerLength;
export const wheelbase=rear-4.9-pin;
export const maxBend=Math.PI*65/180;

type Pose={p:{x:number;z:number};heading:number};
// Positive heading turns the tractor right. Positive articulation swings
// the rear toward local +X. Project the old tandem centre onto the new
// kingpin circle, enforcing rolling without sideways axle slip.
export function articulate(before:Pose,after:Pose,bend:number,scale:number){
  const a=before.heading,b=after.heading;
  const dx=(before.p.x-after.p.x)*scale+pin*(Math.sin(b)-Math.sin(a));
  const dz=(before.p.z-after.p.z)*scale+pin*(Math.cos(a)-Math.cos(b));
  const x=dx-wheelbase*Math.sin(a-bend),z=dz+wheelbase*Math.cos(a-bend);
  const next=b+Math.atan2(x,z);
  return Math.atan2(Math.sin(next),Math.cos(next));
}

// Road walking coordinates are in tractor cells, with +Z aft.
export function trailerLocal(p:{x:number;z:number},bend:number){
  const c=Math.cos(bend),s=Math.sin(bend);
  return {x:p.x*c-(p.z-pin)*s,z:pin+p.x*s+(p.z-pin)*c};
}

export const cargoFloor=2.03;
export function cargoHeight(p:{x:number;z:number},bend:number){
  const {x,z}=trailerLocal(p,bend);
  if(z>=semiSize.trailerFront && z<=rear && Math.abs(x)<semiSize.width/2) return cargoFloor;
  if(z>rear && z<rear+3 && Math.abs(x)<=1) return cargoFloor*(1-(z-rear)/3);
  return 0;
}

export function semiRoadFits(p:{x:number;z:number},bend:number){
  const {x,z}=trailerLocal(p,bend);
  const side=Math.abs(x),half=semiSize.width/2;
  if(Math.abs(p.x)<2.96 && p.z>-8.5 && p.z<9.7){
    // Leave a path from the two cab steps to the ground.
    if(Math.abs(p.x)<2 || Math.abs(p.z+2.25)>.31) return false;
  }
  if(z>semiSize.trailerFront-.35 && z<rear+.35 && side<half+.35){
    if(z>semiSize.trailerFront+.4 && z<rear-.35 && side<half-.4) return true;
    return side<=1 && z>=rear-.4;
  }
  if(z>=rear+.35 && z<rear+3 && side>1 && side<1.35) return false;
  return (Math.abs(p.x)<=9 && p.z>=-12 && p.z<=11) ||
    (side<=9 && z>=pin-4 && z<=rear+7);
}
