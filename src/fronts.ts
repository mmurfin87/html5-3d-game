import { visibility } from "./visibility.ts";
import { atmosphere, elevation } from "./atmosphere.ts";

const unit = (n: number) => Math.max(0, Math.min(1, n));
export const cellModel = {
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
  random: () => number) {
  // One second of simulated weather. Keep a buffer beyond the 4 km map.
  for (let i=cells.length-1; i>=0; i--) {
    const c = cells[i];
    c.x += c.vx;
    c.y += c.vy;
    const {upper, moisture, instability} = environment(seed,time,hour,c.x,c.y);
    c.vx = upper.east/3.6;
    c.vy = upper.forward/3.6;
    c.age++;
    const loss = .45 + c.peak/140 - .35*moisture;
    c.moisture = unit(c.moisture - loss/c.life);
    c.charge = unit(c.charge + (instability*c.moisture - .18)/40);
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
    cells.push({x,y,vx:a.upper.east/3.6,vy:a.upper.forward/3.6,age:0,radius:950+random()*1050,life:65+Math.floor(random()*116),
      moisture:.65+.35*a.moisture,charge:a.instability,
      peak: (8+random()*34+48*a.instability)*(.5+potential)});
  }
}

export function conditions(seed: number, time: number, hour: number, x: number, y: number, cells: Cell[]) {
  const a = environment(seed,time,hour,x,y);
  const s = a.surface;
  const fraction = time-Math.floor(time);
  let water = unit((a.cloud-.55)*2)*a.lift*3;
  let charge = 0, cover = a.cloud, core = 0;
  for (const c of cells) {
    const d = Math.hypot(x-c.x-fraction*c.vx,y-c.y-fraction*c.vy)/c.radius;
    if (d>=1.4) continue;
    const age = c.age+fraction;
    const envelope = unit(Math.min(age/18,(c.life-age)/28));
    const weight = envelope*unit(1-d*d);
    const pulse = .78+.22*Math.sin(age*.29+c.life);
    const rain = c.peak*c.moisture*weight*weight*pulse;
    water += rain;
    charge = Math.max(charge,c.charge*weight);
    cover = Math.max(cover, envelope*unit(1.4-d));
    core = Math.max(core,weight);
  }
  const mm = water < .1 ? 0 : Math.min(120,water);
  const strength = unit(Math.sqrt(mm/40));
  s.temperature -= 4*strength;
  s.humidity += (100-s.humidity)*strength;
  const wet = s.temperature - (100-s.humidity)*.04;
  const type = !mm ? cover>.65 ? "Overcast" : cover>.3 ? "Cloudy" : "Clear"
    : wet<=0 && a.upper.temperature<0 ? "Snow" : wet<2 ? "Sleet"
    : charge>.73 && a.upper.temperature < -6 && mm>28 ? "Hail"
    : mm<1 ? "Drizzle" : "Rain";
  const gustScale = .12+.85*core+.35*a.lift*unit(-a.tendency/2);
  const gust = 1 + gustScale*(.6+.4*Math.sin(time*1.6));
  const fog = unit((s.humidity-91)/9)*unit(1-Math.hypot(s.forward,s.east)/22);
  const hours = a.climate.hours;
  const transmission = (1-.75*cover*cover)*(1-.85*strength)*(1-.35*fog);
  const irradiance = 1000*Math.max(0,elevation(hour,hours))*Math.min(1,.25+hours/21)*transmission;
  const sight = visibility(mm, type==="Snow", Math.hypot(s.east,s.forward)*(1+.6*gustScale), fog, time);
  return {...a, sight, dew:s.temperature-(100-s.humidity)/5, cloud:cover, fog, type, mm, strength,
    charge, gust, irradiance, hours, ground:a.climate.temperature*.55+s.temperature*.45};
}
export type Conditions = ReturnType<typeof conditions>;
