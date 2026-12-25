// Keep the I-4 identifier for existing bookmarks, map files and save slots.
// `home` is for a page with a server of its own, which it joins unless asked for
// something else.
export function driveUrl(href:string,selection?:string,home=false){
  const url=new URL(href);
  const params=url.searchParams;
  const route=selection??params.get("route");
  // The van and the semi start on the highway, as their old links expect.
  const highway=route==="highway" || route===null && params.has("vehicle");
  if(home) {
    if(selection!==undefined) params.set("alone","1");
    else if(!["alone","route","vehicle"].some(key=>params.has(key))) params.set("online","1");
  }
  // Servers have the plain highway. Choosing a drive leaves one.
  if(selection!==undefined) params.delete("online");
  // A drive is in Florida unless it asks for the highway.
  if(params.has("online")) params.delete("route");
  else params.set("route",highway ? "highway" : "i4west");
  for(const key of ["start","trip","stream"]) params.delete(key);
  return url;
}
