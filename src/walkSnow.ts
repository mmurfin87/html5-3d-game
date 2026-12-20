import {sectionCount} from "./solarGeometry.ts";
import {frontStairs,rearStairs,wheelStops} from "./exterior.ts";
import {balance,transfer,weatherColumns,type RoofGrid} from "./roofSnow.ts";
import type {Deposit} from "./snow.ts";
import type {Landing} from "./staircase.ts";

// Each tile has eight columns across. Flights use one row per physical
// tread, ordered from bottom to top. Flat tiles share edges within a zone.
export const n=8;
type Layer="deck"|"wheel"|"rear"|"top"|"front"|"lift";
export type Tile=Landing & {
  offset:number; layer:Layer; rows:number; dx:number; dz:number;
  high:number; size:number; trim:number;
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
}
const landings=zone("Stair landings");
add(landings,"lift",-2,-2,-11);
add(landings,"front",-1,0,-11);
for(const {deck,x,z} of rearStairs.landings.slice(1))
  add(landings,deck===3?"top":"rear",deck,x,z);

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
    if(s.lower ? c===0 || c===n-1 :
       t.layer==="wheel" ? c===0 || c===n-1 :
       Math.abs(t.x)===5 ? c===(t.x<0?0:n-1) :
       s===rear ? r===n-1 :
       s===patio ? (c===n-1 && t.x===4) || (r===0 && !prev) :
       c===0 || c===n-1) s.outlets.push(i);
  }
}
const grid=(d:Deposit,s:Zone):RoofGrid=>d.grid??={
  depth:Array(s.count).fill(d.depth),mass:Array(s.count).fill(d.mass),revision:0
};
export function walkStep(s:Zone,snow:Deposit[],added:number,density:number,melt:number,scour:number) {
  const d=snow[s.index];
  if(!d.mass && !added) return;
  const g=grid(d,s);
  weatherColumns(g,d,added,density,melt,scour);
  const limit=1.8/n*(.72+.5*Math.min(1,Math.max(0,(d.temperature+8)/8)));
  for(let j=0;j<s.count;j++){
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

const bound=(v:number,max:number)=>Math.max(0,Math.min(max-1,v));
export function localSnow(snow:Deposit[],p:Landing,distance=0,moveX=0,moveZ=0) {
  const entry=at.get(key(p.deck,Math.round(p.x),Math.round(p.z)));
  if(!entry) return p.deck===-2 ? snow.at(-1)!.depth : 0;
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
