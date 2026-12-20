import {Obstacles,sceneryRandom} from "./obstacles.ts";
import * as T from "three";
import { Parts } from "./model.ts";
import { branch, frame, mainRoad, repeat, viewAt } from "./route.ts";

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
  const parts = new Parts();
  const rock = new T.IcosahedronGeometry(1);
  const junction = branch.getPointAt(0);
  for (const side of [-1,1]) {
    tile.add(strip(mainRoad,side*9,.14,.04,0xeee5cf),
      strip(mainRoad,side*.18,.12,.04,0xe7b644));
    for (let i=0; i<140; i++) {
      const pose = frame(mainRoad,i/140);
      const post = new T.Vector3(side*14,0,0).applyMatrix4(pose);
      if (i%8<3 || (side<0 && Math.abs(post.z-junction.z)<27)) continue;
      obstacles.add(post.x,post.z,.13);
      parts.box(post.x,.5,post.z,.13,1,.13,0xe3dcca);
      parts.box(post.x,.86,post.z,.15,.16,.15,0xe19c39);
      for (let j=0; j<9; j++) {
        const size = .3+random()**4*9;
        const p = new T.Vector3(side*(22+random()*155),0,-random()*14).applyMatrix4(pose);
        if (side<0 && Math.abs(p.z-junction.z)<28) continue;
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
