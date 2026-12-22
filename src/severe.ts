export const tornadoRadiusMetres = 1609.344 / 4; // Half-mile diameter
import { solarRail, solarPose, sectionPosition, sectionCount } from "./solarGeometry.ts";
import {stormBase, stormDefaults, type StormSettings} from "./stormSettings.ts";
import type { Cell } from "./fronts.ts";

export const scenarios = ["Downpour", "Blizzard", "Dense fog", "Hail", "Thunderstorm", "Tornado"] as const;
export type Scenario = typeof scenarios[number];

// A local air mass approaches from ahead. It loses its initial steering
// gradually as it mixes with the background upper wind.
export function disturbance(kind: Scenario, x: number, y: number, settings:StormSettings=stormDefaults) {
  const snow = kind === "Blizzard", fog = kind === "Dense fog";
  const rotating = kind === "Tornado";
  const base = snow ? stormBase.blizzard : stormBase.seeded;
  const electric = rotating || kind === "Thunderstorm" || kind === "Hail";
  return {
    x:x+(rotating ? 28 : 0), y:y+(rotating ? 650 : 210), vx:0, vy:-5, radius:rotating ? 1600 : fog ? 700 : base.radius*settings.size,
    age:0, life:fog || rotating ? 120 : Math.round(base.life*settings.duration),
    moisture:1, charge:electric ? .98 : 0,
    peak:fog ? 0 : rotating ? 7 : kind==="Thunderstorm" ? 18 : snow ? 44 : 105,
    airMass:snow ? -15 : fog ? 9 : 25, windTarget:snow ? 57 : fog ? 0 : 15,
    shearBoost:rotating ? 110 : 0, spin:false,
  };
}

export function vortex(c: Cell, fraction: number) {
  const age = c.age + fraction - 12;
  const remaining = Math.min(140-age,c.life-c.age-fraction);
  const depth = Math.max(0,Math.min(1,age/15,remaining/16));
  const stage = remaining<16 ? "Dissipating" : age<5 ? "Lowering" :
    age<15 ? "Funnel" : age<21 ? "Touchdown" : "Tornado";
  // Ground contact starts at age 15. Let suspended dust settle after lift-off.
  const dust = Math.max(0,Math.min(1,(age-15)/3,(remaining-10)/6));
  return { dust, x:c.x+c.vx*fraction, y:c.y+c.vy*fraction, depth, stage,
    power:depth };
}

export const strikeModel = {
  time:-1, originX:0, originY:0, x:0, y:0, altitude:0, intensity:0, target:"",
};
export type Strike = typeof strikeModel;

// Coordinates are world metres. Altitude is measured from the road.
export function discharge(c: Cell, time: number, road: number, extension: number, random: ()=>number): Strike {
  const intensity = c.charge;
  const angle = random()*Math.PI*2;
  const cloud = random()<.28;
  const radius = cloud ? 190 : Math.min(440,c.radius*.23)*Math.sqrt(random());
  let x = c.x+radius*Math.cos(angle), y = c.y+radius*Math.sin(angle);
  let target = cloud ? "Cloud" : "Ground", altitude = cloud ? 90 : 0;
  if (!cloud && Math.hypot(x,y-road)<24) {
    // Snap nearby leaders to exposed structure. Folded wings are sheltered.
    const side = x<0 ? -1 : 1;
    const panel = extension>.05 && Math.abs(x)>7;
    y = road + Math.max(-8,Math.min(8,y-road));
    if (Math.abs(x) <= 7 && Math.abs(y-road) < 2) {
      target = "PTZ camera";
      x = -.46*1.8;
      y = road-1.8;
      altitude = (4.4 + 7.13 + 2.65)*1.8;
    } else if (Math.abs(x) <= 7) {
      const aft = y < road;
      const radar = !aft && x >= 0;
      target = aft ? "Radio mast" : radar ? "Radar mast" : "Weather mast";
      x = (aft || radar ? .46 : -.46) * 1.8;
      y = road + (aft ? -6 : radar ? 5 : 3) * 1.8;
      altitude = (4.4 + 7.13 + (aft ? 3.36 : radar ? 1.79 : 1.65)) * 1.8;
    } else if (panel) {
      const section = Math.min(sectionCount-1,Math.floor(Math.abs(x)/11));
      const pose = solarPose(extension);
      const center = sectionPosition(pose,side,section);
      const height = center.y + 0.07;
      x = (side*solarRail.x + center.x*Math.cos(pose.tilt) - height*Math.sin(pose.tilt))*1.8;
      altitude = (4.4 + solarRail.y + center.x*Math.sin(pose.tilt) + height*Math.cos(pose.tilt))*1.8;
      target = (side<0 ? "Port" : "Starboard")+" solar "+(section+1);
    } else {
      x = side*3.6;
      altitude = 19;
      target = "Greenhouse frame";
    }
  }
  return {time,originX:c.x,originY:c.y,x,y,altitude,intensity,target};
}
