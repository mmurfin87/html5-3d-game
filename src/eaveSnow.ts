import type {Deposit} from "./snow.ts";
import {balance,gridFor,transfer,weatherSurface,glassCols,glassRows} from "./roofSnow.ts";
import {solarPose,solarRail,sectionPosition,sectionCount} from "./solarGeometry.ts";

export const panelCols=6,panelRows=20;
const wing=10+sectionCount;
export const eaveCount=(glass:boolean)=>glass ? glassCols*glassRows : panelCols*panelRows;
const hidden=(slide:number)=>Math.max(0,Math.floor(panelCols*(1-slide*2.21/2.16)));
const areaRatio=(4.68*1.5/eaveCount(true))/(2.05*11.67/eaveCount(false));

// Cosmetic events belong to the live scene only. Bound the backlog during fast travel.
type Fall={side:number;x:number;y:number;z:number;size:number};
export const falls=new WeakMap<Deposit[],Fall[]>();
function shed(snow:Deposit[],side:number,x:number,y:number,z:number,h:number){
  const queue=falls.get(snow);
  if(queue && queue.length<96 && h>.002)
    queue.push({side,x,y,z,size:Math.min(.17,Math.sqrt(h)*.34)});
}

function summarize(d:Deposit){
  const g=d.grid!;
  let m=0,h=0;
  for(let i=0;i<g.depth.length;i++){m+=g.mass[i];h+=g.depth[i];}
  d.mass=m/g.mass.length;
  d.depth=h/g.depth.length;
  g.revision++;
  if(!m) delete d.grid;
}

export function eaveStep(d:Deposit,glass:boolean,slide:number,added:number,density:number,melt:number,settle:number){
  const covered=glass ? 0 : hidden(slide);
  if(covered){
    const g=gridFor(d,eaveCount(false));
    // Spread the area-weighted snowfall over the strip still outside the stack.
    const amount=added*panelCols/Math.max(1,panelCols-covered);
    for(let i=0;i<g.mass.length;i++) if(i%panelCols>=covered){
      g.mass[i]+=amount;
      g.depth[i]+=amount/density;
    }
    added=0;
  }
  const range=weatherSurface(d,eaveCount(glass),added,density,melt,0,settle);
  if(!glass && range>.38){
    const g=d.grid!;
    // Relax banks on the exposed strip. Never move snow behind a scraper.
    for(let k=covered;k<g.depth.length;k++){
      const col=k%panelCols;
      if(col<covered) continue;
      if(col>covered) balance(g,k,k-1,.38);
      if(k>=panelCols) balance(g,k,k-panelCols,.66);
    }
  }
  summarize(d);
}

// Traverse downhill destinations first so a slab travels one column per pass.
// Warm glass releases thinner layers. Vary adhesion along the pane to break up sheets.
export function slideGlass(snow:Deposit[],i:number,side:number,index:number){
  const d=snow[i],g=d.grid;
  if(!g) return;
  const hold=.13-.075*Math.max(0,Math.min(1,(d.temperature+8)/8));
  let moved=false;
  for(let r=0;r<glassRows;r++){
    const limit=hold*(1+.25*((index*7+r*3)%5)/4);
    for(let c=glassCols-1;c>=0;c--){
      const k=r*glassCols+c;
      if(g.depth[k]<=limit) continue;
      moved=true;
      const h=g.depth[k]-limit*.32;
      if(c<glassCols-1){transfer(g,k,k+1,h);continue;}
      const m=g.mass[k]*h/g.depth[k];
      g.mass[k]-=m;g.depth[k]-=h;
      const z=(index-5+(r+.5)/glassRows)*1.5;
      shed(snow,side,side*4.5,0,z,h);
      const row=Math.floor(((z-solarRail.z)/11.67+.5)*panelRows);
      if(row<0 || row>=panelRows) continue;
      const target=snow[i-index+10],p=gridFor(target,eaveCount(false));
      p.mass[row*panelCols]+=m*areaRatio;
      p.depth[row*panelCols]+=h*areaRatio;
      target.mass+=m*areaRatio/p.mass.length;
      target.depth+=h*areaRatio/p.mass.length;
      p.revision++;
    }
  }
  if(moved) summarize(d);
}

export function sweepPanels(snow:Deposit[],before:number,after:number){
  const pose=solarPose(after),end=hidden(pose.slide);
  if(end<=hidden(solarPose(before).slide)) return;
  for(const side of [-1,1]) for(let j=1;j<sectionCount;j++){
    const d=snow[(side<0 ? 0 : wing)+10+j];
    if(!d.mass) continue;
    const g=gridFor(d,eaveCount(false)),pos=sectionPosition(pose,side,j);
    const cos=Math.cos(pose.tilt),sin=Math.sin(pose.tilt);
    for(let r=0;r<panelRows;r++){
      for(let c=0;c<end;c++){
        const k=r*panelCols+c,h=g.depth[k];
        if(!h) continue;
        if(c<panelCols-1) transfer(g,k,k+1,h);
        else {
          const x=pos.x+side*1.025;
          if(r%2===0) shed(snow,side,side*solarRail.x+x*cos-(pos.y+.081)*sin,
            solarRail.y+x*sin+(pos.y+.081)*cos,solarRail.z+((r+.5)/panelRows-.5)*11.67,h);
          g.mass[k]=g.depth[k]=0;
        }
      }
    }
    summarize(d);
  }
}
