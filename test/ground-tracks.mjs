import {truckTires} from "../src/tires.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {Scene,DataTexture} from "three";
import {Pack} from "../src/dogs.ts";
import {flatGeometry,patchGeometry,groundCover} from "../src/groundCover.ts";
import {groundDepth,GroundTracks,width,height} from "../src/groundTracks.ts";
import {horde} from "../src/horde.ts";
import {footing,newSnow,seedExterior,snowPace} from "../src/snow.ts";
import {zones} from "../src/walkSnow.ts";
import { Structure, homeship } from "../src/ship.ts";
import { CabDoors } from "../src/doors.ts";

const structure = new Structure(homeship());

test("prints follow the landscape across scroll boundaries and fresh snow covers them",()=>{
  const tracks=new GroundTracks(), actor={x:0,z:-15};
  const ground={mass:10,depth:.1,temperature:-4};
  tracks.update(ground,0);
  const depth=(z)=>groundDepth(ground,-.085,z);
  tracks.step(actor,0,0);
  assert.equal(depth(-15),ground.depth);
  tracks.step(actor,0,-.03);
  const start=depth(-15);
  assert.ok(start<ground.depth);
  tracks.update(ground,17);
  assert.ok(depth(2)<ground.depth);
  assert.equal(depth(-15),ground.depth);
  tracks.update(ground,0);
  assert.ok(depth(-15)<ground.depth);
  ground.mass+=5;
  tracks.update(ground,0);
  assert.equal(depth(-15),ground.depth);
  tracks.step({x:40,z:2},.1,0,true);
  assert.ok(groundDepth(ground,40,2)<ground.depth);
  ground.mass=0;
  tracks.update(ground,0);
  tracks.step(actor,0,-.1);
  assert.equal(depth(-15),ground.depth);
});

test("a moving horde stamps the terrain and compresses the lowered stairs",t=>{
  t.mock.method(Math,"random",()=>.1);
  const snow=newSnow(),tracks=new GroundTracks();
  seedExterior(snow);
  Object.assign(snow.at(-1),{mass:10,depth:.1});
  tracks.update(snow.at(-1),0);
  const flight=snow[zones.find(z=>z.name==="Front flight 1").index];
  const initial=flight.depth;
  const crowd=horde(structure,[{x:-2,z:-15,count:1,heading:0},{x:18,z:0,count:1,heading:-Math.PI/2}]);
  for(let i=0;i<250 && flight.depth===initial;i++) crowd.step(.1,0,true,tracks,snow);
  assert.ok([tracks.near,tracks.middle].every(b=>b.samples.subarray(0,b.count*b.n*b.n).some(v=>v<128)));
  assert.ok(flight.depth<initial);
});

test("only disturbed cells subdivide and flat cells return to regional depth",()=>{
  const tracks=new GroundTracks([{x:14,z:0,width:1.72,length:1}]);
  const ground={mass:10,depth:.1,temperature:-4};
  tracks.update(ground,0);
  const count=()=>tracks.batches.map(b=>b.count);
  const before=count();
  assert.ok(tracks.depthAt(-11,0)>ground.depth);
  assert.ok(tracks.depthAt(13,0)>ground.depth);
  for(const x of [0,17,40]){
    assert.equal(tracks.depthAt(x,0),ground.depth);
    tracks.step({x,z:0},0,.1);
    assert.ok(tracks.depthAt(x+.085,0)<ground.depth);
  }
  assert.deepEqual(count(),before.map(n=>n+1));
  ground.mass+=5;
  tracks.update(ground,0);
  assert.deepEqual(count(),before);
  assert.equal(tracks.depthAt(0,0),ground.depth);
  ground.mass=0;
  tracks.update(ground,0);
  assert.deepEqual(count(),[0,0,0]);
});

test("moving across detail boundaries keeps every slot paired with its mesh",()=>{
  const tracks=new GroundTracks();
  const ground={mass:10,depth:.1,temperature:-4};
  for(const distance of [0,8,16,72,128,64,-40,-80,0,500]){
    tracks.update(ground,distance);
    for(let z=-95;z<86;z+=3) tracks.step({x:1,z},0,.1);
    let total=0;
    for(const b of tracks.batches){
      const geo=patchGeometry(b);
      assert.equal(geo.index.count/3,2*(b.n+1)**2);
      const normals=geo.attributes.normal;
      for(let j=0;j<normals.count;j++) assert.equal(normals.getY(j),1);
      for(let i=0;i<b.count;i++){
        const x=b.centers[2*i],z=b.centers[2*i+1];
        const d=Math.max(Math.abs(x),Math.abs(z));
        assert.equal(b.n,Math.abs(x)<10 && z>=-23 && z<=15 ? 8 : d<28 ? 4 : 2);
        assert.equal(tracks.slots[(z+height/2)*width+x+width/2],i+1);
        total++;
      }
    }
    assert.equal(tracks.slots.filter(Boolean).length,total);
  }
});

test("flat runs and detailed cells cover each location exactly once",()=>{
  const tracks=new GroundTracks();
  tracks.update({mass:10,depth:.1},0);
  for(let x=-70;x<70;x+=2) tracks.step({x,z:-15},0,.1);
  const {geo,rebuild}=flatGeometry(tracks);
  rebuild();
  const bounds=geo.attributes.bounds;
  const covered=tracks.slots.map(v=>Number(v!==0));
  for(let i=0;i<geo.instanceCount;i++){
    const z=bounds.getZ(i);
    if(z< -height/2 || z>=height/2) continue;
    for(let x=Math.max(-width/2,bounds.getX(i));x<Math.min(width/2,bounds.getY(i));x++)
      covered[(z+height/2)*width+x+width/2]++;
  }
  assert.ok(covered.every(n=>n===1));
});

test("over a map the sheet is cut into short cells that cover each location once",()=>{
  const tracks=new GroundTracks();
  tracks.update({mass:10,depth:.1},0);
  for(let x=-70;x<70;x+=2) tracks.step({x,z:-15},0,.1);
  const {geo,rebuild}=flatGeometry(tracks,true);
  rebuild();
  const bounds=geo.attributes.bounds,side=190,reach=192;
  const covered=new Uint8Array(4*side*reach);
  for(let z=-height/2;z<height/2;z++) for(let x=-width/2;x<width/2;x++)
    if(tracks.slots[(z+height/2)*width+x+width/2]) covered[(z+reach)*2*side+x+side]++;
  for(let i=0;i<geo.instanceCount;i++){
    const left=bounds.getX(i),right=bounds.getY(i),near=bounds.getZ(i),far=bounds.getW(i);
    // Land is sampled only at a cell's corners, so a long one cuts through a slope.
    assert.ok(right-left<=2 && far-near<=2);
    for(let z=near;z<far;z++) for(let x=left;x<right;x++) covered[(z+reach)*2*side+x+side]++;
  }
  assert.ok(covered.every(n=>n===1));
});

test("snow is kept off a building's floors but not off the open ground between its wings",()=>{
  const scene=new Scene(),tracks=new GroundTracks();
  const update=groundCover(scene,tracks,new DataTexture());
  const shader={uniforms:{},vertexShader:"",fragmentShader:""};
  scene.children[0].material.onBeforeCompile(shader);
  const {floorPlan0,floorPlan1,indoors}=shader.uniforms;
  assert.deepEqual([...floorPlan0.value.image.data],[0]);
  // Two wings with a forecourt between them.
  const outline={columns:3,rows:2,has:(i,j)=>j===0 || i!==1};
  update.shelter([{x:40,z:-12,ux:0,uz:-1,outline}]);
  assert.deepEqual([...floorPlan0.value.image.data],[255,255,255,255,0,255]);
  assert.deepEqual([floorPlan0.value.image.width,floorPlan0.value.image.height],[3,2]);
  assert.deepEqual(indoors.value.slice(0,2).map(v=>v.toArray()),[[40,-12,0,-1],[3,2,0,0]]);
  assert.deepEqual([...floorPlan1.value.image.data],[0]);
  const plan=floorPlan0.value;
  update.shelter([{x:41,z:-12,ux:0,uz:-1,outline}]);
  assert.equal(floorPlan0.value,plan);
  let freed=false;
  plan.addEventListener("dispose",()=>freed=true);
  update.shelter([]);
  assert.ok(freed);
  assert.deepEqual([...floorPlan0.value.image.data],[0]);
});

test("tire treads deform two strips, persist after rebasing and fill with snowfall",()=>{
  const tracks=new GroundTracks(), ground={mass:10,depth:.1};
  tracks.update(ground,0);
  tracks.roll(0,truckTires);
  assert.equal(tracks.depthAt(4,5.1),ground.depth);
  for(const distance of [1,2,3,4,5,6]){
    tracks.update(ground,distance);
    tracks.roll(1,truckTires);
  }
  for(const x of [-4,4]){
    for(const z of [-5,-3,0,6,9,11]) assert.ok(tracks.depthAt(x,z)<ground.depth);
    assert.equal(tracks.depthAt(x*1.5,9),ground.depth);
  }
  assert.equal(tracks.depthAt(0,9),ground.depth);
  ground.mass+=5;
  tracks.update(ground,6);
  assert.equal(tracks.depthAt(4,9),ground.depth);
  tracks.update(ground,4);
  tracks.roll(-2,truckTires);
  assert.ok(tracks.depthAt(-4,-7)<ground.depth);
});

test("repeated tire contact skips uploads until snow changes",()=>{
  const tracks=new GroundTracks(), ground={mass:10,depth:.1};
  tracks.update(ground,0);
  tracks.roll(.01,truckTires);
  const near=tracks.near;
  assert.ok(near.dirty);
  const pressed=near.samples.slice();
  near.dirty=false;
  tracks.roll(.01,truckTires);
  assert.equal(near.dirty,false);
  ground.mass+=.25;
  tracks.update(ground,0);
  near.dirty=false;
  tracks.roll(.01,truckTires);
  assert.ok(near.dirty);
  assert.deepEqual(near.samples,pressed);
});

test("sample changes leave the centers buffer alone until a patch moves",()=>{
  const scene=new Scene(),tracks=new GroundTracks(),ground={mass:10,depth:.1};
  const update=groundCover(scene,tracks,new DataTexture());
  tracks.update(ground,0);
  tracks.roll(.1,truckTires);
  update(.1,0);
  const near=scene.children[1].geometry.attributes.centerXZ;
  const version=near.version;
  ground.mass+=.25;
  tracks.update(ground,0);
  assert.ok(tracks.near.dirty);
  update(.1,0);
  assert.equal(near.version,version);
  tracks.update(ground,8);
  update(.1,8);
  assert.equal(near.version,version+1);
});

test("cached tire imprints match terrain phase in both directions across detail levels",()=>{
  for(const distance of [-160,0,160]){
    const tracks=new GroundTracks();
    tracks.update({mass:10,depth:.1},distance);
    tracks.roll(distance<0 ? -90 : 90,truckTires);
    for(const {n,count,centers,samples} of tracks.batches){
      let checked=0;
      for(let i=0;i<count;i++){
        const x=centers[2*i],z=centers[2*i+1];
        if(Math.abs(x)>5 || Math.abs(z)<8 || Math.abs(z)>80) continue;
        for(let r=0;r<n;r++) for(let c=0;c<n;c++){
          const lateral=Math.abs(x+(c+.5)/n-.5-Math.sign(x)*4);
          const pz=z+(r+.5)/n-.5-distance;
          const groove=Math.cos((pz-lateral*.28)*Math.PI*2/.365);
          assert.equal(samples[i*n*n+r*n+c],lateral>1 ? 128 : groove>0 ? 8 : 50);
          checked++;
        }
      }
      assert.ok(checked>0);
    }
  }
});

test("dogs and cats compress snow only while moving on the patio and roof",()=>{
  const pack=new Pack(new CabDoors(structure)), snow=newSnow(), player={deck:0,x:0,z:0,name:"p1"};
  seedExterior(snow);
  for(const [i,start,end] of [[0,"3,-9","3,-8"],[3,"3:0,1","3:0,2"]]){
    const animal=pack.dogs[i];
    Object.assign(animal,pack.map.cells.get(start),{anchor:start});
    const depth=()=>footing(snow,animal);
    const initial=depth();
    pack.step(.02,[player],1,undefined,snow);
    assert.equal(depth(),initial);
    pack.tasks[i].waypoint=pack.map.cells.get(end);
    pack.step(.02,[player],1,undefined,snow);
    assert.ok(depth()<initial);
  }
});

test("dogs and cats use the player's snow pace and stop at the same depth",()=>{
  for(const [i,start,end] of [[0,"3,-9","3,-8"],[3,"3:0,1","3:0,2"]]){
    function distance(depth){
      const pack=new Pack(new CabDoors(structure)), snow=newSnow();
      for(const surface of snow) Object.assign(surface,{depth,mass:100*depth});
      const animal=pack.dogs[i], from=pack.map.cells.get(start);
      Object.assign(animal,from,{anchor:start});
      pack.tasks[i].waypoint=pack.map.cells.get(end);
      pack.step(.05,[{deck:0,x:0,z:0,name:"p1"}],1,undefined,snow);
      return animal.z-from.z;
    }
    const clear=distance(0);
    assert.ok(clear>0);
    for(const depth of [.05,.5,1])
      assert.ok(Math.abs(distance(depth)-clear*snowPace(depth))<1e-9);
  }
});

test("compressed snow crosses tile edges, corners and detail transitions",()=>{
  const tracks=new GroundTracks();
  const ground={mass:10,depth:.1};
  tracks.update(ground,0);
  for(const x of [0,1,9,10,27,28]) for(const z of [0,1]){
    tracks.step({x,z},0,.1);
    const b=x<10 ? tracks.near : x<28 ? tracks.middle : tracks.far;
    const slot=tracks.slots[(z+height/2)*width+x+width/2]-1;
    assert.ok(slot>=0);
    b.samples.fill(x%2 ? 64 : 32,slot*b.n*b.n,(slot+1)*b.n*b.n);
  }
  for(const x of [0,9,27]){
    const seam=x+.5;
    for(const z of [.15,.25,.5,.75]){
      const depth=tracks.depthAt(seam,z);
      assert.ok(depth<ground.depth);
      assert.ok(Math.abs(depth-tracks.depthAt(seam-1e-8,z))<1e-7);
    }
  }
  assert.equal(tracks.depthAt(-.5,0),ground.depth);
  assert.equal(tracks.depthAt(.5,.5),ground.depth-.065*80/128);
});
