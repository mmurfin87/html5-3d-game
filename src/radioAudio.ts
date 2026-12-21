import {cabSpeaker} from "./acoustics.ts";
import type {RadioSound,spectrum} from "./radio.ts";

type Band=ReturnType<typeof spectrum>[number];

// Short release bridges fading without letting a previous channel open the gate.
export function squelchGate(){
  let until=0, lastClip:number|undefined;
  return (band:Pick<Band,"received"|"noise"|"level"|"clip">|undefined,sound:RadioSound,now:number)=>{
    if(!band || !sound.auto || lastClip!==band.clip) until=0;
    lastClip=band?.clip;
    if(!band) return false;
    if(!sound.auto) return sound.squelch===0 || (band.received && band.level*100>=sound.squelch);
    if(band.received && band.level>=band.noise+.12) until=now+.22;
    return now<until;
  };
}

// A discharge can break through squelch without opening the voice channel.
export function radioHiss(band:Band|undefined,open:boolean,quality:number){
  if(!band) return 0;
  const normal=open ? (.025+band.noise*.43)*(1-.85*quality) : 0;
  return Math.max(normal,band.interference*.48);
}

export function radioAudio(ctx:AudioContext, output:GainNode, noise:AudioBuffer){
  const speech=ctx.createGain(), hiss=ctx.createGain();
  speech.gain.value=hiss.gain.value=0;
  const high=ctx.createBiquadFilter(), low=ctx.createBiquadFilter();
  high.type="highpass";
  high.frequency.value=310;
  low.frequency.value=2900;
  const gate=squelchGate();
  const volume=ctx.createGain(), pan=ctx.createStereoPanner();
  volume.gain.value=0;
  speech.connect(high).connect(low).connect(volume).connect(pan).connect(output);
  hiss.connect(high);
  const staticSource=ctx.createBufferSource();
  staticSource.buffer=noise;
  staticSource.loop=true;
  staticSource.connect(hiss);
  staticSource.start();

  const clips=new Map<number,AudioBuffer>();
  const pending=new Set<number>();
  async function load(id:number){
    pending.add(id);
    try {
      const response=await fetch(`./radio/${id}.wav`);
      if(!response.ok) throw Error(response.statusText);
      clips.set(id,await ctx.decodeAudioData(await response.arrayBuffer()));
      if(clips.size>6) clips.delete(clips.keys().next().value!);
      pending.delete(id);
    } catch(error) {
      console.warn("Radio clip unavailable",id,error);
      setTimeout(()=>pending.delete(id),30000);
    }
  }

  let source:AudioBufferSourceNode|undefined, playing=0, start=0;
  return (band:Band|undefined,sound:RadioSound,...position:Parameters<typeof cabSpeaker>)=>{
    const now=ctx.currentTime;
    const spatial=cabSpeaker(...position);
    const open=gate(band,sound,now);
    volume.gain.setTargetAtTime(!sound.muted && (open || band?.interference) ? spatial.gain*sound.volume/100 : 0,now,.015);
    pan.pan.setTargetAtTime(spatial.pan,now,.04);
    // Keep a small rolling cache while scanning.
    if(band) for(const {clip} of band.upcoming){
      if(!pending.has(clip) && !clips.has(clip)) void load(clip);
    }
    const id=band?.clip ?? 0;
    const clip=clips.get(id);
    const quality=band?.received ? Math.min(1,(band.level-band.noise)*1.55) : 0;
    hiss.gain.setTargetAtTime(radioHiss(band,open,quality),now,.04);
    speech.gain.setTargetAtTime(open ? .95*quality : 0,now,.025);
    low.frequency.setTargetAtTime(Math.min(spatial.cutoff,1450+quality*1550),now,.04);
    // Join broadcasts in progress. Re-sync after a pause, load or time jump.
    if(source && (!band?.received || playing!==id || Math.abs(now-start-band.phase)>.25)){
      source.stop();
      source=undefined;
    }
    if(!source && band?.received && clip && band.phase<clip.duration){
      source=ctx.createBufferSource();
      source.buffer=clip;
      source.connect(speech);
      source.start(now,band.phase);
      start=now-band.phase;
      playing=id;
    }
  };
}
