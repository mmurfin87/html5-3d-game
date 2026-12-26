import type {Extent} from "./extent.ts";
import type {Site} from "./site.ts";
import { corner, type Outline } from "./outline.ts";
import { Matrix4, Vector3 } from "three";

// Capsules around a vehicle against round footprints. The same footprints
// are registered when the matching scenery is built. Every query is given the
// vehicle's extent, so any number of vehicles can share the obstacles.
type Item={x:number;z:number;radius:number;toX:number;toZ:number;wall:boolean};
type Yard={x:number;z:number;reach:number;parts:Item[]};
// The edge of a footprint, corner to corner all the way round.
const yards=new WeakMap<Outline,Yard>();
function yardOf(outline:Outline){
  let yard=yards.get(outline);
  if(yard) return yard;
  const ring=outline.edges.map(e=>corner(outline,e.i,e.j));
  const x=ring.reduce((sum,p)=>sum+p.x,0)/ring.length, z=ring.reduce((sum,p)=>sum+p.z,0)/ring.length;
  yards.set(outline,yard={x,z,reach:Math.max(...ring.map(p=>Math.hypot(p.x-x,p.z-z))),
    parts:ring.map((p,k)=>({x:p.x,z:p.z,radius:.05,toX:ring[(k+1)%ring.length].x,toZ:ring[(k+1)%ring.length].z,wall:true}))});
  return yard;
}
export class Obstacles {
  // Walls only matter to vehicles. On foot, the building's own plan decides.
  private items: Item[]=[];
  private sites:Site[]=[];
  private lots=new Map<string,Site[]>();
  // Buildings nobody has been near yet. What one is to walk into takes a while to
  // work out, and most are only ever driven past.
  private plots=new Map<string,(()=>void)[]>();
  // Buildings along the endless highway, which are different every time.
  roadside?:(x:number,z:number)=>readonly {site:Site;walls:readonly {x:number;z:number;radius:number}[]}[];
  private period:number;
  private cells=new Map<string,typeof this.items>();
  // The outside of each building to walk into, for whoever goes round all of it. Its
  // walls leave out what stands over a road, which a vehicle drives through. See `solids`.
  private yards=new Map<string,Yard[]>();
  private spans:{x:number;z:number;cos:number;sin:number;half:number;base:number;top:number}[]=[];
  // The spans within a couple of units of each cell, filed when first asked for.
  private spanCells?:Map<string,typeof this.spans>;
  clearSpans(){this.spans.length=0;this.spanCells=undefined;}
  private spansNear(key:string){
    if(!this.spanCells){
      this.spanCells=new Map();
      for(const s of this.spans){
        const reach=s.half+2.47;
        for(let x=Math.floor((s.x-reach)/48);x<=Math.floor((s.x+reach)/48);x++)
          for(let z=Math.floor((s.z-reach)/48);z<=Math.floor((s.z+reach)/48);z++){
            const there=this.spanCells.get(x+","+z);
            if(there) there.push(s); else this.spanCells.set(x+","+z,[s]);
          }
      }
    }
    return this.spanCells.get(key);
  }
  span(x:number,z:number,angle:number,half:number,base:number,top:number){
    this.spans.push({x,z,cos:Math.cos(angle),sin:Math.sin(angle),half,base,top});
    this.spanCells=undefined;
  }
  // The capsules for the body and any trailer, swung by the bend at the pin.
  private sections(e:Extent,x:number,z:number,heading:number,bend:number){
    const t=e.trailer;
    if(!t) return [{x,z,heading,reach:e.reach}];
    const theta=heading-bend;
    return [
      {x:x-t.offset*Math.sin(heading),z:z+t.offset*Math.cos(heading),heading,reach:e.reach},
      {x:x-t.pin*Math.sin(heading)-t.middle*Math.sin(theta),z:z+t.pin*Math.cos(heading)+t.middle*Math.cos(theta),
        heading:theta,reach:t.reach}
    ];
  }
  // The lowest free height over any part of a vehicle at this pose.
  clearance(e:Extent,x:number,z:number,heading:number,floor:number,bend=0){
    return Math.min(...this.sections(e,x,z,heading,bend).map(s=>this.headroom(s.x,s.z,s.heading,floor,s.reach,e.radius)));
  }
  private headroom(x:number,z:number,heading:number,floor:number,reach:number,radius:number){
    let free=Infinity;
    const dx=Math.sin(heading), dz=-Math.cos(heading);

    const steps=Math.ceil(reach*2);
    for(const s of this.spans){
      if(s.top-floor<1.2 || Math.abs(x-s.x)>24 || Math.abs(z-s.z)>24) continue;
      for(let sample=0;sample<=steps;sample++){
        const i=reach*(2*sample/steps-1);
        const a=x+i*dx-s.x,b=z+i*dz-s.z;
        const u=Math.max(0,Math.abs(a*s.cos-b*s.sin)-s.half);
        const v=Math.max(0,Math.abs(a*s.sin+b*s.cos)-.8);
        if(u*u+v*v<radius**2) free=Math.min(free,Math.max(0,s.base-floor));
      }
    }
    return free;
  }
  constructor(period=0) {this.period=period;}
  // Vehicles only meet the footprint. For someone on foot, it continues to
  // toX, toZ so that nobody slips between two samples of one wall.
  add(x:number,z:number,radius:number,toX=x,toZ=z,wall=false) {
    const item={x,z,radius,toX,toZ,wall};
    this.items.push(item);
    // The articulated rig tests both tractor and trailer every tick.
    if(!this.period){
      const margin=radius+16;
      for(let u=Math.floor((x-margin)/48);u<=Math.floor((x+margin)/48);u++)
        for(let v=Math.floor((z-margin)/48);v<=Math.floor((z+margin)/48);v++){
          const key=u+","+v;
          if(!this.cells.has(key)) this.cells.set(key,[]);
          this.cells.get(key)!.push(item);
        }
    }
  }
  // Wherever someone could be standing and find this building near them.
  private file<V>(lists:Map<string,V[]>,{x,z}:{x:number;z:number},reach:number,entry:V){
    const margin=reach+2;
    for(let u=Math.floor((x-margin)/48);u<=Math.floor((x+margin)/48);u++)
      for(let v=Math.floor((z-margin)/48);v<=Math.floor((z+margin)/48);v++){
        const key=u+","+v;
        if(!lists.has(key)) lists.set(key,[]);
        lists.get(key)!.push(entry);
      }
  }
  // A building that has been added, by the id it came with.
  site(id:string){ return this.sites.find(s=>s.id===id); }
  addSite(site:Site,fenced=false){
    this.sites.push(site);
    this.file(this.lots,site.center,site.reach,site);
    if(!fenced) this.fence(site.outline);
  }
  private fence(outline:Outline){
    const yard=yardOf(outline);
    this.file(this.yards,yard,yard.reach,yard);
  }
  // A building with this footprint, to be worked out once someone on foot is near.
  // `site` is asked for it once at most.
  deferSite({center,reach}:{center:{x:number;z:number};reach:number},site:()=>Site|undefined,outline?:Outline){
    let asked=false;
    if(outline) this.fence(outline);
    this.file(this.plots,center,reach,()=>{
      if(asked) return;
      asked=true;
      const found=site();
      if(found) this.addSite(found,!!outline);
    });
  }
  // Buildings to walk into within a couple of units of here.
  sitesNear(x:number,z:number,margin=2):Site[]{
    const key=Math.floor(x/48)+","+Math.floor(z/48), plots=this.plots.get(key);
    if(plots){
      this.plots.delete(key);
      for(const plot of plots) plot();
    }
    const fixed=this.lots.get(key)?.filter(s=>s.near(x,z,margin))??[];
    return this.roadside ? [...fixed,...this.roadside(x,z).map(b=>b.site).filter(s=>s.near(x,z,margin))] : fixed;
  }
  // Bridge spans use a separate index and survive scenery window changes.
  replaceFootprints(groups:Iterable<Obstacles>){
    this.items=[];
    this.cells.clear();
    this.sites=[];
    this.lots.clear();
    this.plots.clear();
    this.yards.clear();
    for(const group of groups) this.include(group);
  }
  // Add what another set holds, such as one building.
  include(group:Obstacles){
    for(const p of group.items) this.add(p.x,p.z,p.radius,p.toX,p.toZ,p.wall);
    for(const site of group.sites) this.addSite(site);
  }
  // Everything solid to a crowd on the ground within `reach` of here: each building
  // as one thing, however many walls it has, and each piece of scenery by itself.
  solids(x:number,z:number,reach:number){
    const found=new Set<Item[]>(), alone=new Set<Item>(), out:Item[][]=[];
    for(let u=Math.floor((x-reach)/48);u<=Math.floor((x+reach)/48);u++)
      for(let v=Math.floor((z-reach)/48);v<=Math.floor((z+reach)/48);v++){
        for(const yard of this.yards.get(u+","+v)??[])
          if(!found.has(yard.parts) && Math.hypot(yard.x-x,yard.z-z)<reach+yard.reach) found.add(yard.parts);
        if(!this.period) for(const item of this.cells.get(u+","+v)??[]) if(!item.wall) alone.add(item);
      }
    out.push(...found);
    // Along the endless highway the same scenery comes round again.
    for(const item of this.period ? this.items : alone){
      if(item.wall) continue;
      const by=this.period ? this.period*Math.round((z-item.z)/this.period) : 0;
      if(Math.hypot(item.x-x,item.z+by-z)<reach+item.radius+Math.hypot(item.toX-item.x,item.toZ-item.z))
        out.push([{...item,z:item.z+by,toZ:item.toZ+by}]);
    }
    for(const {site} of this.roadside?.(x,z)??[]){
      const yard=yardOf(site.outline);
      if(Math.hypot(yard.x-x,yard.z-z)<reach+yard.reach) out.push(yard.parts);
    }
    return out;
  }
  // The original scenery comes first, so later copies are never copied again.
  repeat(matrix:Matrix4,{size,sites}:{size:number;sites:number},copy:number) {
    for(const site of this.sites.slice(0,sites)) this.addSite(site.moved(site.id+"@"+copy,({x,z})=>new Vector3(x,0,z).applyMatrix4(matrix)));
    for(let i=0;i<size;i++) {
      const {x,z,radius,toX,toZ,wall}=this.items[i];
      const p=new Vector3(x,0,z).applyMatrix4(matrix);
      const to=new Vector3(toX,0,toZ).applyMatrix4(matrix);
      this.add(p.x,p.z,radius,to.x,to.z,wall);
    }
  }
  get size() {return this.items.length;}
  get count() {return {size:this.items.length,sites:this.sites.length};}
  // Whether someone on foot at this height would be standing in something.
  stops(x:number,z:number,radius:number,floor=0) {
    return this.fixtures(x,z,radius,floor) || (floor<.5 && this.sitesNear(x,z).some(s=>s.stops(x,z,radius/s.outline.cell)));
  }
  // The same, leaving out buildings that people can walk into.
  fixtures(x:number,z:number,radius:number,floor=0) {
    const key=Math.floor(x/48)+","+Math.floor(z/48);
    const nearby=this.period ? this.items : this.cells.get(key) ?? [];
    for(const item of nearby) {
      if(item.wall) continue;
      const a=x-item.x,u=item.toX-item.x,v=item.toZ-item.z;
      let b=z-item.z;
      if(this.period) b-=this.period*Math.round(b/this.period);
      const t=Math.max(0,Math.min(1,(a*u+b*v)/(u*u+v*v || 1)));
      const p=a-t*u,q=b-t*v,reach=item.radius+radius;
      if(p*p+q*q<reach*reach) return true;
    }
    // Every zombie asks this as it moves, and nearly every span is far away.
    const spans=radius>2 ? this.spans : this.spansNear(key);
    if(!spans) return false;
    for(const s of spans) {
      if(s.base-floor>.3 || s.top-floor<.3) continue;
      const a=x-s.x,b=z-s.z,reach=s.half+.47+radius;
      if(a*a+b*b>reach*reach) continue;
      const along=Math.max(0,Math.abs(a*s.cos-b*s.sin)-s.half),across=Math.max(0,Math.abs(a*s.sin+b*s.cos)-.47);
      if(along*along+across*across<radius*radius) return true;
    }
    return false;
  }
  blocked(e:Extent,x:number,z:number,heading:number,bend=0) {
    return this.sections(e,x,z,heading,bend).some(s=>this.hits(s.x,s.z,s.heading,s.reach,e.radius));
  }
  private hits(x:number,z:number,heading:number,extent:number,radius:number){
    const dx=Math.sin(heading), dz=-Math.cos(heading);

    const nearby=this.period || extent+radius>16 ? this.items :
      this.cells.get(Math.floor(x/48)+","+Math.floor(z/48)) ?? [];
    const touches=(item:{x:number;z:number;radius:number},period:number)=>{
      const reach=radius+item.radius;
      const a=item.x-x;
      if(Math.abs(a)>reach+extent) return false;
      let b=item.z-z;
      if(period) b-=period*Math.round(b/period);
      if(Math.abs(b)>reach+extent) return false;
      const t=Math.max(-extent,Math.min(extent,a*dx+b*dz));
      return (a-t*dx)**2+(b-t*dz)**2<reach*reach;
    };
    for(const item of nearby) if(touches(item,this.period)) return true;
    for(const {site,walls} of this.roadside?.(x,z)??[])
      if(site.near(x,z,extent+radius+1) && walls.some(wall=>touches(wall,0))) return true;
    return false;
  }
}

// Reloading an off-road save must reproduce the same nearby obstacles.
export function sceneryRandom() {
  let seed=94371;
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
