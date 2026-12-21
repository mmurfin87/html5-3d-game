import {encode} from "@msgpack/msgpack";
import {deflateSync} from "node:zlib";

export function packMap(version,key,data){
  const packet={format:"SIT1",version,key};
  if(key==="regions") packet.data=data;
  else {
    const route=key.startsWith("route_");
    const {edges,...rest}=route?{edges:data}:data;
    if(!route) packet.data=rest;
    const out=[];
    function integer(n){
      let u=n<0?-2*n-1:2*n;
      if(!Number.isSafeInteger(u)) throw Error("Invalid map integer");
      while(u>=128){out.push(128+u%128);u=Math.floor(u/128);}
      out.push(u);
    }
    for(let i=0,j;i<edges.length;i=j){
      const [road,ordinal,first]=edges[i];
      j=i+1;
      while(j<edges.length && edges[j][0]===road && edges[j][1]===ordinal+j-i) j++;
      integer(road);integer(ordinal);integer(j-i+1);integer(0);
      let id=0,x=0,y=0;
      function point([node,lon,lat]){
        const a=Math.round(lon*1e7),b=Math.round(lat*1e7);
        if(String(Number(node))!==node || a/1e7!==lon || b/1e7!==lat) throw Error("Lossy map point");
        integer(Number(node)-id);integer(a-x);integer(b-y);
        id=Number(node);x=a;y=b;
      }
      point(first);
      for(let k=i;k<j;k++) point(edges[k][3]);
    }
    packet.geometry=Uint8Array.from(out);
    packet.contexts=edges.map(e=>e[4]);
  }
  return deflateSync(encode(packet,{ignoreUndefined:true}));
}
