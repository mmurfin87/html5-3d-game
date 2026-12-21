// Keep the original highway and Beatty save namespace compatible. Load
// only the selected street network, including when running offline tests.
const requested = new URLSearchParams(globalThis.location?.search).get("route");
export const region = requested==="orlando" ? "orlando"
  : requested==="breckenridge" || requested==="breckinridge" ? "breckenridge"
  : requested==="beatty" ? "beatty" : "highway";
export const floridaStarts=["offramp","onramp","interchange","downtown","stcloud","i4","turnpike"];
const start=new URLSearchParams(globalThis.location?.search).get("start") || "";
export const floridaStart=region==="orlando" && floridaStarts.includes(start) ? start : "";
export const city = region==="orlando" || region==="breckenridge";
export const place = region==="orlando" ? "Kissimmee → Orlando, FL" :
  region==="breckenridge" ? "Breckenridge, CO" : "Beatty, NV";
export const streaming=region==="orlando" && new URLSearchParams(globalThis.location?.search).get("stream")==="1";
async function network(){
  const response=await fetch("./maps/orlando/network.json");
  if(!response.ok) throw Error("Orlando network unavailable");
  return response.json();
}
const data:typeof import("./beatty.ts") = streaming ? await network() : region==="orlando" ? await import("./orlando.ts")
  : region==="breckenridge" ? await import("./breckenridge.ts") : await import("./beatty.ts");
export const {us95:mainWay,airportRoad:spurWay,streets,buildings,layers}=data;
export const mainName=city ? mainWay.tags.name : "US 95";
export const spurName=city ? spurWay.tags.name : "Airport Rd";
