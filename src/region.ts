// Keep the original highway and Beatty save namespace compatible. Load
// only the selected street network, including when running offline tests.
import {asked,source} from "./mapFiles.ts";
const requested = asked().get("route");
export const region = requested==="i4west" ? "i4west" : requested==="tampa" ? "tampa" : requested==="orlando" ? "orlando"
  : requested==="breckenridge" || requested==="breckinridge" ? "breckenridge"
  : requested==="beatty" ? "beatty" : "highway";
export const floridaStarts=["offramp","onramp","interchange","downtown","stcloud","i4","turnpike"];
const start=asked().get("start") || "";
export const floridaStart=region==="orlando" && floridaStarts.includes(start) ? start : "";
export const districtDrive=region==="tampa" || region==="i4west";
export const city = districtDrive || region==="orlando" || region==="breckenridge";
export const place = region==="i4west" ? "Florida’s Turnpike · St. Cloud northbound" : region==="tampa" ? "I-4 → I-275 · Tampa, FL" : region==="orlando" ? "Kissimmee → Orlando, FL" :
  region==="breckenridge" ? "Breckenridge, CO" : "Beatty, NV";
export const streaming=districtDrive || region==="orlando" && asked().get("stream")==="1";
type Start={street:number;distance:number};
export type Atlas={root:string;version:string;size:number;keys:string[];origin:[string,number,number];junction:number;
  chart:{key:string;name:string;kind:string;length:number;line:[number,number][]}[];
  starts:Record<string,Start & {goal?:{road:number;at:number}}> & {northbound:Start & {goal:{road:number;at:number}}};layers:typeof import("./beatty.ts").layers;
  // Buildings with mounted guns and how many each has, in the order the guns are numbered.
  posts?:{site:string;guns:number}[]};
async function readAtlas():Promise<Atlas>{
  const root="./maps/"+region+"/";
  const response=await source.read(root+"manifest.json");
  if(!response.ok) throw Error("Map directory unavailable");
  return {...await response.json(),root};
}
export const atlas=streaming?await readAtlas():undefined;
function chartData(data:Atlas){
  const [us95,airportRoad,...streets]=data.chart.map(({key,name,kind})=>({
    id:key.split("@")[0],tags:{name,highway:kind},points:[data.origin]
  }));
  return {us95,airportRoad,streets,buildings:[],layers:data.layers};
}
const data:typeof import("./beatty.ts") = atlas ? chartData(atlas) : region==="orlando" ? await import("./orlando.ts")
  : region==="breckenridge" ? await import("./breckenridge.ts") : await import("./beatty.ts");
export const {us95:mainWay,airportRoad:spurWay,streets,buildings,layers}=data;
export const mainName=city ? mainWay.tags.name : "US 95";
export const spurName=city ? spurWay.tags.name : "Airport Rd";
