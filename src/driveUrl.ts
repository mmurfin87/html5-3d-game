// Keep the I-4 identifier for existing bookmarks, map files and save slots.
// `home` is for a page with a server of its own, which it joins unless asked for
// something else.
export function driveUrl(href:string,selection?:string,home=false){
  const url=new URL(href);
  const params=url.searchParams;
  const route=selection??params.get("route");
  const florida=route==="i4west" || route==="florida" || route==="tampa" || route==="orlando";
  if(florida) params.set("route","i4west");
  else params.delete("route");
  if(home) {
    if(selection!==undefined) params.set("alone","1");
    else if(!["alone","route","vehicle"].some(key=>params.has(key))) params.set("online","1");
  }
  // Servers have the plain highway. Choosing a drive leaves one.
  if(params.has("online")) {
    if(selection===undefined) params.delete("route");
    else params.delete("online");
  }
  for(const key of ["start","trip","stream"]) params.delete(key);
  return url;
}
