import * as T from "three";
import { buildings,city } from "./region.ts";
import { blocks, clearOfRoads, closestRoad } from "./route.ts";
import type { Obstacles } from "./obstacles.ts";

const stucco=[0xd69871,0xe9c891,0x93aea6,0xdfd4b6,0xcaa48a];
const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
type Point=T.Vector3;

// Split a triangle or facade edge exactly where it crosses the roof ridge.
function clip(points:Point[],distance:(p:Point)=>number,side:number) {
  const result:Point[]=[];
  for(const [i,p] of points.entries()) {
    const q=points[(i+1)%points.length], a=distance(p), b=distance(q);
    if(a*side>=0) result.push(p);
    if(a*b<0) result.push(p.clone().lerp(q,a/(a-b)));
  }
  return result;
}

export function model(index:number,obstacles?:Obstacles) {
  return buildingModel(buildings[index],blocks[index],obstacles);
}
export function buildingModel({tags,id}:typeof buildings[number],points:T.Vector3[],obstacles?:Obstacles){
  const ring=points.slice(0,-1);
  const seed=Number(id);
  const canopy=tags.building==="roof", church=tags.building==="church";
  const hotel=tags.building==="hotel" || !!tags.tourism;
  const hangar=tags.aeroway==="hangar";
  const outline=ring.map(p=>new T.Vector2(p.x,p.z));
  const area=T.ShapeUtils.area(outline);
  const edges=ring.map((p,i)=>{
    const q=ring[(i+1)%ring.length], u=q.clone().sub(p);
    const length=u.length();
    u.normalize();
    const n=new T.Vector3(u.z,0,-u.x).multiplyScalar(Math.sign(area));
    return {p,q,u,n,length};
  }).filter(e=>e.length>.001);
  const longest=edges.reduce((a,b)=>a.length>b.length?a:b);
  const frontage=edges.filter(e=>e.length>=Math.min(3,longest.length))
    .map(edge=>({edge,gap:closestRoad(edge.p.clone().lerp(edge.q,.5)).gap}))
    .sort((a,b)=>a.gap-b.gap)[0].edge;
  const floors=Number(tags["building:levels"]) || (hotel?2:1);
  const height=Number(tags.height)/1.8 || (hangar?4:church?3.4:canopy?2.8:2*floors);
  const pitched=tags["roof:shape"] ? tags["roof:shape"]==="gabled" :
    church || hangar || (!hotel && !canopy && !tags.amenity && Math.abs(area)<125 && seed%4!==0);
  const offsets=ring.map(p=>p.dot(longest.n));
  const low=Math.min(...offsets), half=(Math.max(...offsets)-low)/2;
  const distance=(p:Point)=>p.dot(longest.n)-low-half;
  const rise=pitched ? Math.min(church?2:1.25,half*(church?.65:.32)) : 0;
  const top=(p:Point)=>new T.Vector3(p.x,height+rise*(1-Math.abs(distance(p))/half),p.z);
  const tower=city && height>=10;
  const wall=tags["building:colour"] || (tower ? [0x96abb3,0xd7c6aa,0xabb8c0,0xd4d2c8][seed%4] : stucco[seed%stucco.length]);
  const roof=tags["roof:colour"] || (pitched?(seed%2?0x944635:0x505b61):0xa29481);
  const trim=canopy?0xb44229:0xf8e5b9;
  const positions:number[]=[],colors:number[]=[];
  const shell:number[]=[];
  let detail=false;
  const tint=new T.Color();
  function face(color:T.ColorRepresentation,...points:Point[]) {
    tint.set(color);
    for(let i=2;i<points.length;i++) for(const p of [points[0],points[i-1],points[i]]) {
      if(!detail) shell.push(positions.length/3);
      positions.push(p.x,p.y,p.z);
      colors.push(tint.r,tint.g,tint.b);
    }
  }
  for(const indices of T.ShapeUtils.triangulateShape(outline,[])) {
    const tri=indices.reverse().map(i=>ring[i]);
    if(pitched) for(const side of [-1,1]) face(roof,...clip(tri,distance,side).map(top));
    else face(roof,...tri.map(top));
  }
  for(const edge of edges) {
    detail=false;
    const {p,q,u,n,length}=edge;
    const at=(x:number,y:number,d=0)=>new T.Vector3(p.x+u.x*x+n.x*d,y,p.z+u.z*x+n.z*d);
    function panel(x:number,w:number,y:number,h:number,d:number,color:T.ColorRepresentation) {
      face(color,at(x,y,d),at(x+w,y,d),at(x+w,y+h,d),at(x,y+h,d));
    }
    // Closely spaced collision samples leave the oversized driving corridor open.
    const count=Math.ceil(length/1.5);
    if(obstacles && !canopy) for(let i=0;i<count;i++) {
      const point=at(i*length/count,0);
      if(!clearOfRoads(point,.35)) continue;
      const next=at((i+1)*length/count,0);
      const to=clearOfRoads(next,.35) ? next : point;
      obstacles.add(point.x,point.z,.35,to.x,to.z);
    }
    if(canopy) {
      const post=[p.clone().addScaledVector(u,.12),p.clone().addScaledVector(n,.12),
        p.clone().addScaledVector(u,-.12),p.clone().addScaledVector(n,-.12)];
      for(const [i,a] of post.entries()) {
        const b=post[(i+1)%4];
        face(0x776e61,a.clone().setY(-3),b.clone().setY(-3),b.clone().setY(height),a.clone().setY(height));
      }
      panel(0,length,height-.32,.32,0,trim);
      continue;
    }
    const a=distance(p),b=distance(q);
    const line=a*b<0?[p,p.clone().lerp(q,a/(a-b)),q]:[p,q];
    for(let i=1;i<line.length;i++) {
      const l=line[i-1],r=line[i],tl=top(l),tr=top(r);
      face(wall,l.clone().setY(-3),r.clone().setY(-3),tr.clone().setY(tr.y-.16),tl.clone().setY(tl.y-.16));
      face(roof,tl.clone().setY(tl.y-.16),tr.clone().setY(tr.y-.16),tr,tl);
    }
    if(tower) {
      // Tall downtown facades remain legible in the batched skyline.
      const levels=Number(tags["building:levels"]) || Math.round(height/1.95);
      const pitch=height/levels;
      for(let k=0;k<levels;k++)
        panel(.12,Math.max(.01,length-.24),pitch*(k+.22),pitch*.58,.045,
          [0x345468,0x46697c,0x53768a][seed%3]);
      detail=true;
      for(let x=1.8;x<length;x+=1.8) panel(x,.09,0,height,.055,wall);
      if(edge===frontage) panel(length*.5-.7,1.4,0,1.65,.08,0x253744);
      continue;
    }
    detail=true;
    panel(0,length,0,.19,.01,0x82705b);
    const bays=Math.max(1,Math.floor(length/(hotel?2.2:2.6))), step=length/bays;
    for(let floor=0;floor<floors;floor++) for(let j=0;j<bays;j++) {
      const door=edge===frontage && !floor && j===Math.floor(bays/2);
      if(!door && (step<1.5 || hangar)) continue;
      const w=Math.min(step*.76,door?.83:church?.55:1.16), x=(j+.5)*step-w/2;
      const y=door?0:floor*height/floors+.54, h=door?1.42:church?1.65:.86;
      panel(x,w,y,h,.025,trim);
      panel(x+.06,w-.12,y+.06,h-.12,.04,door?0x693928:0x244557);
      if(door) {
        panel(x+.13,w-.26,.73,.49,.05,0x416678);
        panel(x+w-.18,.07,.58,.07,.06,0xffcf67);
        face(0x974535,at(x-.2,h+.14),at(x+w+.2,h+.14),at(x+w+.2,h,.48),at(x-.2,h,.48));
      } else {
        panel(x+.06,w-.12,y+h*.56,h*.36,.05,0x628497);
        panel(x+w/2-.02,.04,y,h,.06,trim);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.userData.shell=shell;
  const mesh=new T.Mesh(geometry,material);
  mesh.name=tags.name || id;
  return mesh;
}

export function townBuildings(obstacles:Obstacles) {
  const group=new T.Group();
  blocks.forEach((_,i)=>group.add(model(i,obstacles)));
  return group;
}
