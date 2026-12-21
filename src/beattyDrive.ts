import {townBuildings} from "./architecture.ts";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {Obstacles,sceneryRandom} from "./obstacles.ts";
import * as T from "three";
import { Parts } from "./model.ts";
import { terrain, roads, clearOfRoads, branch, frame, mainRoad, repeat, viewAt } from "./route.ts";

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
  // Ground lies at -.03 in tile coordinates. Keep water and lots below pavement.
  const surfaces=new Map<number,T.BufferGeometry[]>();
  for(const {points,kind,tags} of terrain) {
    let geometry:T.BufferGeometry, color:number;
    if(kind==="waterway") {
      const river=tags.waterway==="river";
      color=river ? 0x748c79 : 0xaa8b62;
      geometry=strip(new T.CatmullRomCurve3(points),0,river?4:1,-.004,color).geometry;
    } else {
      const parking=kind==="parking", natural=kind==="natural";
      color=parking ? 0x968b7e : tags.natural==="water" ? 0x628d91 :
        ["scrub","wood","grass"].includes(tags.natural || tags.landuse) ? 0x959361 :
        natural ? 0xb79570 : tags.landuse==="residential" ? 0xd1b388 : 0xc5a57d;
      const shape=new T.Shape(points.map(p=>new T.Vector2(p.x,-p.z)));
      geometry=new T.ShapeGeometry(shape).rotateX(-Math.PI/2).translate(0,parking?-.009:natural?-.015:-.022,0);
    }
    const batch=surfaces.get(color) ?? [];
    batch.push(geometry);
    surfaces.set(color,batch);
  }
  for(const [color,batch] of surfaces) {
    tile.add(new T.Mesh(mergeGeometries(batch),new T.MeshLambertMaterial({color})));
  }
  for(const kind of ["primary","secondary","tertiary","residential","service","track"]) {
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

export function beattyDrive(scene: T.Scene, obstacles:Obstacles, observer:T.Vector3) {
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
  tile.add(townBuildings(obstacles));
  const scrub = sceneryRandom();
  const rock = new T.IcosahedronGeometry(1);
  const junction = branch.getPointAt(0);
  for (const side of [-1,1]) {
    tile.add(strip(mainRoad,side*9,.14,.04,0xeee5cf),
      strip(mainRoad,side*.18,.12,.04,0xe7b644));
    const count=Math.ceil(mainRoad.getLength()/17);
    for (let i=0; i<count; i++) {
      const pose = frame(mainRoad,i/count);
      // Leave open sand between groups of sage and dry grass.
      if (scrub()<.65) {
        const patch = new T.Vector3(side*(17+scrub()*16),0,0).applyMatrix4(pose);
        if (clearOfRoads(patch,5)) {
          for (let k=0;k<7;k++) {
            const x=patch.x+scrub()*5-2.5, z=patch.z+scrub()*6-3;
            const r=.19+scrub()**2*.6;
            parts.box(x,.3*r,z,r,.61*r,.84*r,k%3 ? 0x797849 : 0xab925c,0,rock);
            parts.box(x+.45*r,.49*r,z,.62*r,.48*r,.57*r,k%3 ? 0x999864 : 0xc2a674,0,rock);
          }
        }
      }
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
    observer.copy(world.position).negate().applyQuaternion(world.quaternion.clone().invert());
    world.position.y = -4.47;
    return world.quaternion;
  };
}
