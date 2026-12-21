import { locate, type Listener } from "./acoustics.ts";
import type { Strike } from "./severe.ts";

// Weather uses metres along the road. Forward is negative Z in truck space.
export function strikeDistance(ear: Listener, strike: Pick<Strike, "x" | "y" | "altitude">, road: number) {
  return Math.hypot(strike.x-ear.x*1.8, strike.y-road+ear.z*1.8, strike.altitude-(ear.y+4.4)*1.8);
}

export function strikePan(ear: Listener, strike: Pick<Strike, "x" | "y" | "altitude">, road: number) {
  return locate(ear, { x: strike.x / 1.8, y: strike.altitude / 1.8 - 4.4, z: (road - strike.y) / 1.8 }).pan;
}

export function propagation(metres: number) {
  return {
    cutoff: 145 + 11500 / (1 + (metres / 280) ** 2),
    extraRoll: 5 * Math.min(1, metres / 1600),
    shake: Math.max(0, 1 - metres / 175) ** 2,
  };
}

export type ThunderVoice = { end: number; turn: (pan: number) => void };

// Share a soft peak ceiling across strikes whose delayed arrivals overlap.
export function thunderBus(ctx: BaseAudioContext, output: AudioNode, noise: AudioBuffer) {
  const bus = ctx.createWaveShaper();
  // Raise the body of each roll while keeping headroom for rain at peak impact.
  bus.curve = Float32Array.from({length: 4097}, (_, i) => 0.84 * Math.tanh((i / 2048 - 1) * 2.65));
  // Soften the hiss above the impact while retaining a short, audible edge.
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 6500;
  tone.Q.value = -3;
  bus.connect(tone).connect(output);

  let variant = Math.floor(Math.random() * 4);
  return (distance: number, intensity: number, direction: number): ThunderVoice => {
    variant = (variant + 1 + Math.floor(Math.random() * 3)) % 4;
    const layers: {param: AudioParam; offset: number; weight: number; until: number}[] = [];
    function steer(param: AudioParam, offset: number, weight: number, until: number) {
      param.value = offset + weight * direction;
      layers.push({param, offset, weight, until});
    }
    const {cutoff, extraRoll} = propagation(distance);
    const air = ctx.createBiquadFilter();
    air.frequency.value = cutoff;
    air.Q.value = -3;
    air.connect(bus);
    const arrival = ctx.currentTime + distance / 343;
    const level = intensity / (1 + distance / 850);
    const near = 1 / (1 + distance / 180);

    // Keep early reflections near the bolt. Later ones spread across the scene.
    function shock(delay: number, hz: number, end: number, duration: number, strength: number, pan: number) {
      const t = arrival + delay;
      const source = ctx.createBufferSource(), band = ctx.createBiquadFilter();
      const amp = ctx.createGain(), stereo = ctx.createStereoPanner();
      source.buffer = noise;
      source.loop = true;
      band.type = "bandpass";
      band.Q.value = 0.78;
      band.frequency.setValueAtTime(hz * (0.65 + 0.35 * near), t);
      band.frequency.exponentialRampToValueAtTime(end, t + duration);
      const peak = level * strength * (0.63 + 0.37 * near);
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(peak, t + 0.0015);
      amp.gain.exponentialRampToValueAtTime(peak * 0.05, t + duration * 0.92);
      amp.gain.linearRampToValueAtTime(0, t + duration);
      steer(stereo.pan, pan * 0.55, 0.86 - Math.abs(pan) * 0.65, t + duration);
      source.connect(band).connect(amp).connect(stereo).connect(air);
      source.start(t, Math.random() * noise.duration);
      source.stop(t + duration);
    }
    if (variant === 1) {
      shock(0, 1450, 400, .16, 4, 0);
      shock(.004, 540, 160, .39, 5.8, -.24);
      shock(.214, 2050, 620, .11, 2.9, .23);
      shock(.218, 870, 245, .39, 5.5, .23);
      shock(.23, 370, 98, .92, 6.8, 0);
      shock(.58, 310, 90, .76, 3.7, -.48);
    } else if (variant === 2) {
      for (const [t, h, p, g] of [[0, 1800, 0, 4], [.046, 1120, -.45, 4.3], [.114, 1540, .53, 3], [.176, 810, -.65, 4], [.305, 920, .67, 3.2], [.49, 620, -.38, 3]]) {
        shock(t, h, h*.28, .22, g, p);
        shock(t+.003, h*.34, 95, .54, g*1.15, p*.5);
      }
    } else if (variant === 3) {
      shock(0, 1720, 560, .09, 2.7, 0);
      shock(.002, 730, 165, .54, 6, 0);
      shock(.021, 298, 86, 1.22, 7.4, 0);
      shock(.39, 425, 118, .87, 4.7, -.6);
      shock(.78, 340, 94, 1.12, 4.4, .68);
      shock(1.29, 226, 75, 1.53, 3.8, -.36);
    } else {
      shock(0, 2300, 700, .085, 2, 0);
      shock(.002, 940, 310, .32, 5.2, 0);
      shock(.034, 1250, 350, .19, 2.9, -.28);
      shock(.083, 690, 210, .39, 3.6, .34);
      shock(.012, 365, 105, .89, 6.2, 0);
      shock(.185, 490, 125, .61, 3.8, -.57);
      shock(.33, 310, 95, .86, 3.6, .61);
    }

    // Hold the first pressure wave, then let a second, slower surge overtake it.
    // Both stay centered so the deepest frequencies survive mono playback.
    function blast(delay: number, attack: number, from: number, to: number, strength: number) {
      const t = arrival + delay;
      const pulse = ctx.createOscillator(), amp = ctx.createGain();
      const peak = level * strength * (0.55 + 0.45 * near);
      pulse.frequency.setValueAtTime(from, t);
      pulse.frequency.exponentialRampToValueAtTime(to, t + attack + 0.13);
      pulse.frequency.exponentialRampToValueAtTime(26, t + 1.15);
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(peak, t + attack);
      amp.gain.exponentialRampToValueAtTime(peak * 0.63, t + attack + 0.18);
      amp.gain.exponentialRampToValueAtTime(peak * 0.09, t + 0.85);
      amp.gain.linearRampToValueAtTime(0, t + 1.45);
      pulse.connect(amp).connect(bus);
      pulse.start(t);
      pulse.stop(t + 1.45);
    }
    blast(0.045, 0.035, 47, 33, 0.88);
    blast(0.29, 0.075, 37, 29, 0.46);

    function roll(delay: number, attack: number, duration: number, hz: number, gain: number, pan = 0) {
      const t = arrival + delay;
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      const volume = ctx.createGain(), stereo = ctx.createStereoPanner();
      source.buffer = noise;
      source.loop = true;
      filter.type = "bandpass";
      filter.Q.value = 1.1;
      filter.frequency.setValueAtTime(hz, t);
      filter.frequency.exponentialRampToValueAtTime(hz * 0.55, t + duration);
      steer(stereo.pan, pan, hz > 100 ? 0.62 : 0.24, t + duration);
      volume.gain.setValueAtTime(0, t);
      volume.gain.linearRampToValueAtTime(level * gain, t + attack);
      volume.gain.exponentialRampToValueAtTime(level * gain * 0.15, t + duration * 0.65);
      volume.gain.linearRampToValueAtTime(0, t + duration);
      source.connect(filter).connect(volume).connect(stereo).connect(air);
      source.start(t, Math.random() * noise.duration);
      source.stop(t + duration);
    }

    // Short edges keep the blast legible on speakers with limited bass.
    roll(0, 0.002, 0.13, 245, 1.7 * near);
    roll(0.008, 0.016, 0.58, 106, 3.6);
    roll(0.025, 0.075, 1.55, 49, 8.5);
    const side = Math.random() > 0.5 ? 1 : -1;
    roll(0.86 + Math.random() * 0.12, 0.06, 2.8, 65, 5.6, side * 0.48);
    roll(1.9 + Math.random() * 0.3, 0.3, 4.6 + extraRoll, 46, 6.5, -side * 0.35);

    return {
      end: arrival + 6.8 + extraRoll,
      turn(pan) {
        if (Math.abs(pan - direction) < 0.003) return;
        direction = pan;
        const now = ctx.currentTime;
        for (const layer of layers) {
          if (now < layer.until) layer.param.setTargetAtTime(layer.offset + layer.weight * pan, now, 0.025);
        }
      },
    };
  };
}
