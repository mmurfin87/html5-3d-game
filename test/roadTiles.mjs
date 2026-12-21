import {packMap} from "../scripts/binary-map.mjs";
import {unpackMap,vectorRuns} from "../src/binaryMap.ts";
import {regions} from "../scripts/regions.mjs";
import {packets} from "../scripts/edge-packets.mjs";
import {WindowCurve,edgeRuns,splineRun} from "../src/edgeCurve.ts";
import {gradeProfile} from "../src/interchange.ts";
import {localNetwork} from "../src/planner.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {publishElevation} from "../scripts/elevation-tiles.mjs";
import {ElevationWindow,patchIndices} from "../src/elevationTiles.ts";
import {Group,Raycaster,Vector3} from "three";
import {roadTiles} from "../scripts/road-tiles.mjs";
import {intersected,RoadWindow,edgeId} from "../src/roadTiles.ts";
import {interchange} from "../src/interchange.ts";
import {Obstacles} from "../src/obstacles.ts";
import {landscape,floridaGrid} from "../src/relief.ts";

globalThis.location={search:"?route=orlando&start=interchange"};
const {roads,grades,project}=await import("../src/route.ts");
const {rangesFor,terrainKeys}=await import("../src/streamRoads.ts");

async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),"orlando-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await publishElevation(dir);
  const {version,datum}=JSON.parse(readFileSync(dir+"/terrain/manifest.json"));
  const read=key=>Uint8Array.from(readFileSync(dir+"/terrain/"+version+"/"+key+".bin"));
  const stream=new ElevationWindow(datum,async key=>read(key).buffer);
  return landscape(stream,0,floridaGrid);
}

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

test("all I-4 / Turnpike deck triangles match resident USGS-draped geometry across tile boundaries",async t=>{
  const tiles=roadTiles(),window=new RoadWindow();
  const {payload}=await packets(tiles);
  const {height}=landscape(Uint8Array.from(readFileSync("src/orlando-dem.bin")).buffer,0,floridaGrid);
  const streamed=await fixture(t);
  const counts=new Map();
  function collect(ranges,sign,network=roads,profiles=grades){
    const root=new Group();
    interchange(root,network,profiles,sign===1?height:streamed.height,new Obstacles(),ranges);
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
  await window.move(keys.reverse(),key=>unpackMap(packMap("test",key,payload.get(key)),"test",key),()=>{});
  const patches=terrainKeys(0,0,window.tiles);
  streamed.refresh((await streamed.stream.prepare(patches,-4800,-21600))(),-4800,-21600);
  // Fixtures are anchored after elevation publication.
  interchange(new Group(),roads,grades,(x,z)=>{
    assert.equal(streamed.height(x,z),height(x,z));
    return height(x,z);
  },new Obstacles(),"fixtures");
  let shared=0;
  for(const key of keys) for(const e of tiles.get(key)){
    const [r,i,a,b]=e;
    assert.deepEqual([a,b],roads[r].way.points.slice(i,i+2));
    if(grades.has(r) && window.owners.get(edgeId(e))!==key) shared++;
  }
  assert.ok(shared>10);
  for(const [key,edges] of window.groups){
    // Reconstruct each tile independently. No neighboring tile, chart
    // previews or resident controls are available to the streamed renderer.
    const tile=window.tiles.get(key),network=[],profiles=new Map();
    for(const run of edgeRuns(edges)){
      const [r,,,,meta]=run[0];
      if(!tile.profiles[r]) continue;
      if(!network[r]){
        const curve=new WindowCurve([]);
        curve.distance=meta.length;
        network[r]={curve,way:{tags:{}}};
        profiles.set(r,gradeProfile(tile.profiles[r]));
      }
      network[r].curve.runs.push(splineRun(run,project));
    }
    if(profiles.size) collect(rangesFor(edges),-1,network,profiles);
  }
  assert.equal(counts.size,0);
});

test("I-4 drive transfers shared edges without dropping or duplicating pavement",async t=>{
  const land=await fixture(t);
  const reference=landscape(Uint8Array.from(readFileSync("src/orlando-dem.bin")).buffer,0,floridaGrid);
  const visited=new Set();
  const tiles=roadTiles(),active=new RoadWindow(),visible=new Map();
  const road=roads.find(r=>r.name==="I-4 E");
  const {floridaEntry}=await import("../src/route.ts");
  const {tileIndex}=await import("../src/roadTiles.ts");
  const {distance}=floridaEntry("interchange");
  const centers=new Set();
  const texture=land.samples,origin=land.gridOrigin;
  const snowOrigins=new Set();
  let peakStorage=0;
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
    },async tiles=>{
      const publish=await land.stream.prepare(terrainKeys(x,z,tiles),(x+.5)*512,(z+.5)*512);
      return ()=>land.refresh(publish(),(x+.5)*512,(z+.5)*512);
    });
    const buffers=[...land.stream.pages.values(),...land.stream.active.values(),land.samples.image.data];
    peakStorage=Math.max(peakStorage,buffers.reduce((sum,a)=>sum+a.byteLength,0));
    visited.add([...land.stream.active.keys()].sort().join());
    assert.equal(texture,land.samples);
    assert.equal(origin,land.gridOrigin);
    snowOrigins.add(origin.toArray().join());
    const left=floridaGrid.eastOrigin-origin.x,top=floridaGrid.southOrigin-origin.y;
    const {width,height,data}=texture.image;
    assert.equal(data.byteLength,4356);
    for(let j=0;j<height;j++) for(let i=0;i<width;i++){
      const n=(top+j)*floridaGrid.columns+left+i;
      assert.equal(data[j*width+i],reference.samples.image.data[n]);
    }
    const expected=reference.mesh.geometry.attributes;
    for(const k of land.stream.active.keys()){
      const actual=land.tiles.patches.get(k).geometry.attributes;
      for(const [local,n] of patchIndices(k).entries()){
        assert.equal(actual.position.getY(local),expected.position.getY(n));

        const px=actual.position.getX(local),pz=actual.position.getZ(local);
        if(Math.hypot(px-p.x,pz-p.z)<900){
          assert.equal(land.height(px,pz),reference.height(px,pz));
          for(let i=0;i<3;i++) assert.equal(actual.normal.array[3*local+i],expected.normal.array[3*n+i]);
        }
      }
    }
    const ray=new Raycaster(new Vector3(p.x,1000,p.z),new Vector3(0,-1,0));
    const hit=ray.intersectObject(land.mesh,true)[0];
    assert.ok(Math.abs(hit.point.y-reference.height(p.x,p.z))<.001);
    const ids=[...visible.values()].flat().map(edgeId);
    assert.equal(ids.length,new Set(ids).size);
    assert.deepEqual(new Set(ids),new Set(keys.flatMap(k=>tiles.get(k)).map(edgeId)));
  }
  assert.ok(centers.size>=4);
  assert.ok(visited.size>1);
  assert.ok(snowOrigins.size>=4);
  assert.ok(peakStorage<900000);
  t.diagnostic("Peak committed I-4 elevation and snow arrays "+peakStorage+" bytes");
  const previous=land.stream.active,pages=land.stream.pages,snow=texture.image.data.slice();
  const read=land.stream.read;
  land.stream.read=async key=>{
    const buffer=await read(key);
    if(key==="0_0") new Uint16Array(buffer)[0]++;
    return buffer;
  };
  await assert.rejects(land.stream.prepare(new Set(["0_0"]),0,0),/border mismatch/);
  land.stream.read=async()=>new ArrayBuffer(2);
  await assert.rejects(land.stream.prepare(new Set(["0_0"]),0,0),/Incomplete/);
  assert.equal(land.stream.active,previous);
  assert.equal(land.stream.pages,pages);
  assert.deepEqual(texture.image.data,snow);
  land.stream.read=read;
  const controller=new AbortController();
  const publish=await land.stream.prepare(new Set(),0,0,controller.signal);
  controller.abort();
  assert.throws(publish,{name:"AbortError"});
  assert.equal(land.stream.pages,pages);
  land.refresh((await land.stream.prepare(new Set(),0,0))(),0,0);
  assert.equal(land.stream.active.size,0);
});

test("a late terrain window cannot overwrite a newer road and terrain pair",async()=>{
  const window=new RoadWindow();
  let resume,started;
  const pending=new Promise(resolve=>{started=resolve;});
  const events=[];
  const move=key=>window.move([key],()=>({edges:[]}),()=>events.push("roads "+key),async()=>{
    if(key==="old") await new Promise(resolve=>{resume=resolve;started();});
    return ()=>events.push("terrain "+key);
  });
  const old=move("old");
  await pending;
  await move("new");
  resume();
  await old;
  assert.deepEqual(events,["terrain new","roads new"]);
});

test("terrain geometry stays bounded across Orlando, disposes departures and rejoins without seams",async t=>{
  const land=await fixture(t);
  assert.equal(land.mesh.children.length,0);
  const live=new Set();
  let disposed=0,peak=0,peakBytes=0;
  const route=Array.from({length:22},(_,i)=>[(i-10)*2400+100,100-(i%9)*2400]);
  for(const [east,south] of [...route,...route.reverse()]){
    const before=new Map(land.tiles.patches);
    const keys=terrainKeys(Math.floor(east/512),Math.floor(south/512),new Map());
    const publish=await land.stream.prepare(keys,east,south);
    land.refresh(publish(),east,south);
    assert.ok(land.stream.pages.size<=25);
    assert.equal(land.stream.active.size,keys.size);
    assert.equal(land.samples.image.data.byteLength,4356);
    let bytes=0;
    for(const [key,mesh] of land.tiles.patches){
      if(before.has(key)) assert.equal(mesh,before.get(key));
      const geo=mesh.geometry;
      if(!live.has(geo)){
        live.add(geo);
        geo.addEventListener("dispose",()=>{assert.ok(live.delete(geo));disposed++;});
      }
      bytes+=geo.index.array.byteLength;
      for(const attr of Object.values(geo.attributes)) bytes+=attr.array.byteLength;
    }
    peakBytes=Math.max(peakBytes,bytes);
    peak=Math.max(peak,live.size);
    assert.equal(live.size,land.mesh.children.length);
    assert.ok(live.size<=169);
  }
  assert.equal(peak,169);
  assert.ok(disposed>peak);
  t.diagnostic("Peak terrain geometry "+peakBytes+" bytes, disposed "+disposed+" patches");
  // Revisit the interchange with new detail, checking both sides of every seam.
  const dirty=(await land.stream.prepare(new Set(["8_10","7_10"]),-4800,-21600))();
  land.refresh(dirty,-4800,-21600);
  for(const [key,mesh] of land.tiles.patches){
    const [x,z]=key.split("_").map(Number);
    for(const [neighbor,start,stride,other] of [[(x+1)+"_"+z,32,33,33],[x+"_"+(z+1),32*33,1,1]]){
      const adjacent=land.tiles.patches.get(neighbor);
      if(!adjacent) continue;
      for(const name of ["position","normal"]){
        const a=mesh.geometry.attributes[name],b=adjacent.geometry.attributes[name];
        for(let i=0;i<=32;i++) for(let c=0;c<3;c++)
          assert.equal(a.array[(start+stride*i)*3+c],b.array[other*i*3+c]);
      }
    }
  }
});

test("Orlando scenery shares whole footprints, USGS anchors and collisions across reloads",async t=>{
  const {sceneryTiles}=await import("../scripts/scenery-tiles.mjs");
  const {sceneryRenderer}=await import("../src/beattyDrive.ts");
  const {featureGroups}=await import("../src/roadTiles.ts");
  const {buildings,layers}=await import("../src/orlando.ts");
  const scenery=await sceneryTiles();
  const all=new Map([...scenery].map(([k,features])=>[k,{edges:[],scenery:features}]));
  const unique=[...featureGroups(all).values()].flat();
  assert.equal(unique.filter(f=>f.building).length,buildings.length);
  assert.equal(unique.filter(f=>f.layer).length,layers.length);
  assert.ok(unique.filter(f=>f.tree).length>900);

  const land=await fixture(t),world=new Group(),obstacles=new Obstacles();
  const {height}=landscape(Uint8Array.from(readFileSync("src/orlando-dem.bin")).buffer,0,floridaGrid);
  const render=sceneryRenderer(world,obstacles,(x,z)=>{
    assert.equal(land.height(x,z),height(x,z));
    return height(x,z);
  },()=>{});
  async function move(x,z,radius=0){
    const tiles=new Map([...all].filter(([key])=>{
      const [a,b]=key.split("_").map(Number);
      return Math.abs(a-x)<=radius && Math.abs(b-z)<=radius;
    }));
    const east=(x+.5)*512,south=(z+.5)*512;
    const publish=await land.stream.prepare(terrainKeys(x,z,tiles),east,south);
    land.refresh(publish(),east,south);
    render(tiles);
    const features=[...featureGroups(tiles).values()].flat();
    const homes=[],trees=[];
    world.traverse(m=>{
      if(m.userData.feature) homes.push(m.userData.feature);
      if(m.isInstancedMesh && m.geometry.type==="BoxGeometry")
        for(let i=0;i<m.count;i++) trees.push([...m.instanceMatrix.array.slice(i*16+12,i*16+15)]);
    });
    assert.deepEqual(homes.sort(),features.filter(f=>f.building).map(f=>f.key).sort());
    assert.equal(trees.length,features.filter(f=>f.tree).length);
    return {homes,trees,collisions:obstacles.size};
  }
  const town=await move(0,-2,1);
  assert.ok(town.homes.length && town.trees.length && town.collisions);
  const adjacent=await move(1,-2,1);
  assert.ok(adjacent.homes.some(id=>town.homes.includes(id)));
  const interchange=await move(-9,-41,3);
  assert.equal(interchange.collisions,0);
  const downtown=await move(5,-55,1);
  assert.ok(downtown.homes.length && downtown.trees.length);
  assert.deepEqual(await move(0,-2,1),town);
  render(new Map());
  assert.equal(obstacles.size,0);
  assert.equal(world.children.length,0);
});

test("streaming starts from the datum and local elevation tiles without a regional DEM",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"orlando-start-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await publishElevation(dir);
  const {loadLandscape}=await import("../src/relief.ts");
  const saved=globalThis.location.search;
  globalThis.location.search+="&stream=1";
  t.after(()=>{globalThis.location.search=saved;});
  const paths=[];
  t.mock.method(globalThis,"fetch",async url=>{
    const path=String(url).split("/terrain/").at(-1);
    paths.push(path);
    return new Response(readFileSync(join(dir,"terrain",path)));
  });
  const land=await loadLandscape("orlando");
  assert.deepEqual(paths,["manifest.json"]);
  const east=-4352,south=-20736;
  const publish=await land.stream.prepare(terrainKeys(-9,-41,new Map()),east,south);
  land.refresh(publish(),east,south);
  assert.ok(paths.some(path=>path.includes("base_")));
  assert.ok(paths.every(path=>!path.includes("overview.bin") && !path.includes("-dem.bin")));
});

test("disjoint runs of one carriageway cannot bridge a missing tile",()=>{
  const edge=i=>[0,i,[String(i),i,0],[String(i+1),i+1,0],{from:i,end:i+1,direction:"yes"}];
  const runs=edgeRuns([edge(0),edge(2),edge(0)]);
  assert.equal(runs.length,2);
  const plan=localNetwork(runs,[]);
  assert.equal(plan({road:0,at:.2},{road:0,at:2.8}),undefined);
  assert.equal(plan({road:0,at:.8},{road:0,at:.2}),undefined);
});

test("stream-only Orlando drives both ramps and loads routing pages only for distant goals",async()=>{
  const {execFileSync}=await import("node:child_process");
  const {us95}=await import("../src/orlando.ts");
  const {chart,starts,payload,pages,junction}=await packets(roadTiles());
  const files={"manifest.json":{size:512,version:"test",keys:[...payload.keys()],origin:us95.points[0],
    chart,starts,junction,layers:[]}};
  for(const [key,tile] of payload) files[key+".json"]={...tile,version:"test",scenery:[]};
  const {files:regionsByKey,index}=regions(pages);
  files["regions.json"]=index;
  for(const [key,edges] of regionsByKey) files["route_"+key+".json"]=edges;
  execFileSync(process.execPath,["scripts/check-stream-drive.mjs"],{input:JSON.stringify(files)});
});

test("binary map rejects corrupt, truncated and misdirected blocks",async()=>{
  const key="-9_-41",data={edges:[],scenery:[{key:"🌲",tree:[0,1.01,-2]}]};
  const bytes=packMap("test",key,data);
  assert.deepEqual(await unpackMap(bytes,"test",key),data);
  await assert.rejects(unpackMap(bytes,"stale",key));
  await assert.rejects(unpackMap(bytes,"test","0_0"));
  await assert.rejects(unpackMap(bytes.subarray(0,-3),"test",key));
  assert.throws(()=>[...vectorRuns(Uint8Array.of(128))]);
  bytes[bytes.length-1]^=1;
  await assert.rejects(unpackMap(bytes,"test",key));
});
