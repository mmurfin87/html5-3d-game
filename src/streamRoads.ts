import {readMap} from "./binaryMap.ts";
import {atlas} from "./region.ts";
import {mapMetres} from "./worldScale.ts";
import {includeBounds,roadBounds} from "./elevationTiles.ts";
import type {Land} from "./relief.ts";
import * as T from "three";
import {RoadWindow,size,tileIndex,type Edge,type Tile} from "./roadTiles.ts";
import {installRoads,project,roads} from "./route.ts";

export type Ranges=Map<number,[number,number][]>;
export function rangesFor(edges:Edge[]){
  const ranges:Ranges=new Map();
  for(const [index,i,,,context] of edges){
    if(context){
      if(!ranges.has(index)) ranges.set(index,[]);
      ranges.get(index)!.push([context.from,context.end]);
      continue;
    }
    const curve=roads[index].curve,lengths=curve.getLengths();
    const distance=(n:number)=>{
      const t=n*(lengths.length-1)/(curve.points.length-1),j=Math.floor(t);
      return j===lengths.length-1?lengths[j]:T.MathUtils.lerp(lengths[j],lengths[j+1],t-j);
    };
    if(!ranges.has(index)) ranges.set(index,[]);
    ranges.get(index)!.push([distance(i),distance(i+1)]);
  }
  return ranges;
}

export function terrainKeys(x:number,z:number,tiles:Map<string,Tile>){
  const keys=new Set<string>();
  includeBounds(keys,(x-5)*size,(z-5)*size,(x+6)*size,(z+6)*size);
  for(const tile of tiles.values()) for(const [,,a,b] of tile.edges){
    roadBounds(keys,project(a),project(b));
  }
  // A polygon can extend beyond the 7x7 window. Keep all of its ground
  // samples while any intersecting tile still references the feature.
  const seen=new Set<string>();
  for(const tile of tiles.values()) for(const f of tile.scenery??[]){
    if(seen.has(f.key)) continue;
    seen.add(f.key);
    if("tree" in f) continue;
    const points="building" in f?f.building.ring:f.layer.points;
    const box=new T.Box3();
    for(const [lon,lat] of points) box.expandByPoint(project(["",lon,lat]));
    box.expandByScalar(45);
    includeBounds(keys,box.min.x*1.8,box.min.z*1.8,box.max.x*1.8,box.max.z*1.8);
  }
  return keys;
}

export function streamRoads(world:T.Group,build:(ranges:Ranges)=>T.Group,land:Land|undefined,scenery:(tiles:Map<string,Tile>)=>void){
  const active=new RoadWindow(),meshes=new Map<string,T.Group>();

  let center="",retry=0;
  let pending:AbortController|undefined;
  // The full window is around x, z. Keep the roads around the vehicle too, however far someone walks.
  async function update(x:number,z:number,home:[number,number]){
    const away=Math.max(Math.abs(home[0]-x),Math.abs(home[1]-z))>2;
    const key=x+"_"+z+(away ? "_"+home.join("_") : "");
    if(center===key || Date.now()<retry) return;
    pending?.abort();
    pending=new AbortController();
    const {signal}=pending;
    center=key;
    const east=(x+.5)*size,south=(z+.5)*size;
    try{
      const data=atlas!;
      if(signal.aborted) return;
      if(data.size!==size) throw Error("Tile size mismatch");
      const available=new Set(data.keys),keys:string[]=[];
      for(let i=x-3;i<=x+3;i++) for(let j=z-3;j<=z+3;j++)
        if(available.has(i+"_"+j)) keys.push(i+"_"+j);
      if(away) for(let i=home[0]-1;i<=home[0]+1;i++) for(let j=home[1]-1;j<=home[1]+1;j++)
        if(available.has(i+"_"+j) && !keys.includes(i+"_"+j)) keys.push(i+"_"+j);
      await active.move(keys,async k=>{
        const tile:Tile=await readMap<Tile>(data.root,data.version,k,signal);
        if(tile.version!==data.version) throw Error("Tile version mismatch");
        for(const [r,i,a,b,c] of tile.edges){
          if(!tile.attributes[r] || !a || !b || !c || i<0 || i+1>=c.count || c.length!==data.chart[r]?.length || c.end<c.from)
            throw Error("Invalid edge in "+k);
        }
        return tile;
      },(changes,tiles)=>{
        installRoads(tiles,east,south);
        scenery(tiles);
        const next=new Map<string,T.Group>();
        for(const [k,edges] of changes) if(edges.length) next.set(k,build(rangesFor(edges)));
        for(const k of changes.keys()){
          const old=meshes.get(k);
          if(!old) continue;
          world.remove(old);
          old.traverse(m=>{if(m instanceof T.Mesh){m.geometry.dispose();m.material.dispose();}});
          meshes.delete(k);
        }
        for(const [k,group] of next){world.add(group); meshes.set(k,group);}
      },land?.stream ? async tiles=>{
        const publish=await land.stream!.prepare(terrainKeys(x,z,tiles),east,south,signal);
        return ()=>land.refresh(publish(),east,south);
      }:undefined);
    }catch(error){
      if(!signal.aborted){
        pending.abort();
        // Keep overview ground visible even if the very first road request fails.
        if(land?.tiles && !land.tiles.patches.size) land.refresh([],east,south);
        center="";
        retry=Date.now()+2000;
        console.warn("Road stream retry",error);
      }
    }
  }
  let focus:[number,number]|undefined;
  return (p:T.Vector3,viewer?:{x:number;z:number})=>{
    const home:[number,number]=[tileIndex(p.x),tileIndex(p.z)];
    if(!viewer) focus=undefined;
    else {
      // Pacing back and forth over the edge of a tile should not reload anything.
      const beyond=(at:number,tile:number)=>Math.abs(at*mapMetres/size-tile-.5)>.7;
      focus??=home;
      if(beyond(viewer.x,focus[0]) || beyond(viewer.z,focus[1])) focus=[tileIndex(viewer.x),tileIndex(viewer.z)];
    }
    return update(...focus??home,home);
  };
}
