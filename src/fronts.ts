import { vortex } from "./severe.ts";
import { visibility } from "./visibility.ts";
import { atmosphere, elevation } from "./atmosphere.ts";

import {stormBase, stormDefaults, type StormSettings} from "./stormSettings.ts";
const unit = (n: number) => Math.max(0, Math.min(1, n));
export const cellModel = {
  airMass:0, windTarget:0, shearBoost:0, spin:false,
  x: 0, y: 0, vx: 0, vy: 0, radius: 1200, age: 0, life: 120, moisture: 1, charge: 0, peak: 20,
};
export type Cell = typeof cellModel;

// Resolve travelling frontal bands from the pressure field at a fixed point.
// Hold hour constant to separate air mass changes from diurnal heating.
export function environment(seed: number, time: number, hour: number, x: number, y: number) {
  const air = atmosphere(seed, time, hour, x, y);
  const {surface:s, upper:u} = air;
  const past = atmosphere(seed, time - 15, hour, x, y).surface;
  const tendency = s.pressure - past.pressure;
  const change = s.temperature - past.temperature;
  const low = unit((1020 - s.pressure) / 22);
  const lift = unit(low * .65 - tendency * .16 + (540-u.pressure)/45);
  const front = lift < .35 ? "Stable" : change < -.35 ? "Cold front"
    : change > .35 ? "Warm front" : "Stationary front";
  const shear = Math.hypot(s.east-u.east, s.forward-u.forward);
  const instability = unit((s.temperature-u.temperature-28)/15) * unit((s.temperature+2)/18);
  const moisture = unit((s.humidity + .35*u.humidity - 65)/50);
  const cloud = unit(.68*moisture + .58*lift - .15);
  return {...air, tendency, lift, front, shear, instability, moisture, cloud};
}

export function evolve(cells: Cell[], seed: number, time: number, hour: number, road: number,
  random: () => number, settings:StormSettings=stormDefaults) {
  // One second of simulated weather. Keep a buffer beyond the 4 km map.
  for (let i=cells.length-1; i>=0; i--) {
    const c = cells[i];
    c.x += c.vx;
    c.y += c.vy;
    const {upper, moisture, instability, shear} = environment(seed,time,hour,c.x,c.y);
    const mixing = c.airMass ? .008 : 1;
    c.vx += (upper.east/3.6-c.vx)*mixing;
    c.vy += (upper.forward/3.6-c.vy)*mixing;
    c.age++;
    const loss = .45 + c.peak/140 - .35*moisture;
    c.moisture = unit(c.moisture - loss/c.life);
    // The injected column has a 43°C lapse, but cold surface air still
    // suppresses convection. Evaluate rotation only after the updraft builds.
    const buoyancy = c.airMass ? unit((c.airMass+2)/18) : instability;
    c.charge = unit(c.charge + (buoyancy*c.moisture - .18)/40);
    if (c.age===152) c.spin=false;
    if (c.age===12 && c.life>=65 && c.charge>.48 && c.moisture>.55 &&
        shear+c.shearBoost>48 && buoyancy>.39) {
      c.spin = random() < unit(.58+c.shearBoost/100);
    }
    if (c.age >= c.life || Math.abs(c.y-road)>9000 || Math.abs(c.x)>9000) cells.splice(i,1);
  }
  if (time % 12 !== 0) return;
  const row = Math.round(road/1500);
  for (let i=-5; i<=5; i++) for (let j=row-5; j<=row+5; j++) {
    const x = (i+random()-.5)*1500, y = (j+random()-.5)*1500;
    const a = environment(seed,time,hour,x,y);
    const potential = a.moisture * a.lift;
    if (potential < .09 || random() > .23*potential || cells.length >= 96 ||
        cells.some(c => Math.hypot(c.x-x,c.y-y)<1500)) continue;
    cells.push({...cellModel,x,y,vx:a.upper.east/3.6,vy:a.upper.forward/3.6,age:0,
      radius:(stormBase.radius[0]+random()*(stormBase.radius[1]-stormBase.radius[0]))*settings.size,
      life:Math.round((stormBase.life[0]+Math.floor(random()*(stormBase.life[1]-stormBase.life[0]+1)))*settings.duration),
      moisture:.65+.35*a.moisture,charge:a.instability,
      peak: (8+random()*34+48*a.instability)*(.5+potential)});
  }
}

export function conditions(seed: number, time: number, hour: number, x: number, y: number, cells: Cell[], settings:StormSettings=stormDefaults) {
  const a = environment(seed,time,hour,x,y);
  const s = a.surface;
  const fraction = time-Math.floor(time);
  let east=0, forward=0;
  let funnel: ReturnType<typeof vortex> | undefined;
  let nearest = Infinity, stage = "", rotation = 0;
  let water = unit((a.cloud-.55)*2)*a.lift*3;
  let charge = 0, cover = a.cloud, core = 0;
  for (const c of cells) {
    const d = Math.hypot(x-c.x-fraction*c.vx,y-c.y-fraction*c.vy)/c.radius;
    let wrap=1;
    if (c.spin) {
      const v = vortex(c,fraction);
      const dx=x-v.x, dy=y-v.y, distance=Math.hypot(dx,dy);
      if (v.depth>0 && distance<nearest) {
        funnel=v;
        nearest=distance;
        stage=v.stage;
      }
      // Wrap a rain band around the rotating updraft, with a drier notch
      // on its inner flank. The same rain reaches the vehicle and the radar.
      if(d<1 && v.power>0){
        const angle=Math.atan2(dy,dx)-Math.atan2(c.vy,c.vx);
        const band=Math.max(0,Math.cos(angle-7*d))**4;
        wrap+=v.power*unit(d*6)*(1.9*band-.55);
      }
      const force = v.power/(1+(distance/85)**2);
      rotation = Math.max(rotation,force);
      s.pressure -= 46*force;
      const angular = 142*force/Math.max(18,distance);
      east -= dy*angular;
      forward += dx*angular;
    }
    if (d>=1.4) continue;
    const age = c.age+fraction;
    const envelope = unit(Math.min(age/18,(c.life-age)/28));
    const weight = envelope*unit(1-d*d);
    if (c.airMass) {
      const mix = envelope*unit((1-d)*2);
      s.temperature += (c.airMass-s.temperature)*mix;
      s.humidity += (100-s.humidity)*mix;
      s.east += (c.windTarget-s.east)*mix;
      s.forward *= 1-mix;
      a.upper.temperature += (c.airMass-43-a.upper.temperature)*mix;
      a.shear += c.shearBoost*mix;
      if (!c.peak) water *= 1-mix;
    }
    const pulse = .78+.22*Math.sin(age*.29+c.life);
    const rain = c.peak*c.moisture*weight*weight*pulse*wrap;
    water += rain;
    charge = Math.max(charge,c.charge*weight);
    cover = Math.max(cover, envelope*unit(1.4-d));
    core = Math.max(core,weight);
  }
  s.east += east;
  s.forward += forward;
  let mm = water < .1 ? 0 : Math.min(120,water);
  const cooling = unit(Math.sqrt(mm/40));
  s.temperature -= 4*cooling;
  s.humidity += (100-s.humidity)*cooling;
  const wet = s.temperature - (100-s.humidity)*.04;
  const rainRate = mm*stormBase.rain*settings.rain;
  const type = !mm ? cover>.65 ? "Overcast" : cover>.3 ? "Cloudy" : "Clear"
    : wet<=0 && a.upper.temperature<0 ? "Snow" : wet<2 ? "Sleet"
    : charge>.73 && a.upper.temperature < -6 && mm>28 ? "Hail"
    : rainRate<1 ? "Drizzle" : "Rain";
  // Boost precipitation after resolving the phase so harder rain stays rain.
  if (type==="Snow") mm = Math.min(120,mm*stormBase.snow*settings.snow);
  if (type==="Rain" || type==="Drizzle") mm = Math.min(120,rainRate);
  const strength = unit(Math.sqrt(mm/40));
  const gustScale = .12+.85*core+.35*a.lift*unit(-a.tendency/2);
  const gust = 1 + gustScale*(.6+.4*Math.sin(time*1.6));
  const fog = unit((s.humidity-91)/9)*unit(1-Math.hypot(s.forward,s.east)/22);
  const hours = a.climate.hours;
  const transmission = (1-.75*cover*cover)*(1-.85*strength)*(1-.35*fog);
  const irradiance = 1000*Math.max(0,elevation(hour,hours))*Math.min(1,.25+hours/21)*transmission;
  const sight = visibility(mm, type==="Snow", Math.hypot(s.east,s.forward)*(1+.6*gustScale), fog, time);
  sight.metres = Math.min(sight.metres,1200/(1+95*rotation));
  sight.veil = Math.max(sight.veil,rotation);
  return {...a, hour, sight, funnel, nearest, stage, rotation, dew:s.temperature-(100-s.humidity)/5, cloud:cover, fog, type, mm, strength,
    charge, gust, irradiance, hours, ground:a.climate.temperature*.55+s.temperature*.45};
}
export type Conditions = ReturnType<typeof conditions>;
