// Keep the I-4 identifier for existing bookmarks, map files and save slots.
// `home` is for a page with a server of its own, which it joins unless asked for
// something else.
export function driveUrl(href:string,selection?:string,home=false){
  const url=new URL(href);
  const params=url.searchParams;
  const route=selection??params.get("route");
  if(home) {
    if(selection!==undefined) params.set("alone","1");
    else if(!["alone","route","vehicle"].some(key=>params.has(key))) params.set("online","1");
  }
  // Choosing a drive leaves a server.
  if(selection!==undefined) params.delete("online");
  // The van and the semi start on the highway, as their old links expect.
  const highway=route==="highway" || route===null && params.has("vehicle") && !params.has("online");
  // A drive is in Florida unless it asks for the highway. So is a server's world,
  // most likely: the page changes to the server's map if that is another.
  params.set("route",highway ? "highway" : "i4west");
  for(const key of ["start","trip","stream"]) params.delete(key);
  return url;
}
