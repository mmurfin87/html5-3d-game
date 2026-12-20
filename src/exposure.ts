import type { Position } from "./ship.ts";

// Main hull, cab, Engineering room and motor bay. These bounds also feed
// the vehicle fog shader. The open service aisle between the bays is exposed.
export const shelter = [
  { left:-4.5, right:4.5, front:-7.5, rear:7.5, bottom:0, top:6.9 },
  { left:-3.5, right:.5, front:-9.55, rear:-7.5, bottom:0, top:1.8 },
  { left:-2.5, right:2.5, front:-9.54, rear:-7.5, bottom:-1.9, top:0 },
  { left:-2.5, right:2.5, front:2.5, rear:7.5, bottom:-1.9, top:0 },
];

export function exposed(p: Position) {
  // Test the torso, away from shared deck boundaries.
  const y = p.deck*1.9+.8;
  return p.deck>2 || !shelter.some(b=>p.x>=b.left && p.x<=b.right &&
    p.z>=b.front && p.z<=b.rear && y>b.bottom && y<b.top);
}

export type Wind = {east:number; forward:number};
export const windThreshold = 45; // km/h including gusts

// Input and output are world displacements. Preserve the perpendicular
// stride while resisting upwind motion and adding a bounded downwind push.
export function windStep(dx:number,dz:number,dt:number,wind:Wind) {
  const speed=Math.hypot(wind.east,wind.forward);
  if(speed<=windThreshold) return {dx,dz};
  const t=Math.min(1,(speed-windThreshold)/55);
  const force=t*t*(3-2*t);
  const x=wind.east/speed, z=-wind.forward/speed;
  const along=dx*x+dz*z;
  const push=Math.max(-along*.94,dt*2.3);
  return {dx:dx+x*push*force,dz:dz+z*push*force};
}
