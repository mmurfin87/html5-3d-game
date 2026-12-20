import type {Weather} from "./weather.ts";

export const channels=10;
export function tune(channel:number){
  return (Math.floor(channel)-1+channels)%channels+1;
}

// Independent repeating identification bursts. Only the energy above the
// receiver noise floor is detectable, including on the unselected channels.
export function spectrum(time:number,seed:number,charge:number,impulse:number){
  const staticLevel=charge*charge*(.48+.43*Math.sin(1.7*time)**2)+impulse;
  return Array.from({length:channels},(_,i)=>{
    const phase=(time+i*17.3+seed%97)%(31+i*3);
    const carrier=phase<8 ? .57+.25*Math.cos(i*2+phase*.43) : 0;
    const ripple=Math.sin(i*75.8+time*13+seed)**2;
    const noise=Math.min(1,.04+.09*ripple+staticLevel*(.78+.34*ripple));
    const received=carrier>noise+.09;
    return {noise,level:received?carrier:noise,received};
  });
}

export function radioReceiver(weather:Weather){
  const canvas=document.querySelector<HTMLCanvasElement>("#spectrum")!;
  const c=canvas.getContext("2d")!;
  let last=-1,selected=0,status="";
  function update(channel:number,road:number,online=true){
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
    const t=weather.elapsed;
    if(selected===channel && t>=last && t-last<.1) return;
    last=t;
    selected=channel;
    const s=weather.strike;
    const age=weather.climateTime-s.time;
    const impulse=s.time<0 || age<0 ? 0 :
      1.6*Math.max(0,1-age/4)*Math.max(0,1-Math.hypot(s.originX,s.originY-road)/2000);
    const bands=spectrum(t,weather.seed,weather.local.charge,impulse);
    const active=bands[channel-1];
    const label=active.received?"BEACON":active.noise>.27?"STATIC":"QUIET";
    status="Channel "+channel+" · "+(active.received?"Relay "+channel+" identification":
      active.noise>.27?"EM interference":"No signal")+" · Noise "+Math.round(active.noise*100)+"%";
    c.fillStyle="#06141d";
    c.fillRect(0,0,500,400);
    c.textAlign="center";
    c.font="bold 53px monospace";
    c.fillStyle="#ffda85";
    c.fillText("CH "+channel+"  "+label,250,62);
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
  return {canvas,update,get status(){return status;}};
}
