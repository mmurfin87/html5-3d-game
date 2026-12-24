import {eaveStep,slideGlass,eaveCount} from "./eaveSnow.ts";
import {zones,walkStep,localSnow,shovelWalk,drifts} from "./walkSnow.ts";
import {gridFor,tread,shovelRoof,roofDepth,roofStep,type RoofGrid} from "./roofSnow.ts";
import type { Conditions } from "./fronts.ts";
import { sectionCount, solarPose } from "./solarGeometry.ts";

type Surface = {
  name: string;
  kind: "glass" | "panel" | "deck" | "ground";
  side: number;
  index: number;
};
export const surfaces: Surface[] = [];
for (const side of [-1,1]) {
  const wing = side<0 ? "Port" : "Starboard";
  for (let i=0;i<10;i++)
    surfaces.push({name:wing+" glass "+(i+1),kind:"glass",side,index:i});
  for (let i=0;i<sectionCount;i++)
    surfaces.push({name:wing+" solar "+(i+1),kind:"panel",side,index:i});
}
surfaces.push({name:"Roof gangway",kind:"deck",side:0,index:0});
for(const zone of zones){
  const {name}=zone;
  if(zone.index!==surfaces.length) throw Error("Unexpected snow surface order");
  surfaces.push({name,kind:"deck",side:name.startsWith("Port")?-1:name.startsWith("Starboard")?1:0,index:0});
}
surfaces.push({name:"Ground",kind:"ground",side:0,index:0});

// Water equivalent kg/m² and physical depth in metres. Together they
// preserve density when a fresh layer falls on an older, compacted one.
export const bare = {mass:0,depth:0,temperature:0};
export type Deposit = typeof bare & {grid?:RoofGrid};
export function newSnow():Deposit[] {
  return surfaces.map(()=>({...bare}));
}

// A server rounds what it sends, so the totals no longer quite match their grids.
// Work them out again.
export function retotal(snow:Deposit[]) {
  const depth=(d:number,mass:number)=>Math.max(mass/400,Math.min(mass/80,d));
  for(const d of snow) {
    const g=d.grid;
    if(g) {
      g.depth=g.depth.map((h,i)=>depth(h,g.mass[i]));
      d.mass=g.mass.reduce((a,b)=>a+b,0)/g.mass.length;
      d.depth=g.depth.reduce((a,b)=>a+b,0)/g.depth.length;
    }
    d.depth=depth(d.depth,d.mass);
  }
}

export const roofIndex=surfaces.findIndex(s=>s.name==="Roof gangway");
export function seedExterior(snow:Deposit[]) {
  seedRoof(snow);
  for(const zone of zones) if(zone!==drifts) walkStep(zone,snow,20,100,0,0);
}
const panes=surfaces.flatMap((s,i)=>s.kind==="glass" ? [i] : []);
// Developer control. Add 20 cm of powder without changing the weather.
export function seedRoof(snow:Deposit[]) {
  roofStep(snow[roofIndex],snow,panes,20,100,0,0);
}

const clamp = (n:number)=>Math.max(0,Math.min(1,n));

// Keep the forcing from every climate second, even when multiple seconds
// share one expensive height-map traversal.
export function snowSample(air:Conditions,extension:number,powder=false) {
  const {surface,irradiance,ground,type,mm,gust}=air;
  const wind=Math.hypot(surface.east,surface.forward)*gust;
  const slide=solarPose(extension).slide;
  return {
    temperature:surface.temperature, irradiance, ground,
    slide,panelSlide:slide,
    snowfall:type==="Snow" ? mm/120 : type==="Sleet" ? mm/480 : 0,
    powder,density:powder ? 100 : 90+80*clamp((surface.temperature+10)/10),
    rain:type==="Rain" || type==="Drizzle" ? mm*.0006 : 0,
    scour:clamp((wind-32)/80)*.012,
    cross:wind ? surface.east*gust/wind : 0,
  };
}
export type SnowSample=ReturnType<typeof snowSample>;

export function snowStep(snow:Deposit[], air:Conditions, extension:number) {
  applySnow(snow,[snowSample(air,extension)]);
}

export function applySnow(snow:Deposit[], samples:SnowSample[]) {
  if(!samples.length) return;
  // Heavy snowfall crosses shedding thresholds within a fast-forward batch.
  if(samples.length>1 && samples.reduce((sum,s)=>sum+(s.powder ? 0 : s.snowfall),0)>1.2){
    for(const sample of samples) applySnow(snow,[sample]);
    return;
  }
  let scour=0, crosswind=0, slide=0;
  for(const sample of samples){
    scour+=(1-scour)*sample.scour;
    crosswind+=sample.cross*sample.scour;
    slide+=sample.slide;
  }
  slide/=samples.length;
  const drift=scour ? clamp(Math.abs(crosswind)/scour) : 0;
  for (let i=0;i<snow.length;i++) {
    const s=surfaces[i], d=snow[i];
    const glass=s.kind==="glass", panel=s.kind==="panel", land=s.kind==="ground";
    if(i===drifts.index) {
      // Sheltered snow gets no direct precipitation or wind exposure.
      d.temperature=8;
      walkStep(drifts,snow,0,100,.04*samples.length,0,1-.997**samples.length);
      continue;
    }
    let added=0, freshDepth=0, melt=0, settle=0;
    for(const sample of samples){
      const {temperature,ground,irradiance,slide,snowfall,rain}=sample;
      const exposure=panel && s.index>0 ? clamp(sample.panelSlide*2.21/2.16) :
        s.name.endsWith("catwalk") ? 1-.8*slide : 1;
      const heat=irradiance/1000*(panel?10:glass?5:3)*exposure;
      const target=(land ? ground*.45+temperature*.55 : temperature)+heat;
      d.temperature += (target-d.temperature)*(land ? .055 : glass ? .11 : .18);
      // Deliver 1 kg/m² of test powder per tick even on warm surfaces.
      // Shelter, thermal losses and subsequent transport still apply.
      const retention=sample.powder ? 1 : (glass ? .82 : 1)*clamp(1-d.temperature/3);
      const amount=snowfall*exposure*retention;
      added+=amount;
      freshDepth+=amount/sample.density;
      if(!d.mass && !added) continue;
      melt+=Math.max(0,d.temperature)*.005+heat*.0015+rain*exposure;
      settle+=(1-settle)*(d.temperature>-1 ? .003 : .0009);
    }
    if(!d.mass && !added) continue;
    const density=freshDepth ? added/freshDepth : 100;
    if(i===roofIndex) {
      roofStep(d,snow,panes,added,density,melt,scour,settle);
      continue;
    }
    if(s.kind==="deck") {
      walkStep(zones[i-roofIndex-1],snow,added,density,melt,scour,settle);
      continue;
    }
    if(glass || panel){
      eaveStep(d,glass,s.index ? samples[samples.length-1].panelSlide : 1,added,density,melt,settle);
      continue;
    }
    d.mass+=added;
    d.depth+=freshDepth;
    const loss=clamp(melt/d.mass);
    d.mass*=1-loss;
    d.depth*=1-loss;
    // A warm wet pack settles faster, without losing mass.
    d.depth+=(d.mass/380-d.depth)*settle;
    if (d.mass<.0001) d.mass=d.depth=0;
  }
  for(const i of panes) slideGlass(snow,i,surfaces[i].side,surfaces[i].index);
  // Transfer a share of loose snow from windward to leeward panes
  // of equal area. The remainder blows off the vehicle.
  if(!scour) return;
  // Process the lee side first so transferred snow is only scoured once.
  for(let j=0;j<snow.length;j++) {
    const i=crosswind>0 ? snow.length-1-j : j;
    const s=surfaces[i], d=snow[i];
    if (!d.mass || s.kind==="deck" || s.kind==="ground") continue;
    const loose=clamp((380-d.mass/d.depth)/240);
    const exposed=s.kind==="panel" && s.index>0 ? slide : 1;
    const fraction=scour*loose*exposed;
    const g=gridFor(d,eaveCount(s.kind==="glass"));
    if (s.kind==="glass" && s.side*crosswind<0) {
      const lee=snow[i-s.side*(10+sectionCount)];
      const transfer=.8*fraction*drift;
      const dest=gridFor(lee,g.depth.length);
      for(let k=0;k<g.depth.length;k++){
        dest.mass[k]+=g.mass[k]*transfer;
        dest.depth[k]+=g.depth[k]*transfer;
      }
      dest.revision++;
      lee.mass+=d.mass*transfer;
      lee.depth+=d.depth*transfer;
    }
    for(let k=0;k<g.depth.length;k++){
      g.mass[k]*=1-fraction;
      g.depth[k]*=1-fraction;
    }
    g.revision++;
    d.mass*=1-fraction;
    d.depth*=1-fraction;
  }
}

const panels=surfaces.flatMap((s,i)=>s.kind==="panel" ? [i] : []);
const coverCache=new WeakMap<RoofGrid,{revision:number;fraction:number}>();
// Approximate the speckled shader mask. A dusting transmits light, then
// the snow closes over each equal-area column at four centimetres.
function opacity(depth:number){
  const t=clamp(depth/.04);
  return t*t*(3-2*t);
}
// The two wings share a drive breaker. Use the heavier wing's mean load.
export function wingLoad(snow: Deposit[]) {
  let port = 0, starboard = 0;
  for (const i of panels) {
    if (surfaces[i].side < 0) port += snow[i].mass;
    else starboard += snow[i].mass;
  }
  return Math.max(port, starboard) / sectionCount;
}
export function panelCover(d:Deposit){
  const g=d.grid;
  if(!g) return opacity(d.depth);
  const cached=coverCache.get(g);
  if(cached?.revision===g.revision) return cached.fraction;
  let sum=0;
  for(const depth of g.depth) sum+=opacity(depth);
  const fraction=sum/g.depth.length;
  coverCache.set(g,{revision:g.revision,fraction});
  return fraction;
}
// Same port-to-starboard, inboard-to-outboard order as the solar assemblies.
export function sectionCover(snow: Deposit[], out: number[]) {
  for (let i = 0; i < panels.length; i++) out[i] = panelCover(snow[panels[i]]);
  return out;
}
export function solarCover(snow:Deposit[]){
  let sum=0;
  for(const i of panels) sum+=panelCover(snow[i]);
  return sum/panels.length;
}

export function snowReport(snow:Deposit[]) {
  const load = (kind:Surface["kind"]) => {
    let max=0;
    surfaces.forEach((s,i)=>{if(s.kind===kind) max=Math.max(max,snow[i].mass);});
    return max.toFixed(1);
  };
  return "Peak snow · Glass "+load("glass")+" · Solar "+load("panel")+" kg/m²";
}

export const snowLimit = 1;
export function snowPace(depth:number) {
  if (depth>=snowLimit) return 0;
  return 1-.9*clamp((depth-.05)/(snowLimit-.05));
}

// Sample the supporting surface, independent of the current camera cutaway.
// The service aisle is open to wind but under the hull.
export function leaveTracks(snow:Deposit[],p:{deck:number;x:number;z:number},dx:number,dz:number) {
  const travel=Math.hypot(dx,dz)*1.8;
  if(p.deck===3 && p.z<7.5) tread(snow[roofIndex],p.x,p.z,travel);
  else localSnow(snow,p,travel,dx,dz);
}

// Dig up to this many metres from the cell containing p. Returns false once
// the cell is down to its walkable floor.
export function shovel(snow:Deposit[],p:{deck:number;x:number;z:number},amount:number) {
  if(p.deck===3 && p.z<7.5) return shovelRoof(snow[roofIndex],p.z,amount);
  return shovelWalk(snow,p,amount);
}

export function footing(snow:Deposit[] | undefined, p:{deck:number;x:number;z:number}) {
  if (!snow) return 0;
  if(p.deck===3 && p.z<7.5) return roofDepth(snow[roofIndex],p.x,p.z);
  return localSnow(snow,p);
}
