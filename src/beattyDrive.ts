import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {Obstacles,sceneryRandom} from "./obstacles.ts";
import * as T from "three";
import { Parts } from "./model.ts";
import { roads, blocks, closestRoad, clearOfRoads, branch, frame, mainRoad, repeat, viewAt } from "./route.ts";

function strip(curve: T.Curve<T.Vector3>, offset: number, width: number, y: number, color: number) {
  const count = Math.ceil(curve.getLength()/4);
  const vertices: number[] = [], indices: number[] = [];
  for (let i=0; i<=count; i++) {
    const pose = frame(curve,i/count);
    for (const side of [-1,1]) {
      const p = new T.Vector3(offset+side*width/2,y,0).applyMatrix4(pose);
      vertices.push(p.x,p.y,p.z);
    }
    const k = 2*i;
    if (i<count) indices.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry,new T.MeshLambertMaterial({color}));
  mesh.receiveShadow = true;
  return mesh;
}

// Reuse one mesh per surface type for the street grid.
function townStreets(tile:T.Group) {
  for(const kind of ["secondary","residential","service","track"]) {
    const surfaces=roads.slice(2).filter(r=>(r.kind==="unclassified"?"residential":r.kind)===kind);
    if(!surfaces.length) continue;
    const color=kind==="track"?0xa68359:kind==="service"?0x91857c:kind==="secondary"?0x655f60:0x807878;
    const y=kind==="track"?.006:kind==="service"?.01:kind==="secondary"?.018:.014;
    const strips=surfaces.map(r=>strip(r.curve,0,r.width,y,color));
    const merged=new T.Mesh(mergeGeometries(strips.map(s=>s.geometry)),strips[0].material);
    merged.receiveShadow=true;
    tile.add(merged);
  }
}

// Fit low-rise models inside the mapped blocks. Leave room for the widened
// game roads and register the same obstacles used for manual driving.
function buildings(parts:Parts,obstacles:Obstacles) {
  const colors=[0xb47859,0xdcb078,0x98a39b,0xd1c0a1,0xbba690];
  for(const [i,ring] of blocks.entries()) {
    const box=new T.Box3().setFromPoints(ring);
    const p=box.getCenter(new T.Vector3());
    // Move tight lots back a few metres when widened pavement reaches them.
    const near=closestRoad(p);
    const away=p.clone().sub(roads[near.index].curve.getPointAt(near.t)).normalize();
    p.addScaledVector(away,T.MathUtils.clamp(17-near.gap,0,8));
    const size=box.getSize(new T.Vector3());
    let w=Math.min(size.x,24), d=Math.min(size.z,24);
    while(Math.min(w,d)>2 && !clearOfRoads(p,Math.hypot(w,d)/2)) {
      w*=.85;
      d*=.85;
    }
    if(Math.min(w,d)<=2) continue;
    const {x,z}=p, h=w*d>110 ? 4.6 : 2.8;
    obstacles.add(x,z,Math.hypot(w,d)/2);
    parts.box(x,h/2,z,w,h,d,colors[i%colors.length]);
    parts.box(x,h,z,w+.4,.32,d+.4,i%2?0x754941:0x666367);
    parts.box(x+w*.2,h+.35,z,.9,.5,.9,0x9e9787);
    for(const side of [-1,1]) {
      for(let dx=1;dx<w-.6;dx+=2.3)
        parts.box(x-w/2+dx,1.5,z+side*d/2,1.1,1,.08,0x304750);
      for(let dz=1;dz<d-.6;dz+=2.3)
        parts.box(x+side*w/2,1.5,z-d/2+dz,.08,1,1.1,0x304750);
    }
  }
}

export function beattyDrive(scene: T.Scene, obstacles:Obstacles) {
  const random=sceneryRandom();
  const credit = document.createElement("a");
  credit.href = "https://www.openstreetmap.org/copyright";
  credit.target = "_blank";
  credit.textContent = "US 95 · Beatty, NV · © OpenStreetMap contributors";
  credit.style.cssText = "position:fixed;bottom:4px;right:6px;background:#151923cc;color:white;font:11px sans-serif;padding:4px;z-index:5";
  document.body.append(credit);

  const tile = new T.Group();
  // Retain oversized clearances for the homeship.
  tile.add(strip(mainRoad,0,23,0,0x89796b),strip(mainRoad,0,21,.02,0x615f62),
    strip(branch,0,15,.029,0x716b65));
  townStreets(tile);
  const parts = new Parts();
  buildings(parts,obstacles);
  const rock = new T.IcosahedronGeometry(1);
  const junction = branch.getPointAt(0);
  for (const side of [-1,1]) {
    tile.add(strip(mainRoad,side*9,.14,.04,0xeee5cf),
      strip(mainRoad,side*.18,.12,.04,0xe7b644));
    const count=Math.ceil(mainRoad.getLength()/17);
    for (let i=0; i<count; i++) {
      const pose = frame(mainRoad,i/count);
      const post = new T.Vector3(side*14,0,0).applyMatrix4(pose);
      if (i%8<3 || !clearOfRoads(post,.2) || (side<0 && Math.abs(post.z-junction.z)<27)) continue;
      obstacles.add(post.x,post.z,.13);
      parts.box(post.x,.5,post.z,.13,1,.13,0xe3dcca);
      parts.box(post.x,.86,post.z,.15,.16,.15,0xe19c39);
      for (let j=0; j<9; j++) {
        const size = .3+random()**4*9;
        const p = new T.Vector3(side*(22+random()*155),0,-random()*14).applyMatrix4(pose);
        if (!clearOfRoads(p,size) || (side<0 && Math.abs(p.z-junction.z)<28)) continue;
        if(size>=1) obstacles.add(p.x,p.z,size);
        parts.box(p.x,0,p.z,size,size*.65,size,j%3?0x987052:0x85734e,0,rock);
      }
    }
  }
  tile.add(parts.finish());
  const world = new T.Group();
  const before = tile.clone(), after = tile.clone();
  before.applyMatrix4(repeat.clone().invert());
  after.applyMatrix4(repeat);
  const count=obstacles.size;
  obstacles.repeat(repeat,count);
  obstacles.repeat(repeat.clone().invert(),count);
  world.add(before,tile,after);
  const ground = new T.Mesh(new T.PlaneGeometry(800,800),new T.MeshLambertMaterial({color:0xc0985f}));
  ground.rotation.x = -Math.PI/2;
  ground.position.y = -4.5;
  ground.receiveShadow = true;
  scene.add(world,ground);
  return (distance: number, j: import("./power.ts").Journey) => {
    viewAt(distance,j.airportRoad,j).decompose(world.position,world.quaternion,world.scale);
    world.position.y = -4.47;
  };
}
