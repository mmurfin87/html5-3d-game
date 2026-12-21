import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Group} from "three";
import {roadTiles} from "../scripts/road-tiles.mjs";
import {intersected,RoadWindow,edgeId} from "../src/roadTiles.ts";
import {interchange} from "../src/interchange.ts";
import {Obstacles} from "../src/obstacles.ts";
import {landscape,floridaGrid} from "../src/relief.ts";

globalThis.location={search:"?route=orlando&start=interchange"};
const {roads,grades}=await import("../src/route.ts");
const {rangesFor}=await import("../src/streamRoads.ts");

test("closed edge coverage includes pass-through, exact borders and corners",()=>{
  assert.deepEqual(intersected(-1,10,513,10),["-1_0","0_0","1_0"]);
  assert.deepEqual(intersected(512,1,512,2),["0_0","1_0"]);
  assert.equal(intersected(511,511,513,513).length,4);
  assert.equal(intersected(511,510,513,513).length,3);
});

test("shared edges survive unload, late requests and failed replacements",async()=>{
  const window=new RoadWindow();
  const edges=[[0,0],[0,1],[0,2],[0,3],[0,4]];
  const load=k=>({edges:edges.slice(...[[0,2],[1,4],[3,5]][k])});
  const visible=new Map();
  const move=(keys,fetch=load)=>window.move(keys,fetch,changes=>{
    for(const [key,e] of changes) visible.set(key,e);
  });
  await move(["0","1","2"]);
  assert.deepEqual([...visible.values()].flat(),edges);
  let resume;
  await move(["1","2"]);
  const stale=move(["0"],()=>new Promise(r=>resume=r));
  await move(["2"]);
  resume(load(0));
  await stale;
  await assert.rejects(move(["1"],()=>Promise.reject(Error("offline"))));
  assert.deepEqual([...visible.values()].flat(),edges.slice(3));
});

test("all I-4 / Turnpike deck triangles match resident USGS-draped geometry across tile boundaries",async()=>{
  const tiles=roadTiles(),window=new RoadWindow();
  const {height}=landscape(Uint8Array.from(readFileSync("src/orlando-dem.bin")).buffer,0,floridaGrid);
  const counts=new Map();
  function collect(ranges,sign){
    const root=new Group();
    interchange(root,roads,grades,height,new Obstacles(),ranges);
    for(const mesh of root.children){
      if(mesh.geometry.type!=="BufferGeometry") continue;
      const a=mesh.geometry.attributes.position.array;
      const buf=Buffer.from(a.buffer,a.byteOffset,a.byteLength);
      const color=mesh.material.color.getHex();
      for(let i=0;i<buf.length;i+=36){
        const id=color+"-"+buf.toString("base64",i,i+36);
        const n=(counts.get(id)??0)+sign;
        if(n) counts.set(id,n); else counts.delete(id);
      }
    }
  }
  collect("all",1);
  assert.ok(counts.size>1000);
  const keys=[...tiles.keys()].filter(k=>tiles.get(k).some(([r])=>grades.has(r)));
  await window.move(keys.reverse(),key=>({edges:tiles.get(key)}),()=>{});
  let shared=0;
  for(const key of keys) for(const e of tiles.get(key)){
    const [r,i,a,b]=e;
    assert.deepEqual([a,b],roads[r].way.points.slice(i,i+2));
    if(grades.has(r) && window.owners.get(edgeId(e))!==key) shared++;
  }
  assert.ok(shared>10);
  for(const edges of window.groups.values()){
    const ramps=edges.filter(([r])=>grades.has(r));
    if(ramps.length) collect(rangesFor(ramps),-1);
  }
  assert.equal(counts.size,0);
});

test("I-4 drive transfers shared edges without dropping or duplicating pavement",async()=>{
  const tiles=roadTiles(),active=new RoadWindow(),visible=new Map();
  const road=roads.find(r=>r.name==="I-4 E");
  const {floridaEntry}=await import("../src/route.ts");
  const {tileIndex}=await import("../src/roadTiles.ts");
  const {distance}=floridaEntry("interchange");
  const centers=new Set();
  for(let d=distance-600;d<distance+600;d+=25){
    const p=road.curve.getPointAt(d/road.curve.getLength());
    const x=tileIndex(p.x),z=tileIndex(p.z),key=x+"_"+z;
    if(centers.has(key)) continue;
    centers.add(key);
    const keys=[...tiles.keys()].filter(k=>{
      const [i,j]=k.split("_").map(Number);
      return Math.abs(x-i)<=3 && Math.abs(z-j)<=3;
    });
    await active.move(keys,k=>({edges:tiles.get(k)}),changes=>{
      for(const [k,edges] of changes) visible.set(k,edges);
    });
    const ids=[...visible.values()].flat().map(edgeId);
    assert.equal(ids.length,new Set(ids).size);
    assert.deepEqual(new Set(ids),new Set(keys.flatMap(k=>tiles.get(k)).map(edgeId)));
  }
  assert.ok(centers.size>=4);
});
