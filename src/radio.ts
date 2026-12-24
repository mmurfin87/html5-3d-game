import {radioLines} from "./radioLines.ts";
import type {Weather} from "./weather.ts";
import {ionosphere} from "./atmosphere.ts";

export const channels=10;
// Station name, east and north (km), relative transmitter strength.
type Station = readonly [string,number,number,number];
type Turn = {source:Station, clip:number, duration:number};

const turnaround=1.2;

export function airtime(turns:Turn[]){
  return turns.reduce((total,t)=>total+t.duration,0)+(turns.length-1)*turnaround;
}

// Alternating transmitters. Each recording has a clip ID and duration in seconds.
function exchange(a:Station,b:Station,clips:[number,number][]):Turn[]{
  return clips.map(([clip,duration],i)=>({source:i%2 ? b : a,clip,duration}));
}

export const conversations=[
  exchange(["Pine Ridge",-32,75,1],["Cedar",-40,82,0.75],[
    [1,4.586],[11,4.087],[21,3.959],[100,3.332],[101,4.969],[102,3.402],
    [103,4.458],
  ]),
  exchange(["Quarry",85,120,1],["Convoy Two",77,128,0.27],[
    [2,4.063],[12,4.122],[22,3.506],[200,4.272],[201,3.437],[202,5.410],
    [203,5.422],[204,4.226],[205,4.516],
  ]),
  exchange(["Beacon Hill",-160,95,1],["Orchard",-275,330,0.8],[
    [3,3.367],[13,4.493],[23,3.425],[300,4.470],[301,4.075],[302,4.470],
    [303,5.317],[304,4.621],[305,5.631],
  ]),
  exchange(["Delta Ferry",52,240,1],["Red Six",47,235,0.6],[
    [4,4.005],[14,3.738],[24,4.098],[400,4.180],[401,5.875],[402,4.238],
    [403,4.690],[404,3.715],[405,4.644],[406,5.492],[407,4.714],
  ]),
  exchange(["Relay Four",-230,190,1],["Base",180,940,0.57],[
    [5,4.052],[15,3.936],[25,3.587],[500,4.783],[501,6.165],[502,3.866],
    [503,4.923],[504,5.573],[505,4.481],[506,4.029],[507,5.538],[508,5.085],
    [509,4.667],
  ]),
  exchange(["Copper Pass",180,310,0.32],["Mason",142,287,1],[
    [6,3.831],[16,3.553],[26,3.437],[600,4.296],[601,5.642],[602,3.402],
    [603,5.294],[604,4.133],[605,5.968],[606,4.795],[607,5.608],[608,5.166],
    [609,4.795],
  ]),
  exchange(["Lake Tower",-92,420,1],["Search Team",-106,389,0.45],[
    [7,4.133],[17,4.029],[27,3.344],[700,5.886],[701,5.770],[702,4.714],
    [703,5.863],[704,4.667],[705,5.619],[706,6.594],[707,6.072],[708,4.841],
    [709,6.989],[710,5.271],[711,5.561],[712,4.551],[713,5.642],[714,5.573],
    [715,5.968],[716,5.004],[717,6.502],[718,5.770],[719,6.223],[720,5.375],
    [721,6.467],[722,5.515],[723,5.956],[724,5.921],[725,5.724],[726,4.342],
    [727,6.954],[728,5.817],[729,5.642],[730,4.365],[731,5.224],[732,4.516],
    [733,6.861],[734,4.783],[735,4.748],
  ]),
  exchange(["Airfield",310,390,1],["Clinic One",23,70,1],[
    [8,4.331],[18,3.831],[28,3.727],[800,4.679],[801,4.934],[802,4.667],
    [803,5.120],[804,5.654],[805,5.817],[806,4.888],[807,4.899],
  ]),
  exchange(["North Point",-240,530,1],["Survey Team",-253,560,0.3],[
    [9,3.750],[19,4.087],[29,3.170],[900,5.039],[901,5.550],[902,4.481],
    [903,5.422],[904,5.213],[905,5.004],[906,4.957],[907,5.422],
  ]),
  exchange(["Summit",110,690,1],["Valley Watch",-32,45,1],[
    [10,3.576],[1000,4.540],[1001,5.039],[1002,4.783],[1003,5.294],[1004,3.855],
    [1005,5.399],[1006,4.551],[1007,6.002],[1008,3.390],[1009,5.050],[20,4.040],
    [30,3.808],
  ]),
];

// One schedule for the whole band. Retuning and mast outages never restart a call.
export function schedule(random=Math.random){
  function pick(start:number){
    return {triggered:false,start,channel:1+Math.floor(random()*channels),
      turns:conversations[Math.floor(random()*conversations.length)]};
  }
  let event=pick(6);
  // Keep the usual cadence when possible, with at least five seconds of clear air.
  const interval=()=>Math.max(50+20*random(),airtime(event.turns)+5);
  let next=event.start+interval();
  return (time:number,trigger?:{channel:number,turns:Turn[]})=>{
    if(trigger){
      // Leave a short pre-roll for the receiver to load newly selected audio.
      event={...trigger,triggered:true,start:time+.6};
      next=event.start+interval();
    }
    while(time>=next){
      event=pick(next);
      next+=interval();
    }
    return event;
  };
}

// What is on the air, for every radio in the world. It keeps real time, so
// speeding up the game does not speed up the voices.
export class Airwaves {
  time=0;
  #at=schedule();
  event=this.#at(0);
  step(dt:number){
    this.time+=dt;
    this.event=this.#at(this.time);
  }
  call(channel:number,conversation:number){
    this.event=this.#at(this.time,{channel,turns:conversations[conversation]});
  }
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
function currentTurn(time:number,event:Broadcast){
  let phase=time-event.start;
  let index=0;
  for(const turn of event.turns){
    if(phase<turn.duration) return {turn,index,phase};
    phase-=turn.duration+turnaround;
    index++;
  }
  return {turn:undefined,index,phase};
}

function clock(seconds:number){
  return Math.floor(seconds/60)+":"+String(Math.floor(seconds%60)).padStart(2,"0");
}

export function broadcastReport(time:number,event:Broadcast){
  const {turn,index,phase}=currentTurn(time,event);
  const {start,channel,turns,triggered}=event;
  if(!turn || (time<start && !triggered)) return "Idle · No conversation on air";
  const heading=(triggered?"Triggered":"Random")+" · CH "+channel+" · "+
    clock(Math.max(0,time-start))+" / "+clock(Math.round(airtime(turns)));
  const pair=turns[0].source[0]+" ↔ "+turns[1].source[0];
  const speaker=turn.source[0];
  const line=phase<0
    ? (index===0?"Starting":"Pause")+" · Up next: "+speaker
    : speaker+" · Turn "+(index+1)+" of "+turns.length+"\n“"+radioLines[turn.clip]+"”";
  return heading+"\n"+pair+"\n"+line;
}

// Use the broadcast clock so time acceleration does not shorten the static.
export function lightningNoise(){
  let cells:Weather["cells"]|undefined;
  const seen=new WeakSet<Weather["strike"]>();
  const bursts:{start:number;peak:number}[]=[];
  return (weather:Weather,road:number,time:number,online:boolean)=>{
    const reset=cells!==weather.cells;
    if(!online || reset) bursts.length=0;
    cells=weather.cells;
    for(const bolt of [weather.strike,weather.visibleStrike]){
      if(seen.has(bolt)) continue;
      seen.add(bolt);
      if(reset || !online || bolt.time<0) continue;
      const distance=Math.hypot(bolt.x,bolt.y-road,bolt.altitude);
      bursts.push({start:time,peak:.9/(1+distance/650)});
    }
    while(bursts.length && time-bursts[0].start>=2.5) bursts.shift();
    let noise=0;
    for(const {start,peak} of bursts){
      noise=Math.max(noise,peak*(1-(time-start)/2.5)**2);
    }
    return noise;
  };
}

export function spectrum(time:number,seed:number,road:number,charge:Charge,event:Broadcast,
                         overrides?:ReadonlyMap<string,number>,interference=0){
  const {turn,index,phase}=currentTurn(time,event);
  // Only preload the current and following turn, even for multi-minute calls.
  const upcoming=event.turns.slice(index,index+2);
  const idle={distance:0,path:charge(0,road),strength:0};
  return Array.from({length:channels},(_,i)=>{
    const tx=i+1===event.channel && phase>=0 ? turn : undefined;
    const [name,east,north,power]=tx?.source ?? ["",0,0,0];
    const link=tx ? propagation(road,east*1000,north*1000,charge) : idle;
    const ripple=Math.sin(i*75.8+time*13+seed)**2;
    const baseline=.035+.055*ripple+(1-link.path)**2*(.16+.18*Math.sin(time*1.7+i)**2);
    const noise=Math.min(1,baseline+interference);
    const fixed=tx && overrides?.get(name);
    const carrier=fixed ?? power*link.strength*(.92+.08*Math.cos(phase*4+i));
    const received=carrier>noise+.09;
    return {...link,name,phase,clip:tx?.clip,upcoming,noise,interference,level:received?carrier:noise,received};
  });
}

export const defaultRadioSound={volume:80,muted:false,auto:true,squelch:30};
export type RadioSound=typeof defaultRadioSound;

export function radioReceiver(weather:Weather,band:Airwaves){
  const canvas=document.querySelector<HTMLCanvasElement>("#spectrum")!;
  const c=canvas.getContext("2d")!;
  const sound={...defaultRadioSound};
  const staticLevel=lightningNoise();
  const developer=document.querySelector<HTMLDetailsElement>("#radioDev")!;
  const report=document.getElementById("radioLive")!;
  const overrides=new Map<string,number>();
  let last=-1,selected=0,status="";
  let triggered:Broadcast | undefined;
  let reception:ReturnType<typeof spectrum>[number] | undefined;
  function update(channel:number,road:number,online:boolean,hour:number,switchedOn=true){
    const {time:t,event}=band;
    const interference=staticLevel(weather,road,t,online);
    // Monitor the transmitted dialogue even with the mast offline or tuned away.
    if(developer.open && !developer.parentElement!.hidden){
      const text=broadcastReport(t,event);
      if(report.textContent!==text) report.textContent=text;
    }
    if(event.triggered && event!==triggered){
      triggered=event;
      last=-1;
    }
    if(!online) reception=undefined;
    if(!online){
      const message=switchedOn?"Radio mast offline":"Radio off";
      if(!selected && status===message) return;
      selected=0;
      status=message;
      c.fillStyle="#06141d";
      c.fillRect(0,0,500,400);
      c.textAlign="center";
      c.fillStyle="#ffda85";
      c.font="bold 50px monospace";
      c.fillText(switchedOn?"MAST OFFLINE":"RADIO OFF",250,220);
      return true;
    }
    if(selected===channel && t>=last && t-last<.1 && interference<=(reception?.interference??0)) return;
    last=t;
    selected=channel;
    const bands=spectrum(t,weather.seed,road,ionosphere(weather.seed,weather.climateTime,hour,road),event,overrides,interference);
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
  return {canvas,update,trigger:band.call.bind(band),overrides,sound,get reception(){return reception;},get status(){return status;}};
}
