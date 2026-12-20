import {roofDepth,roofStep,type RoofGrid} from "./roofSnow.ts";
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
for (const name of ["Roof gangway","Patio","Rear gangway","Port catwalk","Starboard catwalk","Port wheel deck","Starboard wheel deck"])
  surfaces.push({name,kind:"deck",side:name.startsWith("Port")?-1:name.startsWith("Starboard")?1:0,index:0});
surfaces.push({name:"Ground",kind:"ground",side:0,index:0});

// Water equivalent kg/m² and physical depth in metres. Together they
// preserve density when a fresh layer falls on an older, compacted one.
export const bare = {mass:0,depth:0,temperature:0};
export type Deposit = typeof bare & {grid?:RoofGrid};
export function newSnow():Deposit[] {
  return surfaces.map(()=>({...bare}));
}

export const roofIndex=surfaces.findIndex(s=>s.name==="Roof gangway");
const panes=surfaces.flatMap((s,i)=>s.kind==="glass" ? [i] : []);
// Developer control. Add 20 cm of powder without changing the weather.
export function seedRoof(snow:Deposit[]) {
  roofStep(snow[roofIndex],snow,panes,20,100,0,0);
}

const clamp = (n:number)=>Math.max(0,Math.min(1,n));

// One climate second. Scale deposition separately from the four-minute
// day so a storm lasts long enough to watch the panes fill in.
export function snowStep(snow:Deposit[], air:Conditions, extension:number) {
  const {surface,irradiance,ground,type,mm,gust}=air;
  const wind=Math.hypot(surface.east,surface.forward)*gust;
  const slide=solarPose(extension).slide;
  const snowfall=type==="Snow" ? mm/120 : type==="Sleet" ? mm/480 : 0;
  const density=90+80*clamp((surface.temperature+10)/10);
  const scour=clamp((wind-32)/80)*.012;
  const crosswind=surface.east*gust;
  for (let i=0;i<snow.length;i++) {
    const s=surfaces[i], d=snow[i];
    const glass=s.kind==="glass", panel=s.kind==="panel", land=s.kind==="ground";
    // The top section remains exposed when the wings stack.
    const exposure=panel && s.index>0 ? clamp(slide*2.21/2.16) :
      s.name.endsWith("catwalk") ? 1-.8*slide : 1;
    const heat=irradiance/1000*(panel?10:glass?5:3)*exposure;
    const target=(land ? ground*.45+surface.temperature*.55 : surface.temperature)+heat;
    d.temperature += (target-d.temperature)*(land ? .055 : glass ? .11 : .18);
    const slope=glass ? .82 : 1;
    const catchFraction=clamp(1-d.temperature/3);
    const added=snowfall*slope*exposure*catchFraction;
    if (!d.mass && !added) continue;
    const melt=Math.max(0,d.temperature)*.005 + Math.max(0,heat)*.0015 +
      (type==="Rain" || type==="Drizzle" ? mm*.0006*exposure : 0);
    if(i===roofIndex) {
      roofStep(d,snow,panes,added,density,melt,scour);
      continue;
    }
    d.mass+=added;
    d.depth+=added/density;
    const loss=clamp(melt/d.mass);
    d.mass*=1-loss;
    d.depth*=1-loss;
    // A warm wet pack settles faster, without losing mass.
    d.depth+=(d.mass/380-d.depth)*(d.temperature>-1 ? .003 : .0009);
    if (d.mass<.0001) d.mass=d.depth=0;
  }
  // Transfer a share of loose snow from windward to leeward panes
  // of equal area. The remainder blows off the vehicle.
  if(!scour) return;
  // Process the lee side first so transferred snow is only scoured once.
  for(let j=0;j<snow.length;j++) {
    const i=crosswind>0 ? snow.length-1-j : j;
    const s=surfaces[i], d=snow[i];
    if (!d.mass || i===roofIndex || s.kind==="ground") continue;
    const loose=clamp((380-d.mass/d.depth)/240);
    const exposed=s.kind==="panel" && s.index>0 ? slide : 1;
    const fraction=scour*loose*exposed;
    if (s.kind==="glass" && s.side*crosswind<0) {
      const lee=snow[i-s.side*(10+sectionCount)];
      const transfer=.8*fraction*Math.abs(crosswind)/wind;
      lee.mass+=d.mass*transfer;
      lee.depth+=d.depth*transfer;
    }
    d.mass*=1-fraction;
    d.depth*=1-fraction;
  }
}

export function snowReport(snow:Deposit[]) {
  const load = (kind:Surface["kind"]) => {
    let max=0;
    surfaces.forEach((s,i)=>{if(s.kind===kind) max=Math.max(max,snow[i].mass);});
    return max.toFixed(1);
  };
  return "Peak snow · Glass "+load("glass")+" · Solar "+load("panel")+" kg/m²";
}

const byName = new Map(surfaces.map((surface,i)=>[surface.name,i]));
export const snowLimit = 1;
export function snowPace(depth:number) {
  if (depth>=snowLimit) return 0;
  return 1-.9*clamp((depth-.05)/(snowLimit-.05));
}

// Sample the supporting surface, independent of the current camera cutaway.
// The service aisle is open to wind but under the hull.
export function footing(snow:Deposit[] | undefined, p:{deck:number;x:number;z:number}) {
  if (!snow) return 0;
  const side=p.x<0 ? "Port" : "Starboard";
  let name:string;
  if (p.deck===-2) name="Ground";
  else if (p.deck===-1 && Math.abs(p.x)>=6.5) name=side+" wheel deck";
  else if (p.deck===0 && Math.abs(p.x)>=4.5) name=side+" catwalk";
  else if (p.deck===0 && p.z<=-7.5 && p.x>=.5) name="Patio";
  else if (p.deck===2 && p.z>=7.5) name="Rear gangway";
  else if (p.deck===3) return roofDepth(snow[roofIndex],p.x,p.z);
  else return 0;
  return snow[byName.get(name)!].depth;
}
