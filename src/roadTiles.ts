import {mapMetres} from "./worldScale.ts";

export type NodePoint=[string,number,number];
export type Edge=[number,number,NodePoint,NodePoint,import("./edgeCurve.ts").Context?];
export type Feature={key:string} & (
  {building:typeof import("./orlando.ts").buildings[number] & {plan?:import("./blueprint.ts").Blueprint}} |
  {layer:typeof import("./orlando.ts").layers[number]} |
  {tree:[number,number,number]});
export type Tile={
  version:string;
  edges:import("./edgeCurve.ts").Segment[];
  attributes:Record<number,{key:string;kind:string;name:string;width:number}>;
  scenery:Feature[];
  profiles:Record<number,import("./interchange.ts").GradeData>;
  fixtures:import("./interchange.ts").Fixture[];
};

// Stable window order gives each complete footprint one rendering owner.
export function featureGroups(tiles:Map<string,Tile>){
  const seen=new Set<string>(),groups=new Map<string,Feature[]>();
  for(const [key,tile] of tiles){
    const batch:Feature[]=[];
    for(const f of tile.scenery) if(!seen.has(f.key)){
      seen.add(f.key);
      batch.push(f);
    }
    if(batch.length) groups.set(key,batch);
  }
  return groups;
}
export const size=512;
export const tileIndex=(n:number)=>Math.floor(n*mapMetres/size);
export const edgeId=([road,i]:Edge)=>road+":"+i;

// Closed boxes include both sides of grid lines and all four corner neighbors.
export function intersected(ax:number,az:number,bx:number,bz:number,width=size){
  const keys:string[]=[];
  for(let x=Math.ceil(Math.min(ax,bx)/width)-1;x<=Math.floor(Math.max(ax,bx)/width);x++)
    for(let z=Math.ceil(Math.min(az,bz)/width)-1;z<=Math.floor(Math.max(az,bz)/width);z++){
      let lo=0,hi=1;
      for(const [a,b,k] of [[ax,bx,x],[az,bz,z]]){
        if(a===b) continue;
        const u=(k*width-a)/(b-a),v=((k+1)*width-a)/(b-a);
        lo=Math.max(lo,Math.min(u,v));
        hi=Math.min(hi,Math.max(u,v));
      }
      if(lo<=hi) keys.push(x+"_"+z);
    }
  return keys;
}

// Resolve a complete window before swapping meshes. A shared edge keeps one
// owner until its last tile leaves, even during reversals or delayed fetches.
export class RoadWindow {
  tiles=new Map<string,Tile>();
  owners=new Map<string,string>();
  groups=new Map<string,Edge[]>();
  generation=0;
  async move(keys:string[],load:(key:string)=>Promise<Tile>,commit:(changes:Map<string,Edge[]>,tiles:Map<string,Tile>)=>void,
    prepare?:(tiles:Map<string,Tile>)=>Promise<()=>void>){
    const ticket=++this.generation;
    const tiles=new Map(await Promise.all(keys.map(async k=>[k,this.tiles.get(k)??await load(k)] as const)));
    if(ticket!==this.generation) return;
    const publish=await prepare?.(tiles);
    if(ticket!==this.generation) return;
    const owners=new Map<string,string>(),groups=new Map<string,Edge[]>();
    for(const [key,tile] of tiles){
      for(const edge of tile.edges){
        const id=edgeId(edge),old=this.owners.get(id);
        if(owners.has(id) || (old && old!==key && tiles.has(old))) continue;
        owners.set(id,key);
        if(!groups.has(key)) groups.set(key,[]);
        groups.get(key)!.push(edge);
      }
    }
    const changes=new Map<string,Edge[]>();
    for(const key of this.groups.keys()) if(!groups.has(key)) changes.set(key,[]);
    // Retained owners can only gain edges.
    for(const [key,edges] of groups) if(edges.length!==this.groups.get(key)?.length) changes.set(key,edges);
    publish?.();
    commit(changes,tiles);
    this.tiles=tiles; this.owners=owners; this.groups=groups;
  }
}
