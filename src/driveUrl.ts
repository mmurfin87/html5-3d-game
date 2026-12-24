// Keep the I-4 identifier for existing bookmarks, map files and save slots.
export function driveUrl(href:string,selection?:string){
  const url=new URL(href);
  const params=url.searchParams;
  const route=selection??params.get("route");
  const florida=route==="i4west" || route==="florida" || route==="tampa" || route==="orlando";
  if(florida) params.set("route","i4west");
  else params.delete("route");
  // Servers have the plain highway. Choosing a drive leaves one.
  if(params.has("online")) {
    if(selection===undefined) params.delete("route");
    else params.delete("online");
  }
  for(const key of ["start","trip","stream"]) params.delete(key);
  return url;
}
