import {groundDepth,shovelGround} from "./groundTracks.ts";
import type {CabDoors} from "./doors.ts";
import {sectionCount} from "./solarGeometry.ts";
import {frontStairs,rearStairs,wheelStops} from "./exterior.ts";
import {balance,transfer,scoop,shovelFloor,weatherSurface,type RoofGrid} from "./roofSnow.ts";
import type {Deposit} from "./snow.ts";
import type {Landing} from "./staircase.ts";

// Each tile has eight columns across. Flights use one row per physical
// tread, ordered from bottom to top. Flat tiles share edges within a zone.
export const n=8;
type Layer="deck"|"wheel"|"rear"|"top"|"front"|"lift";
export type Tile=Landing & {
  offset:number; layer:Layer; rows:number; dx:number; dz:number;
  high:number; size:number; trim:number; inward?:{x:number;z:number;side:number};
};
type Zone={
  name:string; tiles:Tile[]; count:number; left:number[]; prev:number[];
  outlets:number[]; lower?:Tile; index:number;
};
export const zones:Zone[]=[];
const at=new Map<number,{zone:Zone;tile:Tile}>();
// Coordinates occupy fewer than 32 cells on each axis. Third-deck
// elevations keep the rear switchback distinct from the walk underneath.
const key=(deck:number,x:number,z:number)=>Math.round(3*deck)*1024+x*32+z;

// Save order follows two banks of glass and solar sections, then the roof.
const firstWalk=2*(10+sectionCount)+1;
function zone(name:string):Zone {
  const z:Zone={name,tiles:[],count:0,left:[],prev:[],outlets:[],index:firstWalk+zones.length};
  zones.push(z);
  return z;
}
function add(s:Zone,layer:Layer,deck:number,x:number,z:number,trim=.025,
             rows=n,dx=0,dz=0,high=deck,size=1) {
  const t={layer,deck,x,z,trim,rows,dx,dz,high,size,offset:s.count};
  s.count+=n*rows;
  s.tiles.push(t);
  at.set(key(deck,x,z),{zone:s,tile:t});
  return t;
}
const patio=zone("Patio"),rear=zone("Rear gangway");
for(let z=-9;z<=-8;z++) for(let x=1;x<=4;x++) add(patio,"deck",0,x,z,.016);
for(let x=2;x<=4;x++) add(patio,"deck",0,x,-10,.012);
add(patio,"front",0,3,-11);
add(patio,"front",0,2,-11);
for(let x=-4;x<=4;x++) add(rear,"rear",2,x,8);
for(const wheel of [false,true]) for(const side of [-1,1]){
  const s=zone((side<0?"Port":"Starboard")+(wheel?" wheel deck":" catwalk"));
  for(let z=side<0 && !wheel ? -8 : -7;z<=7;z++)
    add(s,wheel?"wheel":"deck",wheel?-1:0,side*(wheel?7:5),z,
      wheel ? .028 : wheelStops.includes(z) ? .071 : .025);
  // The port walkway turns inward for one more tile before the cab door.
  if(!wheel && side<0) add(s,"deck",0,-4,-8,.025);
  // Append the patio connection so existing starboard tracks keep their offsets.
  if(!wheel && side>0) add(s,"deck",0,5,-8,.025);
}
const landings=zone("Stair landings");
add(landings,"lift",-2,-2,-11);
add(landings,"front",-1,0,-11);
for(const {deck,x,z} of rearStairs.landings.slice(1))
  add(landings,deck===3?"top":"rear",deck,x,z);

// The last tile before the Engineering door is outside the hull.
add(landings,"front",-1,0,-10);

function flight(name:string,layer:Layer,start:Landing,end:Landing,rows:number,size:number,trim:number) {
  const s=zone(name),dx=(end.x-start.x)/2,dz=(end.z-start.z)/2;
  s.lower=at.get(key(start.deck,start.x,start.z))!.tile;
  const tile=add(s,layer,start.deck,start.x+dx,start.z+dz,trim,rows,dx,dz,end.deck,size);
  at.set(key(end.deck,tile.x,tile.z),{zone:s,tile});
}
frontStairs.flights.forEach(({start,end},i)=>flight("Front flight "+(i+1),i?"front":"lift",start,end,11,.91,.022));
rearStairs.flights.forEach(({start,end},i)=>flight("Rear flight "+(i+1),i===2?"top":"rear",start,end,8,.91,.006));
for(const side of [-1,1]) for(const z of wheelStops)
  flight((side<0?"Port":"Starboard")+" wheel stairs "+(z<0?"fore":"aft"),"wheel",
    {deck:-1,x:side*7,z},{deck:0,x:side*5,z},8,.82,.038);

// Keep the original centre tiles first for older saves.
// Local u runs across the aperture and v increases into the room.
export const drifts=zone("Doorway drifts");
function opening(deck:number,x:number,z:number,dx:number,dz:number,door:string) {
  const {zone:s,tile}=at.get(key(deck,x,z))!;
  const inside:Tile=add(drifts,tile.layer,deck,x+dx,z+dz,.025);
  inside.inward={x:dx,z:dz,side:0};
  const lanes=Array.from({length:n},(_,u)=>{
    const line=[];
    for(let v=-n;v<n;v++){
      const t=v<0 ? tile : inside;
      const k=(v+n)%n;
      const along=dx+dz>0 ? k : n-1-k;
      line.push(t.offset+(dx ? u*n+along : along*n+u));
    }
    return line;
  });
  return {s,door,lanes,inside,dx,dz,wings:[] as Tile[]};
}
const openings=[
  opening(0,-4,-8,1,0,"Port"),opening(0,1,-8,-1,0,"Patio"),
  opening(0,3,-8,0,1,"Main patio"),opening(-1,0,-10,0,1,"Engineering"),opening(2,0,8,0,-1,"Greenhouse"),
  ...[-1,1].flatMap(side=>[-5,0,5].map((z,i)=>opening(0,5*side,z,-side,0,(side<0?"Port ":"Starboard ")+["fore","mid","aft"][i])))
];

export const originalDriftCount=drifts.count;
for(const {inside,dx,dz,wings} of openings){
  for(const side of [-1,1]){
    const x=inside.x+side*Math.abs(dz),z=inside.z+side*Math.abs(dx);
    const t:Tile=add(drifts,inside.layer,inside.deck,x,z,.025);
    t.inward={x:dx,z:dz,side};
    wings.push(t);
  }
}

export function spillDoors(snow:Deposit[],doors:CabDoors) {
  const dest=snow[drifts.index];
  for(const {s,door,lanes,wings,dx,dz} of openings){
    // Keep the sealed doorway's drift slots at their original save offsets.
    const open=doors.leaves.find(d=>d.name===door)?.open;
    const src=snow[s.index];
    if(!open || !src.mass) continue;
    const outside=grid(src,s);
    let mass=0, depth=0;
    const limit=.225*(.72+.5*Math.min(1,Math.max(0,(src.temperature+8)/8)));
    for(let u=n-Math.round(open*n);u<n;u++){
      const lane=lanes[u],a=lane[n-1],b=lane[n];
      // The door retracts toward the negative side. Only exposed lanes
      // exchange snow. Several short sweeps form a ramp in a single update.
      for(let pass=0;pass<4;pass++){
        const h=outside.depth[a], inside=dest.grid?.depth[b] ?? 0;
        const amount=(h-inside-Math.min(limit,h*.5))*.5;
        if(amount<=0) break;
        const m=outside.mass[a]*(amount/h);
        const g=grid(dest,drifts);
        outside.depth[a]-=amount;
        outside.mass[a]-=m;
        g.depth[b]+=amount;
        g.mass[b]+=m;
        mass+=m;
        depth+=amount;
        for(let j=1;j<n;j++){
          balance(g,lane[n+j-1],lane[n+j],limit);
          balance(outside,lane[n-j],lane[n-j-1],limit);
        }
      }
    }
    if(!mass) continue;
    // Only the centre tile admits snow. Fan it out along the inside
    // of the wall without letting adjacent exterior cells bypass a door.
    const bank=dest.grid!;
    for(let side=0;side<2;side++){
      const lane=lanes[side ? n-1 : 0];
      for(let v=0;v<n;v++){
        let from=lane[n+v];
        const row=dx+dz>0 ? v : n-1-v;
        for(let u=0;u<n;u++){
          const lateral=side ? u : n-1-u;
          const to=wings[side].offset+(dx ? lateral*n+row : row*n+lateral);
          if(bank.depth[from]-bank.depth[to]<=limit*.6) break;
          balance(bank,from,to,limit*.6);
          from=to;
        }
      }
    }
    src.mass-=mass/s.count;
    src.depth-=depth/s.count;
    dest.mass+=mass/drifts.count;
    dest.depth+=depth/drifts.count;
    outside.revision++;
    dest.grid!.revision++;
  }
}

function adjacent(s:Zone,t:Tile,x:number,z:number) {
  const other=at.get(key(t.deck,t.x+x,t.z+z));
  return other?.zone===s ? other.tile : undefined;
}
for(const s of zones) for(const t of s.tiles){
  const left=adjacent(s,t,-1,0), prev=adjacent(s,t,0,-1);
  for(let r=0;r<t.rows;r++) for(let c=0;c<n;c++){
    const i=t.offset+r*n+c;
    s.left[i]=c ? i-1 : left ? left.offset+r*n+n-1 : -1;
    s.prev[i]=r ? i-n : prev ? prev.offset+n*(n-1)+c : -1;
    // Hull walls retain banks. Excess at exposed rails falls off the truck.
    if(s===drifts) continue;
    if(s.lower ? c===0 || c===n-1 :
       t.layer==="lift" ? c===0 || c===n-1 || r===0 || r===n-1 :
       t.layer==="wheel" ? c===0 || c===n-1 :
       t.x===-4 && t.z===-8 ? r===0 :
       t.x===5 && t.z===-8 ? r===0 || c===n-1 :
       Math.abs(t.x)===5 ? c===(t.x<0?0:n-1) :
       s===rear ? r===n-1 :
       s===patio ? (c===n-1 && t.x===4 && t.z!==-8) || (r===0 && !prev) :
       c===0 || c===n-1) s.outlets.push(i);
  }
}
const grid=(d:Deposit,s:Zone):RoofGrid=>d.grid??={
  depth:Array(s.count).fill(d.depth),mass:Array(s.count).fill(d.mass),revision:0
};
export function walkStep(s:Zone,snow:Deposit[],added:number,density:number,melt:number,scour:number,settle?:number) {
  const d=snow[s.index];
  if(!d.mass && !added) return;
  const range=weatherSurface(d,s.count,added,density,melt,scour,settle);
  const g=d.grid!;
  const limit=1.8/n*(.72+.5*Math.min(1,Math.max(0,(d.temperature+8)/8)));
  if(range>limit) for(let j=0;j<s.count;j++){
    const i=g.revision%2 ? s.count-1-j : j;
    if(s.left[i]>=0) balance(g,i,s.left[i],limit);
    if(!s.lower && s.prev[i]>=0) balance(g,i,s.prev[i],limit);
  }
  if(s.lower){
    const t=s.tiles[0], lower=s.lower;
    const target=at.get(key(lower.deck,lower.x,lower.z))!.zone;
    const dest=snow[target.index];
    // Snow caught by a tread remains there until it exceeds the lip.
    for(let i=s.count-1;i>=0;i--){
      const h=g.depth[i],amount=Math.max(0,h-limit*.85)*.45;
      if(!amount) continue;
      if(i>=n) transfer(g,i,i-n,amount);
      else {
        const m=g.mass[i]*amount/h;
        const ratio=t.size*n/t.rows;
        const k=lower.offset+(t.dx ? i*n+(t.dx>0?n-1:0) : i+(t.dz>0?n*(n-1):0));
        const receiving=grid(dest,target);
        g.mass[i]-=m;
        g.depth[i]-=amount;
        receiving.depth[k]+=amount*ratio;
        receiving.mass[k]+=m*ratio;
        dest.mass+=m*ratio/target.count;
        dest.depth+=amount*ratio/target.count;
        receiving.revision++;
      }
    }
  }
  for(const i of s.outlets){
    const cap=limit*.75;
    if(g.depth[i]>cap) {
      g.mass[i]*=cap/g.depth[i];
      g.depth[i]=cap;
    }
  }
  let m=0,h=0;
  for(let i=0;i<s.count;i++){m+=g.mass[i];h+=g.depth[i];}
  d.mass=m/s.count;
  d.depth=h/s.count;
  g.revision++;
  if(!m) delete d.grid;
}

// Clear one floor tile, or all treads of one flight.
export function shovelWalk(snow:Deposit[],p:Landing,amount:number) {
  const entry=at.get(key(p.deck,Math.round(p.x),Math.round(p.z)));
  if(!entry) return p.deck===-2 && shovelGround(snow.at(-1)!,p.x,p.z,amount);
  const {zone:s,tile:t}=entry,d=snow[s.index];
  if(!d.grid && d.depth<=shovelFloor) return false;
  return scoop(d,grid(d,s),Array.from({length:n*t.rows},(_,i)=>t.offset+i),amount);
}

const bound=(v:number,max:number)=>Math.max(0,Math.min(max-1,v));
export function localSnow(snow:Deposit[],p:Landing,distance=0,moveX=0,moveZ=0) {
  const entry=at.get(key(p.deck,Math.round(p.x),Math.round(p.z)));
  if(!entry) return p.deck===-2 ? groundDepth(snow.at(-1)!,p.x,p.z) : 0;
  const {zone:s,tile:t}=entry,d=snow[s.index];
  if(!d.grid && (!distance || !d.mass)) return d.depth;
  const g=grid(d,s),x=p.x-t.x,z=p.z-t.z;
  const a=bound(((t.dx ? z : x)/t.size+.5)*n-.5,n);
  const b=bound(((s.lower ? x*t.dx+z*t.dz : z)+.5)*t.rows-.5,t.rows);
  if(distance && d.mass){
    const across=!!s.lower || Math.abs(moveZ)>=Math.abs(moveX);
    for(let r=Math.max(0,Math.floor(b)-2);r<=Math.min(t.rows-1,b+2);r++)
      for(let c=Math.max(0,Math.floor(a)-2);c<=Math.min(n-1,a+2);c++){
        const weight=1-(((c-a)*t.size/n)**2+((r-b)/t.rows)**2)/(.34/1.8)**2;
        const i=t.offset+r*n+c;
        if(weight<=0 || !g.mass[i]) continue;
        const fraction=weight*Math.min(.85,distance*3);
        const compression=Math.max(0,g.depth[i]-g.mass[i]/380)*fraction;
        g.depth[i]-=compression;
        d.depth-=compression/s.count;
        const j=t.offset+(across ? r*n+bound(c+(c<a?-2:2),n) : c+n*bound(r+(r<b?-2:2),n));
        const amount=Math.max(0,g.depth[i]-.025)*fraction*.65;
        if(i!==j && amount) transfer(g,i,j,amount);
      }
    g.revision++;
  }
  const col=Math.floor(a),row=Math.floor(b),i=t.offset+row*n+col;
  const right=col<n-1?1:0,down=row<t.rows-1?n:0;
  const h=g.depth;
  return (h[i]*(1-a+col)+h[i+right]*(a-col))*(1-b+row)+
    (h[i+down]*(1-a+col)+h[i+down+right]*(a-col))*(b-row);
}
