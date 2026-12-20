import {radioAudio} from "./radioAudio.ts";
import { locate, nearbyVoice, type Listener, type Threat } from "./acoustics.ts";
import { tires, axleHeight } from "./tires.ts";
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
    const stereo = ctx.createStereoPanner();
    level.connect(stereo).connect(output);
    const pan = stereo.pan;
    if (air) {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = q;
      source.connect(filter).connect(level);
      source.start(0, Math.random() * noise.duration);
      return { source, frequency: filter.frequency, pan, gain: level.gain };
    }
    const source = ctx.createOscillator();
    source.connect(level);
    source.start();
    return { source, frequency: source.frequency, pan, gain: level.gain };
  }

  function layer(air = true, q?: number) {
    const {frequency, gain, pan} = voice(air, q);
    return (hz: number, volume: number, position = 0) => {
      pan.setTargetAtTime(position, ctx.currentTime, 0.06);
      frequency.setTargetAtTime(hz, ctx.currentTime, 0.09);
      gain.setTargetAtTime(volume, ctx.currentTime, 0.12);
    };
  }

  function hit(hz: number, volume: number, length: number, air = false, delay = 0, position = 0, attack = 0.006) {
    const {source, frequency, gain, pan} = voice(air);
    pan.value = position;
    const t = ctx.currentTime + delay;
    frequency.value = hz * (0.95 + Math.random() * 0.1);
    frequency.exponentialRampToValueAtTime(hz * 0.72, t + length);
    gain.setValueAtTime(0, t);
    gain.linearRampToValueAtTime(volume, t + attack);
    gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.stop(t + length);
  }

  const motor = layer(false), harmonic = layer(false), road = layer(), fan = layer();
  const wind = layer(), rain = layer(), actuator = layer(true, 9), hum = layer(false);
  const doors = new Map<string, number>();
  let moving = false, nextDrop = 0, nextJoint = 0, nextStep = 0;

  const wheels = tires.map(t => ({...t, y: axleHeight, roll: layer()}));
  const servo = layer(true, 12), runoff = layer(), whistle = layer(true, 7);
  let nextVoice = 0, nextRattle = 0, wetUntil = 0, turningUntil = 0;
  let lastShot = -1;

  function shot(twin: boolean, barrel: number) {
    // A slow render frame can deliver several fixed ticks together.
    if (ctx.currentTime - lastShot < 0.035) return;
    lastShot = ctx.currentTime;
    const pan = twin ? (barrel ? 0.28 : -0.28) : 0;
    hit(twin ? 92 : 132, 0.22, 0.19, false, 0, pan);
    hit(twin ? 1250 : 2200, 0.62, 0.125, true, 0, pan);
    hit(450, 0.19, 0.36, true, 0.12, -pan);
    hit(2880, 0.04, 0.095, false, 0.18 + Math.random()*0.08, 0.66);
  }

  function threats(ear: Listener, crowd: readonly Threat[], openness: number) {
    const now = ctx.currentTime;
    if (now < nextVoice) return;
    const {selected: a, count} = nearbyVoice(ear, crowd);
    nextVoice = now + 0.35;
    if (!a) return;
    const {pan, gain} = locate(ear, a, 14);
    const clear = a.aboard || openness > 0.5;
    const level = gain * (clear ? 1 : 0.38);
    const pitch = 82 + Math.random()*47;
    const length = 0.7 + Math.random()*0.8;
    hit(pitch, level*0.072, length, false, 0, pan, 0.19);
    hit(pitch*2, level*0.04, length, false, 0, pan, 0.13);
    hit(clear ? 670 : 310, level*0.23, length, true, 0, pan, 0.18);
    if (a.attacking) {
      hit(140, level*0.16, 0.22, false, 0.1, pan);
      hit(1250, level*0.24, 0.42, true, 0.14, pan);
    } else if (a.dx || a.dz) {
      hit(clear ? 1530 : 510, level*0.19, 0.29, true, 0.36, pan);
    }
    nextVoice = now + (a.attacking ? 0.45 : 0.55 + 2 / Math.sqrt(count)) + Math.random()*0.45;
  }

  function turn() { turningUntil = ctx.currentTime + 0.09; }

  function update(j: Journey, w: Weather, walker: Walker, outside: boolean, cab: boolean, ear: Listener, crowd: readonly Threat[]) {
    const now = ctx.currentTime;
    const speed = Math.abs(j.speed) / 5;
    const deck = walker.snowPosition.deck;
    const engineering = !outside && !cab && deck === 0;
    const glass = !outside && (cab || deck === 2);
    let openness = outside ? 1 : 0;
    let doorway = 0;
    for (const door of walker.doors.leaves) {
      const {pan, gain} = locate(ear, {...door, y: door.deck * 1.9});
      const old = doors.get(door.name);
      if ((old === 0 || old === 1) && old !== door.open) {
        hit(old ? 780 : 1450, 0.27 * gain, old ? 0.5 : 0.32, true, 0, pan);
        hit(185, 0.08 * gain, 0.14, false, 0, pan);
      }
      if (old && !door.open) hit(112, 0.14 * gain, 0.22, false, 0, pan);
      doors.set(door.name, door.open);
      if (door.name !== "Engineering" && door.open * gain * 0.65 > openness) {
        openness = door.open * gain * 0.65;
        doorway = pan;
      }
    }

    threats(ear, crowd, openness);
    servo(660, now < turningUntil ? 0.32 : 0);
    for (const wheel of wheels) {
      const {gain, pan} = locate(ear, wheel);
      wheel.roll(170 + 570 * openness, gain * speed * (0.08 + 0.36 * openness), pan);
    }
    const rear = locate(ear, {x:0, y:-1.9, z:5}, 8);
    const drive = speed * (outside || engineering ? 1 : 0.45);
    motor(52 + 72 * speed, drive * 0.054);
    harmonic(104 + 144 * speed, drive * 0.032 * rear.gain, rear.pan);
    road(95 + 290 * openness, Math.sqrt(speed) * (0.32 + openness * 0.18));
    fan(deck === -1 ? 960 : engineering ? 360 : 510, outside ? 0 : engineering ? 0.18 : 0.06);
    hum(engineering ? 60 : 120, outside ? 0 : engineering ? 0.029 : 0.009);
    const {surface, gust, type} = w.local;
    const breeze = Math.min(1, Math.hypot(surface.east, surface.forward) * gust / 90 + speed * 0.38);
    wind(240 + breeze * 490, (0.05 + breeze * 0.42) * (0.09 + openness), doorway);
    const wet = type === "Snow" ? 0 : w.strength;
    rain(660 + openness * 3100 + (glass ? 1140 : 0), wet * (0.14 + openness * 0.1));
    if (wet) wetUntil = now + 12;
    const residue = Math.max(0, (wetUntil - now) / 12);
    runoff(870, wet ** 2 * 0.14 * (0.3 + openness), -0.56);
    whistle(540 + breeze * 370, (breeze ** 3 + (type === "Snow" ? w.strength : 0)) * (0.03 + openness * 0.17), 0.43);
    const stress = Math.max(breeze - 0.68, 1 - w.local.nearest / 500);
    if (stress > 0 && now >= nextRattle) {
      const side = Math.random()*2 - 1;
      hit(165, stress*0.1, 0.24, false, 0, side);
      hit(1430, stress*0.21, 0.15, true, 0.06, side);
      nextRattle = now + 0.27 + Math.random()*1.3;
    }
    if (!wet && residue && now >= nextDrop) {
      hit(1340, residue * 0.023, 0.14, false, 0, Math.random()*2-1);
      nextDrop = now + 0.3 + Math.random()*1.8;
    }
    if (wet && now >= nextDrop) {
      const side = Math.random()*2-1;
      hit(glass ? 2400 : 1070, wet * (w.hail ? 0.15 : 0.056), 0.09, true, 0, side);
      if (w.hail) hit(glass ? 1490 : 520, wet*0.06, 0.14, false, 0, side);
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
  return {radio:radioAudio(ctx,output,noise), ctx, output, noise, update, step, hit, shot, turn};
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
