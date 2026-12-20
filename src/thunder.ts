// Share a soft peak ceiling across strikes whose delayed arrivals overlap.
export function thunderBus(ctx: BaseAudioContext, output: AudioNode, noise: AudioBuffer) {
  const bus = ctx.createWaveShaper();
  // Raise the body of each roll while keeping headroom for rain at peak impact.
  bus.curve = Float32Array.from({length: 4097}, (_, i) => 0.84 * Math.tanh((i / 2048 - 1) * 4.8));
  // Soften the hiss above the impact while retaining a short, audible edge.
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 250;
  tone.Q.value = -3;
  bus.connect(tone).connect(output);

  return (distance: number, intensity: number) => {
    const arrival = ctx.currentTime + distance / 343;
    const level = intensity / (1 + distance / 850);
    const near = 1 / (1 + distance / 180);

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
    blast(0, 0.006, 47, 33, 0.88);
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
      stereo.pan.value = pan;
      volume.gain.setValueAtTime(0, t);
      volume.gain.linearRampToValueAtTime(level * gain, t + attack);
      volume.gain.exponentialRampToValueAtTime(level * gain * 0.15, t + duration * 0.65);
      volume.gain.linearRampToValueAtTime(0, t + duration);
      source.connect(filter).connect(volume).connect(stereo).connect(bus);
      source.start(t, Math.random() * noise.duration);
      source.stop(t + duration);
    }

    // Short edges keep the blast legible on speakers with limited bass.
    roll(0, 0.002, 0.13, 245, 1.7 * near);
    roll(0.008, 0.016, 0.58, 106, 3.6);
    roll(0.025, 0.075, 1.55, 49, 8.5);
    const side = Math.random() > 0.5 ? 1 : -1;
    roll(0.86 + Math.random() * 0.12, 0.06, 2.8, 65, 5.6, side * 0.48);
    roll(1.9 + Math.random() * 0.3, 0.3, 4.6, 46, 6.5, -side * 0.35);
  };
}
