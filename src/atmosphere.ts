import { formatSpeed, formatTemp } from "./units.ts";
// World coordinates in metres, positive y along the outbound road.
export const seasons = ["Spring", "Summer", "Autumn", "Winter"];
export const year = 4800;
export const spacing = 500;
const mix = (a: number, b: number, f: number) => a + (b - a) * f;
const smooth = (f: number) => f * f * (3 - 2 * f);
const humidity = (v: number) => Math.max(5, Math.min(100, v));

export function climate(seconds: number) {
  seconds = ((seconds % year) + year) % year;
  const index = Math.floor(seconds / 1200) % 4;
  const age = seconds % 1200;
  const from = age < 150 ? (index + 3) % 4 : index;
  const to = (from + 1) % 4;
  const blend = smooth(age < 150 ? (age + 150) / 300 : Math.max(0, (age - 1050) / 300));
  const profile = (...values: number[]) => mix(values[from], values[to], blend);
  return { season: seasons[index], age, from: seasons[from], to: seasons[to], blend,
    temperature: profile(14, 29, 11, -12), humidity: profile(75, 50, 80, 70),
    hours: profile(12, 16, 10, 7), speed: profile(20, 12, 30, 24) };
}

export type Layer = {
  temperature: number; humidity: number; pressure: number;
  east: number; forward: number; // km/h
};

// Two travelling waves per layer produce broad highs and lows. Derivatives
// steer winds along isobars. Upper air moves faster and shares the broad low.
export function atmosphere(seed: number, seconds: number, hour: number, x: number, y: number) {
  const c = climate(seconds);
  const daylight = Math.cos((hour - 15) * Math.PI / 12);
  function node(i: number, j: number) {
    const a = i * .48 + j * .32 - seconds / 105 + seed * .001;
    const b = j * .62 - i * .22 - seconds / 72 + seed * .013;
    const u = i * .57 - j * .39 - seconds / 58 + seed * .027;
    const p = Math.sin(a) + Math.sin(b);
    const q = Math.sin(u) + p * .5;
    const dx = .48 * Math.cos(a) - .22 * Math.cos(b);
    const dy = .32 * Math.cos(a) + .62 * Math.cos(b);
    const surface: Layer = {
      temperature: c.temperature + 5 * daylight + 6 * Math.cos(b) + 2 * p,
      humidity: humidity(c.humidity - 13 * p - 9 * daylight),
      pressure: 1013 + 10 * p,
      east: c.speed * (.4 - 1.6 * dy), forward: c.speed * (.25 + 1.6 * dx)
    };
    const upper: Layer = {
      temperature: c.temperature - 33 + 7 * q + daylight,
      humidity: humidity(c.humidity - 15 - 19 * q),
      pressure: 540 + 8 * q,
      east: 42 + 55 * (.39 * Math.cos(u) - .5 * dy),
      forward: 55 * (.57 * Math.cos(u) + .5 * dx)
    };
    return { surface, upper };
  }
  const i = Math.floor(x / spacing), j = Math.floor(y / spacing);
  const fx = x / spacing - i, fy = y / spacing - j;
  const sw = node(i,j), se = node(i+1,j), nw = node(i,j+1), ne = node(i+1,j+1);
  function interpolate(layer: "surface" | "upper") {
    const result = sw[layer];
    for (const k of Object.keys(result) as (keyof Layer)[]) {
      result[k] = mix(mix(result[k], se[layer][k], fx), mix(nw[layer][k], ne[layer][k], fx), fy);
    }
    return result;
  }
  return { climate: c, surface: interpolate("surface"), upper: interpolate("upper") };
}

export function reading(l: Layer) {
  const bearing = (Math.atan2(l.east, l.forward) * 180 / Math.PI + 360) % 360;
  return `${formatTemp(l.temperature)} · ${Math.round(l.humidity)}% RH · ${l.pressure.toFixed(1)} hPa · ${formatSpeed(Math.hypot(l.east,l.forward))} ↦ ${Math.round(bearing)%360}°`;
}

// Keep night below the horizon even on the shortest winter days.
export function elevation(hour: number, hours = 12) {
  const distance = Math.abs(hour - 12);
  return distance < hours / 2
    ? Math.cos(Math.PI * distance / hours)
    : -Math.sin(Math.PI * (distance - hours / 2) / (24 - hours));
}

// Share of full sun at noon for the season's length of day. Tuned so a clear
// winter day carries a 4 m/s cruise on stowed wings, as an overcast one does
// on extended wings.
export function seasonalSun(hours: number) {
  return Math.min(1, .65 + hours / 45);
}

// Normalized ionization proxy. Both grids sample the same moving field.
// Blend over the outer 2 km of the local 6 km radar footprint.
export function ionosphere(seed:number, seconds:number, hour:number, road:number) {
  const sun = elevation(hour, climate(seconds).hours);
  function node(x:number,y:number) {
    const wave = Math.sin(x/43000 + y/71000 - seconds/43 + seed*.013);
    const drift = Math.cos(y/31000 - x/55000 + seconds/26 + seed*.027);
    return .54 + .21*sun + .14*wave + .10*drift;
  }
  function grid(x:number,y:number,size:number) {
    const a = Math.floor(x/size)*size, b = Math.floor(y/size)*size;
    const row = (v:number)=>mix(node(a,v),node(a+size,v),(x-a)/size);
    return mix(row(b),row(b+size),(y-b)/size);
  }
  return (x:number,y:number)=>{
    const distance = Math.hypot(x,y-road);
    if(distance>=6000) return grid(x,y,25000);
    const local = grid(x,y,spacing);
    return distance<=4000 ? local : mix(local,grid(x,y,25000),smooth((distance-4000)/2000));
  };
}
