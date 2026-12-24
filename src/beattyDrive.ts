import {featureGroups,type Feature,type Tile} from "./roadTiles.ts";
import {streamRoads,type Ranges} from "./streamRoads.ts";
import {horizontalScale,verticalScale} from "./worldScale.ts";
import {alignedRoad,grades,pavementLift} from "./route.ts";
import {interchange,placeFixture} from "./interchange.ts";
import {districtDrive,region,city,place,streaming} from "./region.ts";
import {drape,type Land} from "./relief.ts";
import {buildingModel,townBuildings} from "./architecture.ts";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {exteriors} from "./site.ts";
import {Obstacles,sceneryRandom} from "./obstacles.ts";
import * as T from "three";
import { Parts } from "./model.ts";
import { project,terrain, roads, clearOfRoads, branch, frame, mainRoad, repeat, viewAt } from "./route.ts";

function strip(curve: T.Curve<T.Vector3>, offset: number, width: number, y: number, color: number, start=0,end=curve.getLength()) {
  const count = Math.ceil((end-start)/4);
  const vertices: number[] = [], indices: number[] = [];
  for (let i=0; i<=count; i++) {
    const pose = frame(curve,T.MathUtils.lerp(start,end,i/count)/curve.getLength());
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
function townStreets(tile:T.Group,ranges?:Ranges,groundOnly=false,layers=terrain) {
  // Ground lies at -.03 in tile coordinates. Keep water and lots below pavement.
  const surfaces=new Map<number,T.BufferGeometry[]>();
  if(!ranges) for(const {points,kind,tags} of layers) {
    let geometry:T.BufferGeometry, color:number;
    if(kind==="waterway") {
      const river=tags.waterway==="river";
      color=river ? 0x748c79 : 0xaa8b62;
      geometry=strip(new T.CatmullRomCurve3(points),0,river?4:1,-.004,color).geometry;
    } else {
      const parking=kind==="parking", natural=kind==="natural";
      color=parking ? 0x968b7e : tags.natural==="water" ? 0x628d91 :
        ["scrub","wood","grass"].includes(tags.natural || tags.landuse) ? 0x959361 :
        city ? 0x73864e : natural ? 0xb79570 : tags.landuse==="residential" ? 0xd1b388 : 0xc5a57d;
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
  if(groundOnly) return;
  if(ranges && !districtDrive){
    for(const [a,b] of ranges.get(0)??[]){
      tile.add(strip(mainRoad,0,roads[0].width+2,0,0x89796b,a,b),strip(mainRoad,0,roads[0].width,.02,0x615f62,a,b));
      for(const side of [-1,1]) tile.add(strip(mainRoad,side*5.4,.14,.04,0xeee5cf,a,b),
        strip(mainRoad,side*.18,.12,.04,0xe7b644,a,b));
    }
    for(const [a,b] of ranges.get(1)??[]) tile.add(strip(branch,0,9,.029,0x716b65,a,b));
  }
  const streets=ranges?[...ranges.keys()].filter(i=>districtDrive || i>=2).map(i=>roads[i]):roads.slice(2);
  for(const kind of ["motorway","trunk","primary","secondary","tertiary","residential","service","track"]) {
    const surfaces=streets.filter(r=>(r.kind==="unclassified"?"residential":r.kind.replace("_link",""))===kind);
    if(!surfaces.length) continue;
    const freeway=kind==="motorway";
    const color=freeway?0x57565a:kind==="track"?0xa68359:kind==="service"?0x91857c:kind==="secondary"?0x655f60:0x807878;
    const y=freeway?.024:kind==="track"?.006:kind==="service"?.01:kind==="secondary"?.018:.014;
    function outside(r:typeof roads[number],offset:number,width:number,level:number,tint:number) {
      const sections=grades.get(r.index)?.sections;
      const meshes=[];
      for(const [start,end] of ranges?.get(r.index)??[[0,r.curve.getLength()]]){
        const first=sections?.[0].a??end,last=sections?.at(-1)?.b??end;
        if(start<first) meshes.push(strip(r.curve,offset,width,level,tint,start,Math.min(end,first)));
        if(end>last) meshes.push(strip(r.curve,offset,width,level,tint,Math.max(start,last),end));
      }
      return meshes;
    }
    const strips=surfaces.flatMap(r=>outside(r,0,r.width,y,color));
    if(!strips.length) continue;
    const merged=new T.Mesh(mergeGeometries(strips.map(s=>s.geometry)),strips[0].material);
    merged.receiveShadow=true;
    tile.add(merged);
    for(const r of surfaces) {
      if(!freeway && !r.name.startsWith("US 192 ")) continue;
      if(r.kind.endsWith("_link")) continue;
      const edge=r.width/2-.45;
      for(const stripe of [...outside(r,-edge,.14,y+.012,0xe7b644),
        ...outside(r,edge,.14,y+.012,0xeee5cf)]) tile.add(stripe);
    }
  }
}

// Small enough that the detailed side of a block shows from anywhere inside it.
const block=96;
// Keep detailed facades close to the vehicle. Distant blocks share a
// draw call for their roofs and walls, including below-grade foundations.
function placeTown(buildings:T.Group,transform:T.Matrix4,height:Land["height"],copy="") {
  const cells=new Map<string,T.Group>();
  const point=new T.Vector3();
  for(const source of buildings.children) {
    const building=(source as T.Mesh).clone();
    const geometry=building.geometry;
    if(!geometry.boundingBox) geometry.computeBoundingBox();
    geometry.boundingBox!.getCenter(point);
    const key=Math.floor(point.x/block)+","+Math.floor(point.z/block);
    point.applyMatrix4(transform);
    building.position.y=height(point.x,point.z);
    const {site}=building.userData;
    if(site) {
      building.userData.site=site+copy;
      exteriors.set(site+copy,building);
    }
    if(!cells.has(key)) cells.set(key,new T.Group());
    cells.get(key)!.add(building);
  }
  const town=new T.Group();
  for(const near of cells.values()) {
    const shells=near.children.map(child=>{
      const source=(child as T.Mesh).geometry;
      const geo=new T.BufferGeometry();
      for(const [name,attr] of Object.entries(source.attributes)) geo.setAttribute(name,attr);
      geo.setIndex(source.userData.shell);
      return geo.toNonIndexed().translate(0,child.position.y,0);
    });
    const far=new T.Mesh(mergeGeometries(shells),(near.children[0] as T.Mesh).material);
    far.geometry.computeBoundingSphere();
    const lod=new T.LOD();
    lod.position.copy(far.geometry.boundingSphere!.center);
    near.position.copy(lod.position).negate();
    far.position.copy(near.position);
    lod.addLevel(near,0);
    lod.addLevel(far,340,.1);
    town.add(lod);
  }
  town.applyMatrix4(transform);
  return town;
}

export function beattyDrive(scene: T.Scene, obstacles:Obstacles, land?:Land) {
  const random=sceneryRandom();
  const credit = document.createElement("a");
  credit.href = "https://www.openstreetmap.org/copyright";
  credit.target = "_blank";
  credit.textContent = (city ? place : "US 95 · Beatty, NV")+" · "+(land?"USGS 3DEP · ":"")+"© OpenStreetMap contributors";
  credit.style.cssText = "position:fixed;bottom:4px;right:6px;background:#151923cc;color:white;font:11px sans-serif;padding:4px;z-index:5";
  document.body.append(credit);

  const tile = new T.Group();
  if(!streaming) tile.add(strip(mainRoad,0,roads[0].width+2,0,0x89796b),strip(mainRoad,0,roads[0].width,.02,0x615f62),
    strip(branch,0,city?9:15,.029,0x716b65));
  if(!streaming) townStreets(tile);
  const parts = new Parts();
  const buildings=streaming?new T.Group():townBuildings(obstacles);
  const scrub = sceneryRandom();
  const rock = new T.IcosahedronGeometry(1);
  const junction = branch.getPointAt(0);
  const pine=new T.ConeGeometry(1,1,7);
  const lots=buildings.children.map(building=>new T.Box3().setFromObject(building).expandByScalar(1.5));
  if(!streaming) for (const side of [-1,1]) {
    tile.add(strip(mainRoad,side*(city?5.4:9),.14,.04,0xeee5cf),
      strip(mainRoad,side*.18,.12,.04,0xe7b644));
    const count=Math.ceil(mainRoad.getLength()/17);
    for (let i=0; i<count; i++) {
      const pose = frame(mainRoad,i/count);
      if(city) {
        // Keep the urban corridor free of the Nevada rock obstacles.
        const p=new T.Vector3(side*(12+random()*8),0,-random()*12).applyMatrix4(pose);
        if(!clearOfRoads(p,1) || lots.some(box=>box.containsPoint(p))) continue;
        const h=3+random()*3;
        parts.box(p.x,h*.36,p.z,.23,h*.76,.23,0x624731);
        if(region==="breckenridge") {
          parts.box(p.x,h*.72,p.z,1.6,h,1.6,0x254638,0,pine);
          parts.box(p.x,h,p.z,1.15,h*.85,1.15,0x305b43,0,pine);
        } else parts.box(p.x,h*.81,p.z,2.3,1.9,2.3,0x547f3b,0,rock);
        continue;
      }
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
  const scenery=parts.finish();
  const world=new T.Group();
  const count=obstacles.count;
  const point=new T.Vector3(),matrix=new T.Matrix4();
  const height=land?.height ?? (()=>0);
  function placeSurfaces(source:T.Group,target:T.Group,transform:T.Matrix4,index=0){
    for(const child of source.children) {
      const surface=(child as T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>).clone();
      if(land) {
        if(!index){
          const color=surface.material.color;
          land.surfaces.set(color,color.clone());
          surface.material.addEventListener("dispose",()=>land.surfaces.delete(color));
        }
        const level=surface.geometry.attributes.position.getY(0);
        surface.geometry=drape(surface.geometry,transform,height);
        // Preserve layer order when centimetre offsets lose depth precision.
        const layer=1+Math.round((level+.022)*1000);
        surface.renderOrder=layer;
        surface.material.polygonOffset=true;
        surface.material.polygonOffsetUnits=-Math.ceil(layer/10);
      } else surface.applyMatrix4(transform);
      target.add(surface);
    }
  }
  for(const [index,transform] of [new T.Matrix4(),repeat,repeat.clone().invert()].entries()) {
    if(city && index) break;
    if(index) obstacles.repeat(transform,count,index);
    const props=scenery.clone();
    const town=placeTown(buildings,transform,height,index?"@"+index:"");
    for(const child of props.children) {
      const instances=child as T.InstancedMesh;
      for(let i=0;i<instances.count;i++) {
        instances.getMatrixAt(i,matrix);
        point.setFromMatrixPosition(matrix).applyMatrix4(transform);
        matrix.elements[13]+=height(point.x,point.z);
        instances.setMatrixAt(i,matrix);
      }
    }
    props.applyMatrix4(transform);
    world.add(props,town);
    placeSurfaces(tile,world,transform,index);
  }
  if(land) {
    land.mesh.position.y=-.03;
    world.add(land.mesh);
  } else {
    const ground=new T.Mesh(new T.PlaneGeometry(800,800),new T.MeshLambertMaterial({color:0xc0985f}));
    ground.rotation.x=-Math.PI/2;
    ground.position.y=-4.5;
    scene.add(ground);
  }
  if(grades.size && !streaming) interchange(world,roads,grades,height,obstacles);
  const fixtures=new Map<string,T.Group>();
  const sceneryWindow=streaming?sceneryRenderer(world,obstacles,height,placeSurfaces):undefined;
  const stream=streaming?streamRoads(world,ranges=>{
    const surfaces=new T.Group(),group=new T.Group();
    townStreets(surfaces,ranges);
    placeSurfaces(surfaces,group,new T.Matrix4());
    interchange(group,roads,grades,height,obstacles,ranges);
    return group;
  },land,tiles=>{
    obstacles.clearSpans();
    for(const [key,group] of fixtures) if(!tiles.has(key)){
      world.remove(group);
      group.traverse(m=>{
        if(m instanceof T.Mesh){m.geometry.dispose();m.material.map?.dispose();m.material.dispose();}
      });
      fixtures.delete(key);
    }
    for(const [key,tile] of tiles){
      const existing=fixtures.get(key),group=existing??new T.Group();
      for(const f of tile.fixtures){
        if(f.type==="span" || !existing) placeFixture(group,obstacles,height,f);
        else if(f.type==="pier") obstacles.span(f.x,f.z,f.angle,.6,0,f.lift);
      }
      if(!existing){fixtures.set(key,group);world.add(group);}
    }
    sceneryWindow!(tiles);
  }):undefined;
  scene.add(world);
  // `viewer` is where someone on foot is, in the vehicle's frame.
  const update=(distance:number,j:import("./power.ts").Journey,viewer?:{x:number;z:number})=>{
    const view=viewAt(distance,j.airportRoad,j);
    view.decompose(world.position,world.quaternion,world.scale);
    point.setFromMatrixPosition(matrix.copy(view).invert());
    stream?.(point,viewer && new T.Vector3(viewer.x,0,viewer.z).divideScalar(horizontalScale).applyMatrix4(matrix));
    world.scale.set(horizontalScale,verticalScale,horizontalScale);
    world.position.multiplyScalar(horizontalScale);
    world.position.y=-4.47-verticalScale*(height(point.x,point.z)+pavementLift(alignedRoad(j),distance-j.spurOrigin));
    if(land) {
      land.toMap.copy(matrix);
      for(const i of [0,2,8,10]) land.toMap.elements[i]/=horizontalScale;
    }
    return world.quaternion;
  };
  return Object.assign(update,{preload:stream && ((j:import("./power.ts").Journey)=>
    stream(new T.Vector3().setFromMatrixPosition(viewAt(j.distance,j.airportRoad,j).clone().invert())))});
}


// Window batches own their LOD geometry, instance buffers and ground materials.
// Facade materials and the two tree primitives are shared across batches.
export function sceneryRenderer(world:T.Group,obstacles:Obstacles,height:Land["height"],
  placeSurfaces:(source:T.Group,target:T.Group,transform:T.Matrix4)=>void){
  const crown=new T.IcosahedronGeometry(1);
  const point=([lon,lat]:number[])=>project(["",lon,lat]);
  function build(features:Feature[]){
    const group=new T.Group(),houses=new T.Group(),ground=new T.Group();
    const collisions=new Obstacles(),trees=new Parts(),layers:typeof terrain=[];
    for(const f of features){
      if("building" in f){
        const mesh=buildingModel(f.building,f.building.ring.map(point),collisions);
        mesh.userData.feature=f.key;
        houses.add(mesh);
      }else if("layer" in f){
        layers.push({...f.layer,points:f.layer.points.map(point)});
      }else{
        const [x,z,h]=f.tree;
        const base=height(Math.fround(x),Math.fround(z));
        trees.box(x,base+h*.36,z,.23,h*.76,.23,0x624731);
        trees.box(x,base+h*.81,z,2.3,1.9,2.3,0x547f3b,0,crown);
      }
    }
    const town=placeTown(houses,new T.Matrix4(),height);
    const props=trees.finish();
    const surfaces=new T.Group();
    townStreets(surfaces,undefined,true,layers);
    placeSurfaces(surfaces,ground,new T.Matrix4());
    group.add(town,props,ground);
    function dispose(){
      world.remove(group);
      town.traverse(m=>{
        if(!(m instanceof T.Mesh)) return;
        m.geometry.dispose();
        if(exteriors.get(m.userData.site)===m) exteriors.delete(m.userData.site);
      });
      props.children.forEach(m=>(m as T.InstancedMesh).dispose());
      ground.traverse(m=>{if(m instanceof T.Mesh){m.geometry.dispose();m.material.dispose();}});
    }
    return {group,collisions,dispose,signature:features.map(f=>f.key).join(",")};
  }
  const current=new Map<string,ReturnType<typeof build>>();
  return (tiles:Map<string,Tile>)=>{
    const next=featureGroups(tiles);
    for(const [k,batch] of current){
      if(batch.signature===next.get(k)?.map(f=>f.key).join(",")) continue;
      batch.dispose();
      current.delete(k);
    }
    for(const [k,features] of next) if(!current.has(k)){
      const batch=build(features);
      current.set(k,batch);
      world.add(batch.group);
    }
    obstacles.replaceFootprints([...current.values()].map(b=>b.collisions));
  };
}
