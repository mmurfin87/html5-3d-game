import type { Deposit } from "./snow.ts";

// Flatten 15 linked cells so longitudinal neighbours cross seams directly.
// Transverse edges empty onto the glass. The end stops retain snow.
export const width=12, rows=15*width, samples=width*rows;
const dx=1.62/width, dz=1.8/width;
export type RoofGrid={mass:number[]; depth:number[]; revision:number};
export const glassCols=12,glassRows=4;
export function gridFor(d:Deposit,count=samples):RoofGrid {
  return d.grid ??= {
    mass:Array(count).fill(d.mass), depth:Array(count).fill(d.depth), revision:0
  };
}
const col=(x:number)=>Math.max(0,Math.min(width-1,(x/.9+.5)*width-.5));
const row=(z:number)=>Math.max(0,Math.min(rows-1,(z+7.5)*width-.5));

export function roofDepth(d:Deposit,x:number,z:number) {
  if(!d.grid) return d.depth;
  const a=col(x), b=row(z), left=Math.floor(a), top=Math.floor(b);
  const depth=d.grid.depth;
  function across(r:number) {
    const i=r*width+left;
    return depth[i]+(depth[Math.min(i+1,r*width+width-1)]-depth[i])*(a-left);
  }
  return across(top)*(1-b+top)+across(Math.min(rows-1,top+1))*(b-top);
}

export function transfer(g:RoofGrid,from:number,to:number,amount:number) {
  const mass=g.mass[from]*(amount/g.depth[from]);
  g.depth[from]-=amount;
  g.mass[from]-=mass;
  g.depth[to]+=amount;
  g.mass[to]+=mass;
}

export function balance(g:RoofGrid,i:number,j:number,limit:number) {
  const excess=Math.abs(g.depth[i]-g.depth[j])-limit;
  if(excess<=0) return;
  if(g.depth[i]>g.depth[j]) transfer(g,i,j,excess*.5);
  else transfer(g,j,i,excess*.5);
}

// Shoveling stops at a packed layer that is easy to walk over.
export const shovelFloor=.25;
// Lift columns down to the floor. The removed snow is thrown clear of the
// vehicle. Mass leaves with depth so the remaining pack keeps its density.
export function scoop(d:Deposit,g:RoofGrid,columns:Iterable<number>,amount:number) {
  let removed=false;
  for(const i of columns){
    const lift=Math.min(amount,g.depth[i]-shovelFloor);
    if(lift<=1e-9) continue;
    const mass=g.mass[i]*lift/g.depth[i];
    g.depth[i]-=lift;
    g.mass[i]-=mass;
    d.depth-=lift/g.depth.length;
    d.mass-=mass/g.depth.length;
    removed=true;
  }
  if(removed) g.revision++;
  return removed;
}
export function shovelRoof(d:Deposit,z:number,amount:number) {
  if(!d.grid && d.depth<=shovelFloor) return false;
  // Clear two extra rows at each end. Footing blends across cell edges.
  const start=Math.round(z+7)*width;
  const columns:number[]=[];
  for(let r=Math.max(0,start-2);r<Math.min(rows,start+width+2);r++)
    for(let c=0;c<width;c++) columns.push(r*width+c);
  return scoop(d,gridFor(d),columns,amount);
}

const paneFraction=dx*dz/(4.68*1.5*1.8**2);
function spill(g:RoofGrid,i:number,pane:Deposit,limit:number) {
  if(g.depth[i]<=limit) return;
  const excess=g.depth[i]-limit;
  const mass=g.mass[i]*(excess/g.depth[i]);
  const grid=gridFor(pane,glassCols*glassRows);
  const row=Math.floor((Math.floor(i/width)%18)*glassRows/18);
  grid.mass[row*glassCols]+=mass*paneFraction*grid.mass.length;
  grid.depth[row*glassCols]+=excess*paneFraction*grid.depth.length;
  grid.revision++;
  pane.mass+=mass*paneFraction;
  pane.depth+=excess*paneFraction;
  g.depth[i]=limit;
  g.mass[i]-=mass;
}

// One bounded relaxation pass per snow update. Alternate sweep directions
// so the solver doesn't systematically favour one end of the gangway.
export function roofStep(d:Deposit,snow:Deposit[],panes:number[],added:number,density:number,melt:number,scour:number,settle?:number) {
  if(!d.mass && !added) return;
  const slope=.72+.5*Math.min(1,Math.max(0,(d.temperature+8)/8));
  const range=weatherSurface(d,samples,added,density,melt,scour,settle);
  const g=d.grid!;
  if(range>slope*Math.min(dx,dz)) for(let j=0;j<samples;j++){
    const i=g.revision%2 ? samples-1-j : j;
    if(i%width) balance(g,i,i-1,slope*dx);
    if(i>=width) balance(g,i,i-width,slope*dz);
  }
  for(let r=0;r<rows;r++){
    const pane=Math.floor(r/18);
    spill(g,r*width,snow[panes[pane]],slope*dx*.5);
    spill(g,r*width+width-1,snow[panes[10+pane]],slope*dx*.5);
  }
  let mass=0, depth=0;
  for(let i=0;i<samples;i++){
    mass+=g.mass[i];
    depth+=g.depth[i];
  }
  d.mass=mass/samples;
  d.depth=depth/samples;
  g.revision++;
  if(!mass) delete d.grid;
}

// Sweep a rounded body through the snow. Weight by actual distance so
// standing still cannot dig a hole. Compaction changes volume only.
export function tread(d:Deposit,x:number,z:number,distance:number) {
  if(!distance || !d.mass) return;
  const g=gridFor(d), cx=col(x), cz=row(z);
  for(let r=Math.max(0,Math.floor(cz)-2);r<=Math.min(rows-1,cz+2);r++){
    for(let c=Math.max(0,Math.floor(cx)-2);c<=Math.min(width-1,cx+2);c++){
      const weight=1-(((c-cx)*dx)**2+((r-cz)*dz)**2)/.34**2;
      const i=r*width+c;
      if(weight<=0 || !g.mass[i]) continue;
      const fraction=weight*Math.min(.85, distance*3);
      const compression=Math.max(0,g.depth[i]-g.mass[i]/380)*fraction;
      g.depth[i]-=compression;
      d.depth-=compression/samples;
      const target=c<cx ? Math.max(0,Math.floor(cx)-3) : Math.min(width-1,Math.ceil(cx)+3);
      const displaced=Math.max(0,g.depth[i]-.025)*fraction*.65;
      if(c!==target && displaced) transfer(g,i,r*width+target,displaced);
    }
  }
  g.revision++;
}

// New surfaces (including uniform legacy saves) have identical columns.
// Weather one before expanding it, avoiding two full array conversions on first snow.
export function weatherSurface(d:Deposit,count:number,added:number,density:number,melt:number,scour:number,settle?:number) {
  if(d.grid) return weatherColumns(d.grid,d,added,density,melt,scour,settle);
  const column={mass:[d.mass],depth:[d.depth],revision:0};
  weatherColumns(column,d,added,density,melt,scour,settle);
  d.grid={mass:Array(count).fill(column.mass[0]),depth:Array(count).fill(column.depth[0]),revision:0};
  return 0;
}

export function weatherColumns(g:RoofGrid,d:Deposit,added:number,density:number,melt:number,scour:number,settle?:number) {
  settle ??= d.temperature>-1 ? .003 : .0009;
  const fresh=added/density;
  let min=Infinity,max=0;
  for(let i=0;i<g.mass.length;i++){
    const m=g.mass[i]+added;
    if(m<=melt+.000001) {
      min=0;
      g.mass[i]=g.depth[i]=0;
      continue;
    }
    const h=g.depth[i]+fresh;
    let retain=1-melt/m;
    if(scour) retain*=1-scour*Math.max(0,Math.min(1,(380-m/h)/240));
    g.mass[i]=m*retain;
    const depth=(h+(m/380-h)*settle)*retain;
    g.depth[i]=depth;
    min=Math.min(min,depth);
    max=Math.max(max,depth);
  }
  // No neighbouring pair can exceed the total relief of this surface.
  return max-min;
}
