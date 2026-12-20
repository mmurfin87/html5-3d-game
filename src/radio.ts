import type {Weather} from "./weather.ts";
import {ionosphere} from "./atmosphere.ts";

export const channels=10;
// Station name, east and north (km), relative transmitter strength.
type Station = readonly [string,number,number,number];
type Turn = {source:Station, clip:number, duration:number};

function exchange(a:Station,b:Station,call:number,reply:number,close:number,
                  durations:[number,number,number]):Turn[]{
  return [
    {source:a,clip:call,duration:durations[0]},
    {source:b,clip:reply,duration:durations[1]},
    {source:a,clip:close,duration:durations[2]},
  ];
}

export const conversations=[
  exchange(["Pine Ridge",-32,75,1],["Cedar",-40,82,0.75],1,11,21,[4.586, 4.087, 3.959]),
  exchange(["Quarry",85,120,1],["Convoy Two",77,128,0.27],2,12,22,[4.063, 4.122, 3.506]),
  exchange(["Beacon Hill",-160,95,1],["Orchard",-275,330,0.8],3,13,23,[3.367, 4.493, 3.425]),
  exchange(["Delta Ferry",52,240,1],["Red Six",47,235,0.6],4,14,24,[4.005, 3.738, 4.098]),
  exchange(["Relay Four",-230,190,1],["Base",180,940,0.57],5,15,25,[4.052, 3.936, 3.587]),
  exchange(["Copper Pass",180,310,0.32],["Mason",142,287,1],6,16,26,[3.831, 3.553, 3.437]),
  exchange(["Lake Tower",-92,420,1],["Search Team",-106,389,0.45],7,17,27,[4.133, 4.029, 3.344]),
  exchange(["Airfield",310,390,1],["Clinic One",23,70,1],8,18,28,[4.331, 3.831, 3.727]),
  exchange(["North Point",-240,530,1],["Survey Team",-253,560,0.3],9,19,29,[3.75, 4.087, 3.17]),
  exchange(["Summit",110,690,1],["Valley Watch",-32,45,1],10,20,30,[3.576, 4.04, 3.808]),
];

// One schedule for the whole band. Retuning and mast outages never restart a call.
export function schedule(random=Math.random){
  function pick(start:number){
    return {start,channel:1+Math.floor(random()*channels),
      turns:conversations[Math.floor(random()*conversations.length)]};
  }
  let event=pick(6);
  let next=event.start+50+20*random();
  return (time:number)=>{
    while(time>=next){
      event=pick(next);
      next+=50+20*random();
    }
    return event;
  };
}

export function tune(channel:number){
  return (Math.floor(channel)-1+channels)%channels+1;
}

type Charge = (x:number,y:number)=>number;
export function propagation(road:number,x:number,y:number,charge:Charge){
  const distance=Math.hypot(x,y-road);
  // Integrate in two stretches so even distant paths resolve the local grid.
  const local=Math.min(6000,distance);
  function integral(start:number,length:number,step:number){
    const count=Math.ceil(length/step);
    let sum=0;
    for(let i=0;i<count;i++){
      const f=(start+length*(i+.5)/count)/distance;
      sum+=charge(x*f,road+(y-road)*f);
    }
    return count ? sum*length/count : 0;
  }
  const path=distance ? (integral(0,local,500)+integral(local,distance-local,12500))/distance : charge(0,road);
  return {distance,path,strength:Math.min(1,(.15+1.25*path)/(1+distance/520000))};
}

type Broadcast=ReturnType<ReturnType<typeof schedule>>;
export function spectrum(time:number,seed:number,road:number,charge:Charge,event:Broadcast){
  let phase=time-event.start;
  const turn=event.turns.find(({duration})=>{
    if(phase<duration) return true;
    phase-=duration+1.2;
    return false;
  });
  const idle={distance:0,path:charge(0,road),strength:0};
  return Array.from({length:channels},(_,i)=>{
    const tx=i+1===event.channel && phase>=0 ? turn : undefined;
    const [name,east,north,power]=tx?.source ?? ["",0,0,0];
    const link=tx ? propagation(road,east*1000,north*1000,charge) : idle;
    const ripple=Math.sin(i*75.8+time*13+seed)**2;
    const noise=.035+.055*ripple+(1-link.path)**2*(.16+.18*Math.sin(time*1.7+i)**2);
    const carrier=power*link.strength*(.92+.08*Math.cos(phase*4+i));
    const received=carrier>noise+.09;
    return {...link,name,phase,clip:tx?.clip,turns:event.turns,noise,level:received?carrier:noise,received};
  });
}

export function radioReceiver(weather:Weather){
  const canvas=document.querySelector<HTMLCanvasElement>("#spectrum")!;
  const c=canvas.getContext("2d")!;
  const broadcast=schedule();
  let last=-1,selected=0,status="";
  let reception:ReturnType<typeof spectrum>[number] | undefined;
  function update(channel:number,road:number,online:boolean,hour:number,t:number){
    if(!online) reception=undefined;
    if(!online){
      if(!selected && status) return;
      selected=0;
      status="Radio mast offline";
      c.fillStyle="#06141d";
      c.fillRect(0,0,500,400);
      c.textAlign="center";
      c.fillStyle="#ffda85";
      c.font="bold 50px monospace";
      c.fillText("MAST OFFLINE",250,220);
      return true;
    }
    if(selected===channel && t>=last && t-last<.1) return;
    last=t;
    selected=channel;
    const bands=spectrum(t,weather.seed,road,ionosphere(weather.seed,weather.climateTime,hour,road),broadcast(t));
    const active=reception=bands[channel-1];
    const label=active.received?"RX":"SQL";
    status="CH "+channel+" · "+(active.received
      ? active.name+" · "+Math.round(active.distance/1000)+" km\nPath charge "+Math.round(active.path*100)+
        "% · Signal "+Math.round(active.level*100)+"%"
      : "Listening") + " · Noise "+Math.round(active.noise*100)+"%";
    c.fillStyle="#06141d";
    c.fillRect(0,0,500,400);
    c.textAlign="center";
    c.font="bold 53px monospace";
    c.fillStyle="#ffda85";
    c.fillText((7.1+(channel-1)*.005).toFixed(3)+" MHz",185,59);
    c.font="bold 32px monospace";
    c.fillText(label+" "+channel,427,52);
    for(let i=0;i<32;i++){
      c.fillStyle=i>=active.level*32?"#243c49":i<24?"#54ffce":"#ff9944";
      c.fillRect(12+i*15,72,11,13);
    }
    for(let y=100;y<=340;y+=60){
      c.fillStyle="#25434c";
      c.fillRect(0,y,500,3);
    }
    const cursor=channel*50-25;
    c.fillStyle="#ffda85";
    c.fillRect(cursor-2,84,4,256);
    c.font="bold 38px monospace";
    bands.forEach((_,i)=>{
      c.fillStyle=i+1===channel?"#ffda85":"#d7f7f8";
      c.fillText(String(i+1),i*50+25,384);
    });
    // Smooth the noise between channel centres. Each detected carrier peaks
    // at its measured level and rolls off to the floor at both band edges.
    const signal=new Path2D();
    for(let x=0;x<=500;x+=5){
      const f=x/50-.5;
      const left=Math.floor(f), u=f-left;
      const lo=bands[Math.max(0,left)], hi=bands[Math.min(channels-1,left+1)];
      const noise=lo.noise+(hi.noise-lo.noise)*u*u*(3-2*u);
      const band=u<.5?lo:hi;
      const peak=Math.max(0,band.level-noise)*Math.cos(Math.PI*u)**4;
      // Keep measured channel centres fixed while the baseline flickers.
      const ripple=Math.sin(x*1.7+t*17)+Math.sin(x*.81-t*23);
      const jitter=ripple*(.018+.018*noise)*Math.abs(Math.sin(Math.PI*u));
      const level=Math.min(1,noise+jitter+(band.received?peak:0));
      signal.lineTo(x,340-level*250);
    }
    c.lineJoin="round";
    c.strokeStyle="#54ffce";
    c.lineWidth=7;
    c.stroke(signal);
    return true;
  }
  return {canvas,update,get reception(){return reception;},get status(){return status;}};
}
