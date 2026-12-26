import * as T from "three";
import { buildings,city } from "./region.ts";
import { blocks, clearOfRoads, project, roadGap } from "./route.ts";
import { air, deck, door, Drawn, floor, glass, head, lintel, lock, port, rail, railing, sill, solid, well, type Blueprint } from "./blueprint.ts";
import type { Obstacles } from "./obstacles.ts";
import { placeStairs, type Opening, type Style } from "./floorPlan.ts";
import { corner, gridOutline, outlining, type Outline } from "./outline.ts";
import { Site, type Design } from "./site.ts";
import { horizontalScale, mapMetres, verticalScale } from "./worldScale.ts";

const stucco=[0xd69871,0xe9c891,0x93aea6,0xdfd4b6,0xcaa48a];
const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
type Point=T.Vector3;
// The plan behind each exterior.
export const built=new WeakMap<T.Mesh,{outline:Outline;design:Design}>();

// Split a triangle or facade edge exactly where it crosses the roof ridge.
function clip(points:Point[],distance:(p:Point)=>number,side:number) {
  const result:Point[]=[];
  for(const [i,p] of points.entries()) {
    const q=points[(i+1)%points.length];
    // A corner on the ridge belongs to both sides.
    const [a,b]=[distance(p),distance(q)].map(d=>Math.abs(d)<1e-6 ? 0 : d);
    if(a*side>=0) result.push(p);
    if(a*b<0) result.push(p.clone().lerp(q,a/(a-b)));
  }
  return result;
}

export function model(index:number,obstacles?:Obstacles) {
  return buildingModel(buildings[index],blocks[index],obstacles);
}
// How large a cell and the exterior model are to someone on foot.
export type Proportions = {
  cell:number; // One step of the walking grid, in the model's units.
  tall:number; // How many cells high one unit is.
  front?:T.Vector3; // Put the door in the wall that faces this way, rather than the nearest road.
};
const mapped:Proportions={cell:1/horizontalScale,tall:verticalScale};
type Building=Pick<typeof buildings[number],"tags"|"id"> & {plan?:Blueprint};
// Buildings that came with the map already drawn, by the drawing.
const drawings=new WeakMap<Blueprint,Drawn>();
function drawn(id:string,plan:Blueprint){
  let site=drawings.get(plan);
  if(!site) drawings.set(plan,site=new Drawn(id,plan,project(["",...plan.at]),mapped.cell,mapped.tall));
  return site;
}
// Its walls and columns at ground level, for a vehicle to run into.
function drawnWalls(site:Drawn,obstacles:Obstacles){
  const {columns,rows}=site.blueprint, stands=(i:number,j:number)=>[floor,solid].includes(site.kind(i,j,0));
  for(const top of [false,true]) for(let line=0;line<=(top?rows:columns);line++) for(let n=0,length=0;n<=(top?columns:rows);n++){
    const [i,j]=top?[n,line]:[line,n];
    if(n<(top?columns:rows) && stands(i,j)!==(top?stands(i,j-1):stands(i-1,j))){
      length++;
      continue;
    }
    if(!length) continue;
    const from=site.place(top?n-length:line,top?line:n-length), to=site.place(i,j), span=Math.hypot(to.x-from.x,to.z-from.z);
    const count=Math.ceil(span/1.5), at=(k:number)=>new T.Vector3(from.x+(to.x-from.x)*k/count,0,from.z+(to.z-from.z)*k/count);
    for(let k=0;k<count;k++){
      const point=at(k);
      if(!clearOfRoads(point,.35)) continue;
      const next=at(k+1), end=clearOfRoads(next,.35) ? next : point;
      obstacles.add(point.x,point.z,.35,end.x,end.z,true);
    }
    length=0;
  }
}

function use(tags:Record<string,string|undefined>,area:number,hangar:boolean):[Style,string] {
  const {building="",shop,amenity="",office,tourism}=tags;
  if(building==="church" || amenity==="place_of_worship") return ["church","Church"];
  if(hangar) return ["workshop","Hangar"];
  if(building==="hotel" || tourism) return ["motel","Motel"];
  if(["restaurant","fast_food","cafe","bar","pub"].includes(amenity)) return ["diner","Diner"];
  if(shop || ["retail","supermarket","kiosk"].includes(building) || amenity==="fuel") return ["shop","Store"];
  if(["warehouse","industrial","garage","garages","barn","shed","service"].includes(building)) return ["workshop",building==="garage" ? "Garage" : building==="shed" ? "Shed" : "Warehouse"];
  if(["apartments","dormitory"].includes(building)) return ["motel","Apartments"];
  if(office || amenity || ["office","commercial","school","public","civic","hospital"].includes(building) || area>130) return ["office","Offices"];
  return ["house","House"];
}

// A world that draws nothing works a building out in two parts. A vehicle only
// meets the walls, which take the footprint in whole cells. This gives that
// footprint, if the building is one to walk into.
export function buildingWalls(building:Building,points:T.Vector3[],obstacles:Obstacles){
  const steps=fitWalls(building,points,obstacles);
  for(;;){
    const step=steps.next();
    if(step.done) return step.value;
  }
}
// The same a little at a time. Nearly every building is done in one step, but a
// resort with thousands of corners takes a second to fit to the grid.
export function* fitWalls(building:Building,points:T.Vector3[],obstacles:Obstacles):Generator<undefined,Outline|undefined>{
  if(building.plan){
    const site=drawn(building.id,building.plan);
    drawnWalls(site,obstacles);
    return site.outline;
  }
  const outline=building.tags.building==="roof" ? undefined : yield* outlining(points,mapped.cell);
  yield;
  return construct(building,points,obstacles,mapped,"walls",{outline}).outline;
}
// The rest is for someone on foot: the door, the windows and the stairs. Finding
// room for stairs takes longer than everything else together, so this waits until
// someone comes near.
export function buildingSite(building:Building,points:T.Vector3[],outline:Outline):Site|undefined{
  if(building.plan) return drawn(building.id,building.plan);
  return construct(building,points,undefined,mapped,"site",{outline}).site;
}
// The outside of a drawn building: the walls of each storey wherever the open air
// is on the other side, a roof over whatever has nothing above it, and the underside
// of whatever has nothing below.
function drawnModel({id,plan}:Building & {plan:Blueprint},obstacles?:Obstacles){
  const site=drawn(id,plan), {columns,rows}=plan, pitch=site.design.pitch, storeys=plan.levels.length;
  const positions:number[]=[],colors:number[]=[],shell:number[]=[],tint=new T.Color();
  const cream=0xe6dfcf, metal=0x9aa3a6, pane=0x35556a;
  // Corners in cells, with the height of each.
  function face(color:number,detail:boolean,...corners:[number,number,number][]){
    tint.set(color);
    for(const k of [0,1,2,0,2,3]){
      const [i,j,y]=corners[k], {x,z}=site.place(i,j);
      if(!detail) shell.push(positions.length/3);
      positions.push(x,y,z);
      colors.push(tint.r,tint.g,tint.b);
    }
  }
  const inside=(i:number,j:number,s:number)=>[floor,well,solid].includes(site.kind(i,j,s));
  for(let s=0;s<storeys;s++){
    const low=s*pitch, high=low+pitch;
    // Roofs and undersides, a row of cells at a time.
    const flat=(y:number,color:(i:number,j:number)=>number)=>{
      for(let j=0;j<rows;j++) for(let i=0,from=0,last=0;i<=columns;i++){
        const here=i<columns ? color(i,j) : 0;
        if(here===last) continue;
        if(last) face(last,false,[from,j,y],[i,j,y],[i,j+1,y],[from,j+1,y]);
        from=i;
        last=here;
      }
    };
    flat(high,(i,j)=>!inside(i,j,s) || inside(i,j,s+1) ? 0 : site.kind(i,j,s)===solid && s ? metal : site.kind(i,j,s+1)===deck ? 0x8d8a82 : 0xb7b2a6);
    if(s) flat(low,(i,j)=>inside(i,j,s) && site.kind(i,j,s-1)===air ? 0xcfc8b8 : 0);
    // Walls, a straight stretch of one kind at a time.
    for(const top of [false,true]) for(let line=0;line<=(top?rows:columns);line++) for(let n=0,from=0,last="";n<=(top?columns:rows);n++){
      const [i,j]=top?[n,line]:[line,n], [a,b]=top?[i,j-1]:[i-1,j];
      const here=inside(i,j,s), kind=site.edge(i,j,top,s), parapet=kind===rail && site.kind(i,j,s)+site.kind(a,b,s)===deck;
      // Which side is outdoors, what the wall is, and what it is the wall of.
      const now=n<(top?columns:rows) && (here!==inside(a,b,s) || parapet) ? [here,parapet?rail:kind,site.kind(here?i:a,here?j:b,s)===solid && s>0].join() : "";
      if(now===last) continue;
      if(last){
        const [,type,plant]=last.split(","), color=plant==="true" ? metal : cream;
        const at=(m:number,y:number):[number,number,number]=>top ? [m,line,y] : [line,m,y];
        const panel=(y0:number,y1:number,tone:number)=>face(tone,false,at(from,y0),at(n,y0),at(n,y1),at(from,y1));
        if(+type===rail) panel(low,low+railing*pitch,cream);
        else{
          // Leave a real hole for a door.
          if(+type===door || +type===lock){
            if(!s) panel(-3,0,color);
            panel(low+lintel*pitch,high,color);
          }else if(+type===glass){
            // The pane is part of the wall, so that it still shows from far off.
            panel(s ? low : -3,low+sill*pitch,color);
            panel(low+sill*pitch,low+head*pitch,pane);
            panel(low+head*pitch,high,color);
          }else if(+type===port){
            panel(s ? low : -3,low+sill*pitch,color);
            panel(low+head*pitch,high,color);
          }else panel(s ? low : -3,high,color);
        }
      }
      from=n;
      last=now;
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.userData.shell=shell;
  const mesh=new T.Mesh(geometry,material);
  mesh.name=plan.label;
  mesh.userData.site=id;
  if(obstacles){
    drawnWalls(site,obstacles);
    obstacles.addSite(site);
  }
  return mesh;
}
export function buildingModel(building:Building,points:T.Vector3[],obstacles?:Obstacles,proportions:Proportions=mapped){
  if(building.plan) return drawnModel(building as Building & {plan:Blueprint},obstacles);
  return construct(building,points,obstacles,proportions).mesh!;
}
function construct({tags,id}:Building,points:T.Vector3[],obstacles:Obstacles|undefined,{cell,tall,front}:Proportions,part?:"walls"|"site",known?:{outline?:Outline}):{mesh?:T.Mesh;outline?:Outline;site?:Site}{
  const seed=Number(id), bare=!!part;
  const canopy=tags.building==="roof", church=tags.building==="church";
  const hotel=tags.building==="hotel" || !!tags.tourism;
  const hangar=tags.aeroway==="hangar";
  // Everything below is built from the footprint in whole cells, so the walls
  // outside are the walls of the rooms inside. Open canopies keep their own shape.
  const snapped=canopy ? undefined : known ? known.outline : gridOutline(points,cell);
  // The smallest shed there is room to step into is two cells each way.
  const outlined=snapped && snapped.area>=4 ? snapped : undefined;
  const ring=outlined ? outlined.edges.map(e=>{
    const {x,z}=corner(outlined,e.i,e.j);
    return new T.Vector3(x,0,z);
  }) : points.slice(0,-1);
  const outline=ring.map(p=>new T.Vector2(p.x,p.z));
  const area=T.ShapeUtils.area(outline);
  const edges=ring.map((p,index)=>{
    const q=ring[(index+1)%ring.length], u=q.clone().sub(p);
    const length=u.length();
    u.normalize();
    const n=new T.Vector3(u.z,0,-u.x).multiplyScalar(Math.sign(area));
    return {p,q,u,n,length,index};
  }).filter(e=>e.length>.001);
  // Closely spaced collision samples leave the oversized driving corridor open.
  function block({p,u,length}:typeof edges[number]) {
    if(!obstacles || canopy) return;
    const count=Math.ceil(length/1.5), at=(x:number)=>new T.Vector3(p.x+u.x*x,0,p.z+u.z*x);
    for(let i=0;i<count;i++) {
      const point=at(i*length/count);
      if(!clearOfRoads(point,.35)) continue;
      const next=at((i+1)*length/count);
      const to=clearOfRoads(next,.35) ? next : point;
      obstacles.add(point.x,point.z,.35,to.x,to.z,!!outlined);
    }
  }
  if(part==="walls") {
    edges.forEach(block);
    return {outline:outlined};
  }
  const longest=edges.reduce((a,b)=>a.length>b.length?a:b);
  const frontage=front ? edges.reduce((a,b)=>b.n.dot(front)*b.length>a.n.dot(front)*a.length?b:a) : edges.filter(e=>e.length>=Math.min(3,longest.length))
    .map(edge=>({edge,gap:roadGap(edge.p.clone().lerp(edge.q,.5))}))
    .sort((a,b)=>a.gap-b.gap)[0].edge;
  const [style,label]=use(tags,Math.abs(area),hangar);
  const hall=hangar || church || canopy;
  const surveyed=Number(tags.height)/1.8;
  // Every storey needs headroom, and stairs to it.
  let floors=hall ? 1 : Number(tags["building:levels"]) || (surveyed && !["shop","workshop"].includes(style) ? Math.max(1,Math.round(surveyed/1.95)) : hotel?2:1);
  let height=surveyed || (hangar?4:church?3.4:canopy?2.8:2*floors);
  if(!hall) floors=Math.max(1,Math.min(Math.round(floors),Math.floor(height/1.1)));
  height=Math.max(height,1.75);
  // A storey is 3 m, or 2.5 m in a house on less than 200 square metres.
  // Halls, warehouses and garages keep the height they have on the map.
  const storey=(style==="house" && Math.abs(area)*mapMetres**2<200 ? 2.5 : 3)/mapMetres;
  const regular=tall===verticalScale && !hall && style!=="workshop";
  if(regular) {
    floors=Number(tags["building:levels"]) || (surveyed && style!=="shop" ? Math.round(surveyed/storey) : hotel ? 2 : 1);
    floors=Math.max(1,Math.round(floors));
    height=floors*storey;
  }
  // Doors and windows take up whole cells too.
  const span=(size:number)=>Math.max(1,Math.round(size/cell));
  const doorWidth=span(.83), entrance:Opening|undefined=outlined && {
    edge:frontage.index,width:Math.min(doorWidth,outlined.edges[frontage.index].length),at:0,y:0,height:Math.min(1.42,height/floors-.3),storey:0,door:true};
  if(entrance) entrance.at=Math.floor((outlined!.edges[frontage.index].length-entrance.width)/2);
  const stairs=outlined && entrance && floors>1 ? placeStairs(outlined,entrance,height/floors*tall,doorWidth>1) : undefined;
  if(outlined && floors>1 && !stairs) {
    floors=1;
    height=regular ? storey : Math.min(height,2.2);
  }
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
  const positions:number[]=[],colors:number[]=[],openings:Opening[]=[];
  const shell:number[]=[];
  let detail=false;
  const tint=new T.Color(),edge=new T.Vector3(),side=new T.Vector3();
  function face(color:T.ColorRepresentation,...points:Point[]) {
    if(bare) return;
    tint.set(color);
    for(let i=2;i<points.length;i++) {
      const triangle=[points[0],points[i-1],points[i]];
      // Splitting along a grid line can leave three points in a row.
      if(edge.subVectors(triangle[1],points[0]).cross(side.subVectors(triangle[2],points[0])).lengthSq()<1e-12) continue;
      for(const p of triangle) {
        if(!detail) shell.push(positions.length/3);
        positions.push(p.x,p.y,p.z);
        colors.push(tint.r,tint.g,tint.b);
      }
    }
  }
  for(const indices of T.ShapeUtils.triangulateShape(outline,[])) {
    const tri=indices.reverse().map(i=>ring[i]);
    if(pitched) for(const side of [-1,1]) {
      const part=clip(tri,distance,side);
      if(part.some(p=>distance(p)*side>1e-6)) face(roof,...part.map(top));
    }
    else face(roof,...tri.map(top));
  }
  for(const edge of edges) {
    detail=false;
    const {p,q,u,n,length}=edge;
    const at=(x:number,y:number,d=0)=>new T.Vector3(p.x+u.x*x+n.x*d,y,p.z+u.z*x+n.z*d);
    function panel(x:number,w:number,y:number,h:number,d:number,color:T.ColorRepresentation) {
      face(color,at(x,y,d),at(x+w,y,d),at(x+w,y+h,d),at(x,y+h,d));
    }
    block(edge);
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
    // The ridge may meet the wall at its very corner.
    const line=a*b<0 && Math.min(Math.abs(a),Math.abs(b))>1e-6?[p,p.clone().lerp(q,a/(a-b)),q]:[p,q];
    // Leave a real hole for the door.
    const hole=entrance?.edge===edge.index ? [entrance.at*cell,(entrance.at+entrance.width)*cell] : undefined;
    for(let i=1;i<line.length;i++) {
      const l=line[i-1],r=line[i],tl=top(l),tr=top(r);
      const from=l.clone().sub(p).dot(u),to=r.clone().sub(p).dot(u);
      const cuts=[from,...hole?.filter(x=>x>from && x<to)??[],to];
      for(let k=1;k<cuts.length;k++) {
        const [x0,x1]=[cuts[k-1],cuts[k]];
        const eave=(x:number)=>T.MathUtils.lerp(tl.y,tr.y,(x-from)/(to-from))-.16;
        const open=!!hole && x0>hole[0]-1e-6 && x1<hole[1]+1e-6;
        if(open) face(wall,at(x0,-3),at(x1,-3),at(x1,0),at(x0,0));
        face(wall,at(x0,open?entrance!.height:-3),at(x1,open?entrance!.height:-3),at(x1,eave(x1)),at(x0,eave(x0)));
      }
      face(roof,tl.clone().setY(tl.y-.16),tr.clone().setY(tr.y-.16),tr,tl);
    }
    if(tower) {
      // Tall downtown facades remain legible in the batched skyline.
      const pitch=height/floors;
      for(let k=0;k<floors;k++) {
        const y=pitch*(k+.22),h=pitch*.58,color=[0x345468,0x46697c,0x53768a][seed%3];
        openings.push({edge:edge.index,at:0,width:Math.round(length/cell),y,height:h,storey:k,strip:true});
        const from=.12,to=Math.max(.13,length-.12);
        if(hole && !k) {
          panel(from,hole[0]-from,y,h,.045,color);
          panel(hole[1],to-hole[1],y,h,.045,color);
        } else panel(from,to-from,y,h,.045,color);
      }
      detail=true;
      for(let x=1.8;x<length;x+=1.8) if(!hole || x+.09<hole[0] || x>hole[1]) panel(x,.09,0,height,.055,wall);
      if(hole) for(const x of [hole[0]-.1,hole[1]]) panel(x,.1,0,entrance!.height+.1,.08,0x253744);
      continue;
    }
    detail=true;
    if(hole) {
      panel(0,hole[0],0,.19,.01,0x82705b);
      panel(hole[1],length-hole[1],0,.19,.01,0x82705b);
    } else panel(0,length,0,.19,.01,0x82705b);
    if(outlined) {
      const cells=Math.round(length/cell), pitch=height/floors;
      const width=Math.min(span(church?.55:1.16),cells-2);
      const bays=Math.max(1,Math.floor(cells/Math.max(width+1,span(hotel?2.2:2.6))));
      for(let floor=0;floor<floors;floor++) for(let j=0;j<bays;j++) {
        if(width<1 || hangar) break;
        const slot:Opening={edge:edge.index,width,at:Math.round((j+.5)*cells/bays-width/2),storey:floor,
          y:floor*pitch+Math.min(.54,pitch*.27),height:Math.min(church?1.65:.86,pitch*.5)};
        // Keep clear of the door and its frame.
        if(hole && !floor && slot.at<=entrance!.at+entrance!.width && slot.at+width>=entrance!.at) continue;
        openings.push(slot);
        const x=slot.at*cell,w=width*cell,{y,height:h}=slot;
        panel(x,w,y,h,.025,trim);
        panel(x+.06,w-.12,y+.06,h-.12,.04,0x244557);
        panel(x+.06,w-.12,y+h*.56,h*.36,.05,0x628497);
        panel(x+w/2-.02,.04,y,h,.06,trim);
      }
      if(hole) {
        const [x0,x1]=hole,h=entrance!.height;
        for(const x of [x0-.07,x1]) panel(x,.07,0,h+.07,.04,trim);
        panel(x0,x1-x0,h,.07,.04,trim);
        face(0x974535,at(x0-.2,h+.14),at(x1+.2,h+.14),at(x1+.2,h,.48),at(x0-.2,h,.48));
      }
      continue;
    }
    // Too small to walk into.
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
  const design:Design|undefined=outlined && entrance ? {style,label:tags.name || label,storeys:floors,pitch:height/floors,openings:[entrance,...openings],stairs} : undefined;
  if(bare) return {site:design && new Site(id,outlined!,design,tall)};
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.userData.shell=shell;
  const mesh=new T.Mesh(geometry,material);
  mesh.name=tags.name || id;
  if(design) {
    mesh.userData.site=id;
    built.set(mesh,{outline:outlined!,design});
    obstacles?.addSite(new Site(id,outlined!,design,tall));
  }
  return {mesh};
}

export function townBuildings(obstacles:Obstacles) {
  const group=new T.Group();
  blocks.forEach((_,i)=>group.add(model(i,obstacles)));
  return group;
}
