// Share a soft peak ceiling across strikes whose delayed arrivals overlap.
export function thunderBus(ctx: BaseAudioContext, output: AudioNode, noise: AudioBuffer) {
  const bus = ctx.createWaveShaper();
  bus.curve = Float32Array.from({length: 4097}, (_, i) => 0.78 * Math.tanh((i / 2048 - 1) * 1.6));
  // Soften the hiss above the impact while retaining a short, audible edge.
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 650;
  bus.connect(tone).connect(output);

  return (distance: number, intensity: number) => {
    const arrival = ctx.currentTime + distance / 343;
    const level = intensity / (1 + distance / 550);
    const near = 1 / (1 + distance / 180);

    // A brief pressure pulse under the crack. Keep deep bass centered.
    const pulse = ctx.createOscillator(), amp = ctx.createGain();
    pulse.frequency.setValueAtTime(61, arrival);
    pulse.frequency.exponentialRampToValueAtTime(39, arrival + 0.1);
    pulse.frequency.exponentialRampToValueAtTime(31, arrival + 0.65);
    amp.gain.setValueAtTime(0, arrival);
    amp.gain.linearRampToValueAtTime(0.53 * level * near, arrival + 0.009);
    amp.gain.exponentialRampToValueAtTime(0.0001, arrival + 1.2);
    pulse.connect(amp).connect(bus);
    pulse.start(arrival);
    pulse.stop(arrival + 1.2);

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

    roll(0, 0.003, 0.12, 520, 0.95 * near);
    roll(0.006, 0.012, 0.49, 146, 2.6);
    roll(0.015, 0.046, 0.93, 66, 6.4);
    const side = Math.random() > 0.5 ? 1 : -1;
    roll(0.63 + Math.random() * 0.12, 0.08, 2.5, 88, 3.5, side * 0.48);
    roll(1.65 + Math.random() * 0.35, 0.23, 4.4, 59, 3.9, -side * 0.35);
  };
}
