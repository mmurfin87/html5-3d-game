// Completed precipitation scans and instrument readings are the only inputs.
export type Ray={blind?:boolean;road:number; time:number; returns:Uint8Array; rate:Float32Array};
export type Observation={temperature?:number; humidity?:number; pressure?:number; speed?:number; bearing?:number;
  shear?:number; lapse?:number; mm:number; snow:boolean; time:number};
type Echo={x:number;y:number;radius:number;peak:number;phase:number};
type Track=Echo & {vx:number;vy:number;matches:number};

// Flood fill neighbouring bins, joining the two sides of the forward bearing.
// A bin's area grows with range. Weight its contribution by measured rain rate
// as well, so the centre follows the core as the outer edge grows and decays.
function echoes(rays:Ray[],range:number){
  const found:Echo[]=[];
  const bins=rays[0].rate.length, count=bins*rays.length;
  const seen=new Uint8Array(count), arc=2*Math.PI/rays.length, step=range/bins;
  for(let start=0;start<count;start++){
    if(seen[start] || rays[Math.floor(start/bins)].rate[start%bins]<1) continue;
    const stack=[start];
    let x=0,y=0,total=0,area=0,peak=0,phase=0,points=0;
    while(stack.length){
      const k=stack.pop()!;
      if(seen[k]) continue;
      seen[k]=1;
      const i=Math.floor(k/bins), j=k%bins, ray=rays[i], rate=ray.rate[j];
      if(rate<1) continue;
      const angle=(i+.5)*arc, r=(j+.5)*step, size=r*arc*step, weight=size*rate;
      x+=weight*r*Math.sin(angle);
      y+=weight*(ray.road+r*Math.cos(angle));
      total+=weight;
      area+=size;
      points++;
      if(rate>peak){ peak=rate; phase=Math.floor((ray.returns[j]-1)/3); }
      if(j) stack.push(k-1);
      if(j+1<bins) stack.push(k+1);
      stack.push((k+bins)%count,(k+count-bins)%count);
    }
    if(points>=3 && peak>=3)
      found.push({x:x/total,y:y/total,radius:Math.sqrt(area/Math.PI),peak,phase});
  }
  return found.sort((a,b)=>b.peak-a.peak);
}

export class Outlook {
  private tracks:Track[]=[];
  private road=0;
  private time=0;
  private speed=0;
  private scans=0;
  summary="Waiting for first sweep";
  warning="";

  scan(rays:Ray[],range:number,time:number,road:number){
    const dt=time-this.time;
    if(this.scans && dt>0) this.speed=(road-this.road)/dt;
    this.road=road;
    this.time=time;
    this.scans++;
    const available=new Set(this.tracks);
    this.tracks=echoes(rays,range).map(e=>{
      let best:Track|undefined, distance=150+dt*45;
      for(const t of available){
        const error=Math.hypot(e.x-t.x-t.vx*dt,e.y-t.y-t.vy*dt);
        if(error<distance){ best=t; distance=error; }
      }
      if(!best || dt<=0) return {...e,vx:0,vy:0,matches:0};
      available.delete(best);
      const blend=1/Math.min(3,best.matches+1);
      return {...e,matches:best.matches+1,
        vx:best.vx+((e.x-best.x)/dt-best.vx)*blend,
        vy:best.vy+((e.y-best.y)/dt-best.vy)*blend};
    });
  }

  report(history:Observation[],time:number,road:number,scanner=true,rotation=false){
    const now=history.at(-1)!;
    // A recovered instrument needs a continuous run of fresh readings.
    const recent=history.slice(-16);
    const old=recent.slice(recent.map(o=>o.pressure===undefined).lastIndexOf(true)+1)[0]??now;
    const priorWind=recent.slice(recent.map(o=>o.speed===undefined).lastIndexOf(true)+1)[0]??now;
    const delta=now.pressure!==undefined && old.pressure!==undefined ? now.pressure-old.pressure : 0;
    const trend=now.pressure===undefined?"Barometer offline":
      now.time===old.time || old.pressure===undefined?"Collecting pressure readings":
      "Pressure "+(delta>0?"+":"")+delta.toFixed(1)+" hPa / "+Math.round(now.time-old.time)+" s";
    const wind=now.speed??0;
    const previous=priorWind.speed??wind;
    const rising=wind>35 && wind-previous>12;
    const fresh=scanner && this.scans>0 && time-this.time<7;
    let outlook=!scanner?"Radar offline":!this.scans?"Waiting for first sweep":!fresh?"Radar data stale":
      this.scans===1?"First sweep · measuring motion":this.tracks.length?"No reliable arrival estimate":"No new arrivals tracked";
    let eta=Infinity, incoming="", nearby=0, snow=now.snow;
    if(fresh) for(const t of this.tracks){
      const age=time-this.time;
      const x=t.x+t.vx*age,y=t.y+t.vy*age-road;
      const distance=Math.hypot(x,y);
      if(distance<t.radius+800) {
        nearby=Math.max(nearby,t.peak);
        if(t.phase===1) snow=true;
      }
      // Intersect the observed footprint with the truck's current course.
      const vx=t.vx,vy=t.vy-this.speed, speed=Math.hypot(vx,vy);
      if(!t.matches || speed<2 || speed>60) continue;
      const along=-(x*vx+y*vy)/speed, cross=Math.abs(x*vy-y*vx)/speed;
      if(cross>=t.radius) continue;
      const chord=2*Math.sqrt(t.radius*t.radius-cross*cross);
      const arrival=(along-chord/2)/speed;
      if(arrival<0){
        if(eta===Infinity && now.mm>=1){
          const exit=Math.round((arrival+chord/speed)/5)*5;
          if(exit>0 && exit<=90) outlook="In precipitation · may ease in ~"+exit+" s";
        }
        continue;
      }
      if(arrival>90 || arrival>=eta) continue;
      eta=arrival;
      const margin=5+arrival*(t.matches<3 ? .45 : .25)+distance/500;
      const window=Math.max(0,Math.floor((arrival-margin)/5)*5)+"–"+Math.ceil((arrival+margin)/5)*5+" s";
      const kind=(t.peak>=15?"Heavy ":"")+["Rain","Snow","Sleet/hail"][t.phase];
      const duration=Math.max(5,Math.round(chord/speed/5)*5);
      incoming=kind+" · "+window;
      outlook=incoming+" · "+(duration>90?"90+ s":"~"+duration+" s")+" crossing";
    }
    const wet=Math.max(now.mm,nearby);
    const convective=!snow && now.temperature!==undefined && now.temperature>7 && (now.lapse??0)>30 && wet>=1;
    const risks=[];
    if(!rotation && convective && (now.shear??0)>60 && (delta<-.5 || (now.humidity??0)>80)) risks.push("Tornado watch");
    if(snow && wet>=3 && (wind>=45 || rising)) risks.push("Blizzard risk");
    if(wind>=60 || rising || (delta< -2 && wind>30)) risks.push("High wind");
    if(convective && (wet>=6 || (now.humidity??0)>85)) risks.push("Lightning risk");
    this.warning=risks[0] || incoming;
    if(!rotation && convective && (now.shear??0)>60 && !this.tracks.length && fresh)
      outlook="Strong shear · timing uncertain";
    this.summary=[risks.join(" · "),outlook,trend].filter(Boolean).join("\n");
  }
}
