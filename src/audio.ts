import type { Journey } from "./power.ts";
import type { Weather } from "./weather.ts";
import type { Walker } from "./ship.ts";

function createMixer() {
  const ctx = new AudioContext();
  const output = ctx.createGain();
  output.gain.value = 0;
  output.connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  // Filtered air and resonant tones share the same envelope controls.
  function voice(air: boolean, q = 0.7) {
    const level = ctx.createGain();
    level.gain.value = 0;
    level.connect(output);
    if (air) {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = q;
      source.connect(filter).connect(level);
      source.start(0, Math.random() * noise.duration);
      return { source, frequency: filter.frequency, gain: level.gain };
    }
    const source = ctx.createOscillator();
    source.connect(level);
    source.start();
    return { source, frequency: source.frequency, gain: level.gain };
  }

  function layer(air = true, q?: number) {
    const {frequency, gain} = voice(air, q);
    return (hz: number, volume: number) => {
      frequency.setTargetAtTime(hz, ctx.currentTime, 0.09);
      gain.setTargetAtTime(volume, ctx.currentTime, 0.12);
    };
  }

  function hit(hz: number, volume: number, length: number, air = false, delay = 0) {
    const {source, frequency, gain} = voice(air);
    const t = ctx.currentTime + delay;
    frequency.value = hz * (0.95 + Math.random() * 0.1);
    frequency.exponentialRampToValueAtTime(hz * 0.72, t + length);
    gain.setValueAtTime(0, t);
    gain.linearRampToValueAtTime(volume, t + 0.006);
    gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.stop(t + length);
  }

  const motor = layer(false), harmonic = layer(false), road = layer(), fan = layer();
  const wind = layer(), rain = layer(), actuator = layer(true, 9), hum = layer(false);
  const doors = new Map<string, number>();
  let moving = false, nextDrop = 0, nextJoint = 0, nextStep = 0;

  function update(j: Journey, w: Weather, walker: Walker, outside: boolean, cab: boolean) {
    const now = ctx.currentTime;
    const speed = Math.abs(j.speed) / 5;
    const deck = walker.snowPosition.deck;
    const engineering = !outside && !cab && deck === 0;
    const glass = !outside && (cab || deck === 2);
    let openness = outside ? 1 : 0;
    for (const door of walker.doors.leaves) {
      const old = doors.get(door.name);
      if ((old === 0 || old === 1) && old !== door.open) {
        hit(old ? 780 : 1450, 0.27, old ? 0.5 : 0.32, true);
        hit(185, 0.08, 0.14);
      }
      if (old && !door.open) hit(112, 0.14, 0.22);
      doors.set(door.name, door.open);
      if (door.name !== "Engineering") openness = Math.max(openness, door.open * 0.65);
    }

    const drive = speed * (outside || engineering ? 1 : 0.45);
    motor(52 + 72 * speed, drive * 0.054);
    harmonic(104 + 144 * speed, drive * 0.019);
    road(95 + 290 * openness, Math.sqrt(speed) * (0.32 + openness * 0.18));
    fan(deck === -1 ? 960 : engineering ? 360 : 510, outside ? 0 : engineering ? 0.18 : 0.06);
    hum(engineering ? 60 : 120, outside ? 0 : engineering ? 0.029 : 0.009);
    const {surface, gust, type} = w.local;
    const breeze = Math.min(1, Math.hypot(surface.east, surface.forward) * gust / 90 + speed * 0.38);
    wind(240 + breeze * 490, (0.05 + breeze * 0.42) * (0.09 + openness));
    const wet = type === "Snow" ? 0 : w.strength;
    rain(660 + openness * 3100 + (glass ? 1140 : 0), wet * (0.14 + openness * 0.1));
    if (wet && now >= nextDrop) {
      hit(w.hail ? 740 : glass ? 2100 : 1230, wet * (w.hail ? 0.085 : 0.022), 0.09, !w.hail);
      nextDrop = now + (0.045 + Math.random() * 0.18) / Math.max(0.18, wet);
    }
    if (speed && now >= nextJoint) {
      hit(88, drive * 0.09, 0.24);
      hit(580, drive * 0.055, 0.13, true, 0.08);
      nextJoint = now + (1.6 + Math.random() * 3) / Math.max(speed, 0.25);
    }
    const lifting = (j.extension > 0 && j.extension < 1) || (j.stairLift > 0 && j.stairLift < 1);
    actuator(430 + j.extension * 95, lifting ? 0.38 : 0);
    if (moving !== lifting) hit(lifting ? 185 : 106, 0.11, 0.19);
    moving = lifting;
  }

  function step(walker: Walker, snow: number) {
    if (ctx.currentTime < nextStep) return;
    nextStep = ctx.currentTime + (walker.running ? 0.22 : 0.34);
    const deck = walker.snowPosition.deck;
    const metal = deck !== -2 && (walker.route || walker.exposed || deck <= 0);
    hit(metal ? 148 : 94, walker.running ? 0.15 : 0.1, 0.15);
    hit(snow > 0.01 ? 2850 : metal ? 1600 : deck === -2 ? 2100 : 690, 0.19, snow > 0.01 ? 0.29 : 0.13, true);
    if (metal && snow < 0.01) hit(493, 0.026, 0.23, false, 0.015);
  }
  return {ctx, output, noise, update, step, hit};
}

export let mixer: ReturnType<typeof createMixer> | undefined;
export function installAudio() {
  const volume = document.querySelector<HTMLInputElement>("#volume")!;
  const menu = document.querySelector("#manage")!;
  try { volume.value = localStorage.getItem("homeship-volume") ?? "65"; } catch {}
  function adjust() {
    if (!mixer) return;
    const silent = document.hidden || menu.hasAttribute("open");
    mixer.output.gain.setTargetAtTime(silent ? 0 : volume.valueAsNumber / 100, mixer.ctx.currentTime, 0.025);
  }
  function enable() {
    if (!window.AudioContext) return;
    mixer ??= createMixer();
    if (mixer.ctx.state === "suspended") void mixer.ctx.resume();
    adjust();
  }
  window.addEventListener("pointerdown", enable, true);
  window.addEventListener("keydown", enable, true);
  document.addEventListener("click", e => {
    if (e.target instanceof Element && e.target.closest("button")) mixer?.hit(910, 0.06, 0.055);
  });
  volume.oninput = () => {
    adjust();
    try { localStorage.setItem("homeship-volume", volume.value); } catch {}
  };
  document.addEventListener("visibilitychange", adjust);
  new MutationObserver(adjust).observe(menu, {attributeFilter:["open"]});
}
