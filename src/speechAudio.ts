import { crewLines } from "./crewLines.ts";

// Moments too sudden to wait for a download.
const ready = /^(pounced|seized|bitten|skitter|swarm|fight|flee|rescue)/;

// One crew member speaks at a time, from wherever they are standing.
export function speechAudio(ctx: AudioContext, output: AudioNode) {
  const muffle = ctx.createBiquadFilter(), level = ctx.createGain(), stereo = ctx.createStereoPanner();
  muffle.frequency.value = 16000;
  muffle.connect(level).connect(stereo).connect(output);
  // Recordings stay compressed until they are played.
  const clips = new Map<string, Promise<ArrayBuffer | undefined>>();
  let source: AudioBufferSourceNode | undefined, wanted = "";
  function load(id: string) {
    const known = clips.get(id);
    if (known) return known;
    const clip = fetch("./voices/" + id + ".mp3").then(async (r) => {
      if (!r.ok) throw Error(r.statusText);
      return r.arrayBuffer();
    }).catch((error) => {
      console.warn("Voice clip unavailable", id, error);
      clips.delete(id);
      return undefined;
    });
    clips.set(id, clip);
    return clip;
  }
  void (async () => {
    for (const lines of Object.values(crewLines))
      for (const [key, list] of Object.entries(lines))
        if (ready.test(key)) await Promise.all(list.map((l) => load(l[0])));
  })();
  function stop() {
    wanted = "";
    source?.stop();
    source = undefined;
  }
  return {
    stop,
    play(id: string) {
      stop();
      wanted = id;
      const asked = ctx.currentTime;
      void load(id).then((bytes) => bytes && ctx.decodeAudioData(bytes.slice(0))).then((buffer) => {
        // Better silent than late. The caption is already up.
        if (!buffer || wanted !== id || ctx.currentTime - asked > 0.7) return;
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(muffle);
        source.start();
      }).catch((error) => console.warn("Voice clip unplayable", id, error));
    },
    place(pan: number, gain: number, cutoff: number) {
      stereo.pan.setTargetAtTime(pan, ctx.currentTime, 0.05);
      level.gain.setTargetAtTime(1.3 * gain, ctx.currentTime, 0.03);
      muffle.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.05);
    },
  };
}
