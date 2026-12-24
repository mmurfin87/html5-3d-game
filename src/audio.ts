import {clucks} from "./affection.ts";
import { roomAt } from "./thermal.ts";
import { wildlife } from "./wildlife.ts";
import {radioAudio} from "./radioAudio.ts";
import { speechAudio } from "./speechAudio.ts";
import { roadRoughness, airLevels, locate, movingSkitter, nearbyVoice, nextScream, type Listener, type Threat } from "./acoustics.ts";
import { Chorus, scream, screamShapes } from "./scream.ts";
import { truckTires, axleHeight } from "./tires.ts";
import type { Journey } from "./power.ts";
import type { Weather } from "./weather.ts";
import type { Walker } from "./ship.ts";

function createMixer() {
  const ctx = new AudioContext();
  const output = ctx.createGain();
  output.gain.value = 0;
  output.connect(ctx.destination);
  // Gunfire and grenades bypass the background gain but still follow master volume.
  const world = ctx.createGain(), guns = ctx.createWaveShaper();
  world.connect(output);
  guns.curve = Float32Array.from({length: 4097}, (_, i) => 0.78 * Math.tanh(2.1 * (i / 2048 - 1)));
  guns.oversample = "2x";
  guns.connect(output);
  const storm = ctx.createBiquadFilter(), shelter = ctx.createGain();
  storm.Q.value = -3;
  storm.connect(shelter).connect(world);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  // Filtered air and resonant tones share the same envelope controls.
  function voice(air: boolean, q = 0.7, destination: AudioNode = world) {
    const level = ctx.createGain();
    level.gain.value = 0;
    const stereo = ctx.createStereoPanner();
    level.connect(stereo).connect(destination);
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

  function hit(hz: number, volume: number, length: number, air = false, delay = 0, position = 0, attack = 0.006, destination: AudioNode = world) {
    const {source, frequency, gain, pan} = voice(air, 0.7, destination);
    pan.value = position;
    const t = ctx.currentTime + delay;
    frequency.value = hz * (0.95 + Math.random() * 0.1);
    frequency.exponentialRampToValueAtTime(hz * 0.72, t + length);
    gain.setValueAtTime(0, t);
    gain.linearRampToValueAtTime(volume, t + attack);
    gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.stop(t + length);
  }

  // Two short, pitched bursts with a noisy attack and falling vocal harmonics.
  function meow(i:number){
    const hz=i===3?540:435;
    for(const h of [1,2,3,4]){
      call(hz*h*.77,hz*h*1.25,hz*h*.67,.78,.135/h,0,0);
    }
  }
  function purr(strength:number){
    const pulses=Math.round(65+68*strength);
    // Low harmonics with a pulsing, breathy envelope.
    for(const h of [1,2,3]){
      const v=voice(h===3,2);
      v.frequency.value=94*h;
      const now=ctx.currentTime;
      for(let j=0;j<pulses;j++){
        const t=now+j*.043;
        v.gain.linearRampToValueAtTime((.032+.093*strength)*Math.sin(Math.PI*j/pulses)/h,t+.015);
        v.gain.linearRampToValueAtTime(.003,t+.04);
      }
      v.gain.linearRampToValueAtTime(0,now+pulses*.043+.02);
      v.source.stop(now+pulses*.043+.03);
    }
  }
  function bark(dog: number) {
    const pitch = [162, 248, 205][dog];
    for (const delay of [0, 0.32, 0.63]) {
      const t = ctx.currentTime + delay;
      const base = pitch * (delay ? 0.89 : 1);
      hit(base * 5, 0.29, 0.115, true, delay);
      for (const harmonic of [1, 2, 3, 5]) {
        const {source, frequency, gain} = voice(false);
        frequency.setValueAtTime(base * harmonic, t);
        frequency.exponentialRampToValueAtTime(base * harmonic * 1.6, t + 0.035);
        frequency.exponentialRampToValueAtTime(base * harmonic * 0.72, t + 0.18);
        gain.setValueAtTime(0, t);
        gain.linearRampToValueAtTime(0.24 / harmonic, t + 0.022);
        gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        source.stop(t + 0.19);
      }
    }
  }

  function shriek() {
    const now = ctx.currentTime;
    const pitch = 620 + Math.random()*85;
    // Two discordant glissandos with a breathy, resonant upper band.
    for (const ratio of [1, 1.073, 2.3]) {
      const v = voice(ratio > 2, 3);
      const hz = pitch*ratio;
      v.frequency.setValueAtTime(hz*.52, now);
      v.frequency.exponentialRampToValueAtTime(hz*1.9, now+.085);
      v.frequency.exponentialRampToValueAtTime(hz*1.32, now+.18);
      v.frequency.exponentialRampToValueAtTime(hz*1.62, now+.23);
      v.frequency.exponentialRampToValueAtTime(hz*.48, now+.52);
      v.gain.linearRampToValueAtTime(ratio > 2 ? .24 : .065, now+.042);
      v.gain.exponentialRampToValueAtTime(.034, now+.28);
      v.gain.exponentialRampToValueAtTime(.0001, now+.53);
      v.source.stop(now+.54);
    }
    hit(91,.17,.24);
    hit(1250,.28,.36,true);
  }

  function bite() {
    hit(3100,.34,.057,true,0,0,.001);
    hit(138,.16,.15,false,.009);
    hit(710,.37,.24,true,.017);
    // Stagger short resonant pops under the trailing tear.
    for (let i=0;i<6;i++) {
      const t = ctx.currentTime+.026+i*.027+Math.random()*.016;
      const v = voice(true, 5);
      const hz = 320+Math.random()*700;
      v.pan.value = Math.random()*.36-.18;
      v.frequency.setValueAtTime(hz,t);
      v.frequency.exponentialRampToValueAtTime(hz*2.5,t+.043);
      v.gain.setValueAtTime(0,t);
      v.gain.linearRampToValueAtTime(.32-i*.024,t+.004);
      v.gain.exponentialRampToValueAtTime(.0001,t+.082);
      v.source.stop(t+.09);
    }
    hit(1730,.21,.29,true,.09,0,.042);
  }

  // A wet, rattling growl that rises as it lunges.
  function snarl() {
    const now = ctx.currentTime, pitch = 74 + Math.random()*22;
    for (const [ratio, volume] of [[1,.2],[1.51,.12],[2.94,.07]]) {
      const v = voice(false);
      v.frequency.setValueAtTime(pitch*ratio, now);
      v.frequency.linearRampToValueAtTime(pitch*ratio*1.7, now+.5);
      v.frequency.exponentialRampToValueAtTime(pitch*ratio*.7, now+.85);
      // Flutter the throat so that it gargles.
      for (let t=0; t<.8; t+=.045)
        v.gain.linearRampToValueAtTime(volume*(.25+Math.random())*Math.sin(Math.PI*(t+.05)/.9), now+t+.03);
      v.gain.linearRampToValueAtTime(0, now+.87);
      v.source.stop(now+.88);
    }
    hit(560,.4,.8,true,0,0,.3);
    hit(1900,.16,.5,true,.2,0,.15);
  }

  let nextTap=0, foot=0;
  const spacing=[.055,.087,.061,.136,.064,.094,.058,.158];
  function skitterFeet(ear: Listener, crowd: readonly Threat[], deck: number, openness:number) {
    const now=ctx.currentTime;
    if (now<nextTap) return;
    const a=movingSkitter(ear,crowd,deck);
    if (!a) return;
    const {pan,gain}=locate(ear,a,6);
    const ceiling=a.surface===Math.PI;
    const level=gain*(a.aboard || openness>.5 ? 1 : .42);
    const pitch=(foot%2 ? 1580 : 2210)*(ceiling ? 1.12 : 1);
    // A short hard contact, a second inharmonic click and a hollow deck knock.
    hit(pitch,level*.135,.034,false,0,pan,.0007);
    hit(pitch*1.86,level*.067,.019,false,.001,pan,.0005);
    hit(ceiling ? 690 : 495,level*.089,.062,false,.002,pan,.001);
    if (foot===3 && (ceiling || a.climbing))
      hit(2850,level*.058,.085,true,.012,pan,.006);
    nextTap=now+spacing[foot];
    foot=(foot+1)%spacing.length;
  }

  // The vehicle PA bypasses distance, cabin filtering and radio reception.
  // Schedule on the audio clock so fast travel never speeds up the alarm.
  let siren:ReturnType<typeof voice> | undefined;
  let nextCall=0;
  function tornadoAlarm(active:boolean){
    const now=ctx.currentTime;
    if(!active){
      if(siren){
        siren.gain.cancelScheduledValues(now);
        siren.gain.setTargetAtTime(0,now,.015);
        siren.source.stop(now+.1);
        siren=undefined;
      }
      return;
    }
    if(!siren){
      siren=voice(false);
      nextCall=now;
    }
    if(now<nextCall) return;
    const {frequency,gain}=siren;
    for(let beat=0;beat<4;beat++){
      const t=now+beat*.36;
      frequency.setValueAtTime(beat%2?880:587,t);
      gain.setValueAtTime(0,t);
      gain.linearRampToValueAtTime(.18,t+.025);
      gain.setValueAtTime(.18,t+.26);
      gain.linearRampToValueAtTime(0,t+.33);
    }
    nextCall=now+5;
  }

  const motor = layer(false), harmonic = layer(false), road = layer(), fan = layer();
  const aperture = layer(true, 16), strain = layer(true, 22);
  let nextCreak = 0;
  const distant = layer(true, 1.4);
  const wind = layer(), rain = layer(), actuator = layer(true, 9), hum = layer(false);
  const doors = new Map<string, number>();
  let moving = false, nextDrop = 0, nextJoint = 0, nextStep = 0;

  const wheels = truckTires.map(t => ({...t, y: axleHeight, roll: layer()}));
  const servo = layer(true, 12), runoff = layer(), whistle = layer(true, 7);
  let nextVoice = 0, nextRattle = 0, wetUntil = 0, turningUntil = 0;
  let lastShot = -1;

  // Quiet the background under gunfire. Each shot postpones release on the
  // audio clock, even if the next game frame arrives late.
  function duck(hold: number) {
    const now = ctx.currentTime, bed = world.gain;
    bed.cancelScheduledValues(now);
    bed.setTargetAtTime(0.16, now, 0.002);
    bed.setTargetAtTime(1, now + hold, 0.14);
  }

  function shot(twin: boolean, barrel: number) {
    // A slow render frame can deliver several fixed ticks together.
    const now = ctx.currentTime;
    if (now - lastShot < 0.025) return;
    lastShot = now;
    // Hold through the gaps at 10–30 rounds/s.
    duck(0.14);

    const pan = twin ? (barrel ? 0.28 : -0.28) : 0;
    // Muzzle blast, sharp report, pressure wave and a short reflected tail.
    hit(twin ? 920 : 1280, 1.65, 0.21, true, 0, pan, 0.002, guns);
    hit(3400, 1.1, 0.084, true, 0, pan, 0.001, guns);
    hit(twin ? 92 : 132, 0.57, 0.28, false, 0, pan, 0.004, guns);
    hit(450, 0.42, 0.42, true, 0.065, -pan, 0.008, guns);
    hit(2880, 0.04, 0.095, false, 0.18 + Math.random()*0.08, 0.66, 0.006, guns);
  }

  // Weapons in a player's hands. Small speakers drop the lowest notes, so each
  // sound also carries its weight in the middle of the range.
  function handgun(weapon: "shotgun" | "rifle" | "grenade") {
    if (weapon === "rifle") {
      // A sharp crack, short enough to stay distinct at 12 rounds a second.
      duck(0.1);
      hit(2300, 1.5, 0.13, true, 0, 0, 0.001, guns);
      hit(5200, 0.9, 0.05, true, 0, 0, 0.001, guns);
      hit(640, 0.75, 0.17, true, 0, 0, 0.002, guns);
      hit(155, 0.5, 0.13, false, 0, 0, 0.002, guns);
      hit(480, 0.22, 0.34, true, 0.05, 0.3, 0.008, guns);
    } else if (weapon === "shotgun") {
      // A broad boom with a rolling tail, then the pump going back and forward.
      duck(0.24);
      hit(720, 1.8, 0.36, true, 0, 0, 0.002, guns);
      hit(2700, 1.2, 0.11, true, 0, 0, 0.001, guns);
      hit(215, 0.45, 0.2, false, 0, 0, 0.003, guns);
      hit(88, 0.65, 0.36, false, 0, 0, 0.004, guns);
      hit(400, 0.45, 0.75, true, 0.07, -0.3, 0.01, guns);
      for (const [delay, hz] of [[0.36, 1450], [0.52, 1950]]) {
        hit(hz, 0.42, 0.09, true, delay, 0.1, 0.003, guns);
        hit(hz * 0.4, 0.07, 0.06, false, delay, 0.1, 0.002, guns);
      }
    } else {
      // A hollow thump from the launcher tube.
      duck(0.1);
      hit(860, 0.9, 0.12, true, 0, 0, 0.002, guns);
      hit(520, 0.24, 0.13, false, 0, 0, 0.003, guns);
      hit(250, 0.5, 0.2, false, 0, 0, 0.003, guns);
      hit(1900, 0.22, 0.24, true, 0.03, 0, 0.02, guns);
    }
  }

  function explosion() {
    duck(0.45);
    hit(1500, 1.5, 0.16, true, 0, 0, 0.001, guns);
    hit(560, 1.9, 0.6, true, 0, 0, 0.003, guns);
    hit(130, 0.5, 0.5, false, 0, 0, 0.004, guns);
    hit(56, 0.75, 0.9, false, 0, 0, 0.006, guns);
    hit(260, 0.9, 1.6, true, 0.08, 0, 0.03, guns);
    // Debris pattering down.
    for (let i = 0; i < 7; i++)
      hit(1500 + Math.random()*2400, 0.2 - i*0.02, 0.06, true, 0.3 + i*0.11 + Math.random()*0.07, Math.random()*1.4 - 0.7, 0.002, guns);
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
    if (a.skitter) {
      if (a.attacking) hit(920, level*0.35, 0.32, true, 0.16, pan);
      nextVoice = now + 0.6 + Math.random()*0.4;
      return;
    }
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

  // Record a few screams ahead of time, one by one so that no frame stalls, then
  // replay them at slightly different speeds. No recording overlaps itself.
  const takes: { buffer: AudioBuffer; until: number }[] = [];
  const chorus = new Chorus<Threat>();
  function record() {
    const data = scream(24000, takes.length);
    const buffer = ctx.createBuffer(1, data.length, 24000);
    buffer.copyToChannel(data, 0);
    takes.push({ buffer, until: 0 });
    if (takes.length < 3*screamShapes) setTimeout(record, 250);
  }
  setTimeout(record, 250);
  function screams(ear: Listener, crowd: readonly Threat[], openness: number) {
    const now = ctx.currentTime;
    if (!chorus.room(now)) return;
    const a = nextScream(ear, crowd, b => chorus.waiting(b, now));
    if (!a) return;
    const idle = takes.filter(t => t.until <= now);
    const take = idle[Math.floor(Math.random()*idle.length)];
    if (!take) return;
    const {pan, gain} = locate(ear, a, 18);
    const source = ctx.createBufferSource(), air = ctx.createBiquadFilter();
    const level = ctx.createGain(), stereo = ctx.createStereoPanner();
    source.buffer = take.buffer;
    source.playbackRate.value = 0.92 + Math.random()*0.16;
    const outside = a.aboard || openness > 0.5;
    // Distance and walls take the edge off.
    air.type = "lowpass";
    air.frequency.value = outside ? 1400 + 5600*gain : 900;
    level.gain.value = 0.42 * gain * (outside ? 1 : 0.4) * chorus.level;
    stereo.pan.value = pan;
    source.connect(air).connect(level).connect(stereo).connect(world);
    source.start(now);
    const length = take.buffer.duration / source.playbackRate.value;
    take.until = now + length;
    chorus.start(a, now, length);
  }

  function turn() { turningUntil = ctx.currentTime + 0.09; }

  const rustle = layer(true, 1.3);
  let nextBird = 0, nextOwl = 0, nextCricket = 0, nextSnow = 0;

  // Shape each syllable separately, keeping a whole phrase on one side.
  function call(start: number, peak: number, end: number, length: number, volume: number, delay: number, side: number) {
    const {source, frequency, gain, pan} = voice(false);
    const t = ctx.currentTime + delay;
    pan.value = side;
    frequency.setValueAtTime(start, t);
    frequency.exponentialRampToValueAtTime(peak, t + length * 0.36);
    frequency.exponentialRampToValueAtTime(end, t + length);
    gain.setValueAtTime(0, t);
    gain.linearRampToValueAtTime(volume, t + length * 0.18);
    gain.linearRampToValueAtTime(volume * 0.65, t + length * 0.54);
    gain.linearRampToValueAtTime(0, t + length);
    source.stop(t + length);
  }

  function poultry(kind:import("./chickens.ts").FlockSound, ear:Listener, at:{x:number,y:number,z:number},strength=1){
    const {gain,pan}=locate(ear,at,kind==="squawk"?13:kind==="crow"?10:6);
    const level=kind==="squawk"?Math.max(.9,1.65*gain):1.35*gain*(Math.abs(ear.y-at.y)>1.6?.65:1);
    const shift=.96+Math.random()*.08;
    function note(delay:number,length:number,start:number,peak:number,end:number,volume:number){
      call(start*shift,peak*shift,end*shift,length,volume*level,delay,pan);
    }
    if(kind==="cluck"){
      for(const offset of [0,1.05,2.1])for(let i=0;i<clucks(strength);i++){
        const pitch=310+strength*105-i*23;
        for(const h of [1,2,3])
          note(offset+.21*i,.145,pitch*h,pitch*1.22*h,pitch*.71*h,(.035+.048*strength)/h);
      }
      return;
    }
    if(kind==="crack"){
      for(const t of [0,.047,.146,.177,.245]){
        hit(4200,.32*level,.05,true,t,pan,.001);
        hit(960,.065*level,.034,false,t,pan,.001);
      }
      note(.39,.135,2050,3270,2440,.043);
      return;
    }
    if(kind==="tweet"){
      note(0,.109,1980,3160,2490,.034);
      note(.15,.15,2170,3320,1840,.029);
      note(.48,.16,1930,3100,2290,.037);
      note(.75,.19,2130,3270,2140,.034);
      return;
    }
    // A breathy attack under a nasal harmonic stack. Sustain the last dawn syllable.
    const phrase=kind==="crow"
      ? [[0,.17,410,565,470],[.18,.22,460,640,590],[.41,.12,510,570,435],
         [.54,.17,460,645,602],[.71,.84,595,621,350]]
      : [[0,.105,480,790,330],[.13,.12,460,750,370],[.27,.32,450,930,265]];
    for(const offset of kind==="crow"?[0,2]:[0])for(const [start,len,a,b,c] of phrase){
      const delay=start+offset;
      hit(b*2.4,.13*level,len,true,delay,pan);
      for(const h of [1,2,3,4,6])
        note(delay,len,a*h,b*h,c*h,(h===2?.087:.068/h));
    }
  }

  function outdoors(j: Journey, w: Weather, openness: number, breeze: number) {
    const now = ctx.currentTime;
    const {hours, surface, type} = w.local;
    const {birds, chorus, crickets, owls} = wildlife(j.clock.hour, hours, surface.temperature, w.strength, breeze);
    const exposure = 0.12 + 0.88 * openness;
    if (type === "Snow" && w.strength && now >= nextSnow) {
      hit(2100 + openness * 1900, w.strength * (0.035 + openness * 0.04), 0.31, true, 0, Math.random()*2-1, 0.045);
      nextSnow = now + 0.16 + Math.random() * 0.65;
    }
    if (birds > 0.05 && now >= nextBird) {
      const side = Math.random()*1.8 - 0.9;
      const f = 1550 + Math.random()*1050;
      const level = birds * exposure * (0.011 + chorus * 0.006);
      call(f, f*1.38, f*1.17, 0.14, level, 0, side);
      call(f*1.25, f*1.1, f*0.86, 0.18, level*0.8, 0.18, side);
      if (Math.random() < 0.45 + chorus*0.4) call(f, f*1.22, f, 0.11, level*0.7, 0.41, side);
      nextBird = now + (4 + Math.random()*9) / (1 + 2*chorus);
    }
    if (crickets > 0.06 && now >= nextCricket) {
      const side = Math.random()*2 - 1;
      const f = 3800 + 480 * side;
      const count = Math.random() < 0.5 ? 3 : 4;
      for (let i = 0; i < count; i++)
        call(f, f*1.02, f*0.99, 0.038, crickets * exposure * 0.004, i*0.062, side);
      nextCricket = now + 0.46 + Math.random()*0.85;
    }
    if (owls > 0.3 && now >= nextOwl) {
      const side = Math.random()*1.6 - 0.8;
      const f = 330 + Math.random()*95;
      const level = owls * exposure * 0.024;
      call(f, f*1.12, f*0.98, 0.24, level, 0, side);
      call(f, f*1.06, f*0.89, 0.68, level*0.8, 0.36, side);
      nextOwl = now + 24 + Math.random()*40;
    }
  }

  function update(j: Journey, w: Weather, walker: Walker, outside: boolean, cab: boolean, ear: Listener, crowd: readonly Threat[]) {
    const now = ctx.currentTime;
    const speed = Math.abs(j.speed) / 5;
    const deck = walker.snowPosition.deck;
    const cockpitDeck = !outside && !cab && deck === 0;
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
      if (!door.to && door.open * gain * 0.65 > openness) {
        openness = door.open * gain * 0.65;
        doorway = pan;
      }
    }

    const opening = outside ? 0 : openness;
    storm.frequency.setTargetAtTime((glass ? 960 : 430) + openness * 15000, now, 0.09);
    shelter.gain.setTargetAtTime(0.68 + openness * 0.32, now, 0.09);
    let charge = 0;
    for (const cell of w.cells) {
      if (cell.age < 14 || cell.life - cell.age <= 8 || cell.peak <= 0 || cell.charge <= 0.55) continue;
      const range = Math.hypot(cell.x, cell.y - j.distance * 1.8);
      charge = Math.max(charge, cell.charge * (1 - range / 4200));
    }
    const swell = 0.65 + 0.22 * Math.sin(now * 1.3) + 0.13 * Math.sin(now * 2.7);
    distant(52 + 25 * swell, charge * swell * (0.68 + openness * 0.38));
    skitterFeet(ear, crowd, deck, openness);
    threats(ear, crowd, openness);
    screams(ear, crowd, openness);
    servo(660, now < turningUntil ? 0.32 : 0);
    for (const wheel of wheels) {
      const {gain, pan} = locate(ear, wheel);
      wheel.roll(170 + 570 * openness, gain * speed * (0.08 + 0.36 * openness), pan);
    }
    const rear = locate(ear, {x:0, y:-1.9, z:5}, 8);
    // The lower engineering deck carries motor vibration through the hull.
    const room = outside ? 0.88 : deck === -1 ? 1.28 : cab ? 0.47 : cockpitDeck ? 0.8 : deck === 2 ? 0.24 : 0.38;
    const drive = speed * room * (0.72 + 0.48 * rear.gain);
    motor(52 + 72 * speed, drive * 0.054);
    harmonic(104 + 144 * speed, drive * 0.036 * (0.3 + rear.gain) * room, rear.pan);
    road(95 + 290 * openness, Math.sqrt(speed) * (0.32 + openness * 0.18));
    hum(cockpitDeck ? 60 : 120, outside ? 0 : cockpitDeck ? 0.029 : 0.009);
    const {surface, gust, type} = w.local;
    const breeze = Math.min(1, Math.hypot(surface.east, surface.forward) * gust / 90 + speed * 0.38);
    outdoors(j, w, openness, breeze);
    const air = airLevels(breeze, now, openness, outside, cockpitDeck);
    const zone=cab?"Cab":roomAt(walker.snowPosition);
    const blowing=zone ? Math.min(1,Math.abs(j.air.output[zone])/6) : 0;
    fan(deck === -1 ? 960 : cockpitDeck ? 360 : 510, air.fan*.3+blowing*.115);
    wind(240 + breeze * 490, air.wind, doorway);
    rustle(1050 + 1500 * openness, air.rustle * (0.11 + w.strength * 0.08), 0.6 * Math.sin(now * 0.32));
    const wet = type === "Snow" ? 0 : w.strength;
    rain(660 + openness * 3100 + (glass ? 1140 : 0), wet * (0.14 + openness * 0.1));
    if (wet) wetUntil = now + 12;
    const residue = Math.max(0, (wetUntil - now) / 12);
    runoff(870, wet ** 2 * 0.14 * (0.3 + openness), -0.56);
    whistle(540 + breeze * 370, (breeze ** 3 + (type === "Snow" ? w.strength : 0)) * (0.03 + openness * 0.17), 0.43);
    aperture(470 + 670 * breeze + 28 * Math.sin(now * 4), opening * breeze ** 2 * 0.85, doorway);
    const stress = Math.max(breeze - 0.68, 1 - w.local.nearest / 500, speed*.13);
    const flex = Math.max(0, Math.min(1, stress * 3));
    const sway = Math.sin(now * 1.7 + Math.sin(now * 0.73));
    strain(174 + 43 * sway, flex * (0.5 + 0.4 * sway) * (outside ? 0.45 : 1.1), -0.4 * sway);
    if (flex > 0.12 && now >= nextCreak) {
      const pitch = 155 + Math.random() * 65;
      for (let i = 0; i < 5; i++) {
        hit(pitch * (1 + i * 0.046), flex * 0.034, 0.36, false, i * 0.068, sway * 0.6, 0.045);
      }
      nextCreak = now + 1.6 + Math.random() * 3;
    }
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
      // Glass gives a short tick. Sheet metal rings and hail rebounds.
      const pane = glass && Math.random() < 0.76;
      const energy = wet * (w.hail ? 1 : 0.36) * (0.55 + Math.random() * 0.65) * (deck === -1 ? 0.36 : 1);
      const pitch = (pane ? 1680 : 465) * (0.84 + Math.random() * 0.32);
      hit(pane ? 3200 : 1250, energy * 0.23, 0.065, true, 0, side, 0.001);
      hit(pitch, energy * 0.051, pane ? 0.065 : 0.21, false, 0, side, 0.002);
      if (w.hail) hit(pitch * 1.52, energy * 0.028, 0.11, false, 0.038 + Math.random() * 0.05, side);
      nextDrop = now + (0.045 + Math.random() * 0.18) / Math.max(0.18, wet);
    }
    if (speed && now >= nextJoint) {
      hit(88, drive * 0.09, 0.24);
      hit(580, drive * 0.055, 0.13, true, 0.08);
      // Model rough stretches by road position so a return trip hits the same patches.
      const rough = roadRoughness(j.distance);
      const rack = locate(ear, {x: 2.8, y: 0.9, z: 2}, 7);
      for (let i = 0; i < 2 + Math.floor(rough * 4); i++) {
        const force = rack.gain * speed * (0.3 + rough) * 0.74 ** i;
        const delay = 0.045 + i * 0.048 + Math.random() * 0.02;
        hit(1830, force * 0.17, 0.065, true, delay, rack.pan, 0.002);
        hit(i % 2 ? 760 : 1080, force * 0.05, 0.135, false, delay, rack.pan, 0.002);
      }
      nextJoint = now + (1.6 - rough + Math.random() * 1.8) / Math.max(speed, 0.25);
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
    hit(snow > 0.01 ? 2850 : metal ? 1600 : deck === -2 && !walker.site ? 2100 : 690, 0.19, snow > 0.01 ? 0.29 : 0.13, true);
    if (metal && snow < 0.01) hit(493, 0.026, 0.23, false, 0.015);
  }
  return {storm,tornadoAlarm,radio:radioAudio(ctx,world,noise), speech:speechAudio(ctx,output), ctx, output, noise, update, step, hit, bark, meow, purr, poultry, shriek, snarl, bite, shot, handgun, explosion, turn};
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
