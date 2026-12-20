import type {spectrum} from "./radio.ts";

export function radioAudio(ctx:AudioContext, output:GainNode, noise:AudioBuffer){
  const speech=ctx.createGain(), hiss=ctx.createGain();
  speech.gain.value=hiss.gain.value=0;
  const high=ctx.createBiquadFilter(), low=ctx.createBiquadFilter();
  high.type="highpass";
  high.frequency.value=310;
  low.frequency.value=2900;
  speech.connect(high).connect(low).connect(output);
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
  return (band:ReturnType<typeof spectrum>[number]|undefined)=>{
    const now=ctx.currentTime;
    // Keep a small rolling cache while scanning.
    if(band) for(const {clip} of band.upcoming){
      if(!pending.has(clip) && !clips.has(clip)) void load(clip);
    }
    const id=band?.clip ?? 0;
    const clip=clips.get(id);
    const quality=band?.received ? Math.min(1,(band.level-band.noise)*1.55) : 0;
    hiss.gain.setTargetAtTime(band ? (.025+band.noise*.43)*(1-.85*quality) : 0,now,.04);
    speech.gain.setTargetAtTime(.95*quality,now,.025);
    low.frequency.setTargetAtTime(1450+quality*1550,now,.04);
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
