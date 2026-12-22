type Point = {x:number, y:number, z:number};
export type Listener = Point & {rightX:number, rightZ:number};
export type Threat = Point & {skitter?:boolean, dy?:number, hop?:number, leap?:unknown, flight?:unknown, stun?:number, deck?:number, surface?:number, grabbed?:boolean, climbing?:boolean, delay:number, attacking:boolean, aboard:boolean, dx:number, dz:number, scream?:number};

// Coordinates are relative to the truck. The horizontal camera right vector
// keeps stereo aligned with the screen even in the overhead view.
export function locate(ear: Listener, source: Point, radius = 4) {
  const x = source.x - ear.x, z = source.z - ear.z;
  const distance = Math.hypot(x, source.y - ear.y, z);
  const pan = (x * ear.rightX + z * ear.rightZ) / Math.max(1, distance);
  return {pan: Math.max(-1, Math.min(1, pan)), gain: 1 / (1 + (distance / radius) ** 2)};
}

// Give claw contacts a separate voice so zombie crowds cannot mask their rhythm.
export function movingSkitter(ear: Listener, crowd: readonly Threat[], deck: number) {
  let nearest: Threat | undefined, distance = 12**2;
  for (const a of crowd) {
    if (!a.skitter || a.delay || a.grabbed || a.stun || a.hop || a.leap || a.flight ||
        !(a.dx || a.dy || a.dz)) continue;
    if (a.aboard && !a.climbing && a.deck !== deck) continue;
    const d = (a.x-ear.x)**2 + (a.y-ear.y)**2 + (a.z-ear.z)**2;
    if (d < distance) {
      nearest = a;
      distance = d;
    }
  }
  return nearest;
}

// The nearest screaming zombie that has finished its last scream.
export function nextScream(ear: Listener, crowd: readonly Threat[], busy: (a: Threat) => boolean) {
  let nearest: Threat | undefined, distance = 60**2;
  for (const a of crowd) {
    if (!a.scream || a.delay > 0 || busy(a)) continue;
    const d = (a.x-ear.x)**2 + (a.y-ear.y)**2 + (a.z-ear.z)**2;
    if (d < distance) {
      nearest = a;
      distance = d;
    }
  }
  return nearest;
}

// Sample a different nearby voice each call without sorting the whole horde.
export function nearbyVoice(ear: Listener, crowd: readonly Threat[]) {
  let selected: Threat | undefined, count = 0, best = 0;
  for (const a of crowd) {
    if (a.delay > 0 || a.grabbed || a.scream || (a.skitter && (!a.attacking || a.surface === Math.PI))) continue;
    const d2 = (a.x-ear.x)**2 + (a.z-ear.z)**2 + (a.y-ear.y)**2;
    if (d2 >= 45**2) continue;
    count++;
    const score = Math.random() * (a.attacking ? 3 : 1) / (16 + d2);
    if (score > best || !selected) {
      selected = a;
      best = score;
    }
  }
  return {selected, count};
}

// Keep light breezes quiet while retaining full storm intensity.
export function airLevels(breeze: number, time: number, openness: number, outside: boolean, cockpitDeck: boolean) {
  const wind = 0.47 * breeze ** 2 * (0.09 + openness);
  const swell = Math.max(0, 0.65 * Math.sin(time * 0.73) + 0.35 * Math.sin(time * 1.91));
  const rustle = (0.12 + 0.88 * openness) * breeze * swell ** 2;
  const fan = outside ? 0 : cockpitDeck ? 0.045 : 0.015;
  return { wind, rustle, fan };
}

// The cab shell blocks the direct path. An open door on the listener's
// side lets sound spill into the adjoining space, strongest at the doorway.
export function cabSpeaker(ear:Listener, speaker:Point, inCab:boolean,
                           doors:readonly PointDoor[]){
  const {pan,gain}=locate(ear,speaker,2.5);
  let clarity=inCab ? 1 : .12;
  if(!inCab) for(const door of doors){
    if(door.deck!==0 || door.z > -7.5 || Math.abs(door.x)>3.5 || !door.open) continue;
    const axis=door.axis;
    if((ear[axis]-door[axis])*(speaker[axis]-door[axis])>0) continue;
    const spill=locate(ear,{x:door.x,y:speaker.y,z:door.z},2).gain;
    clarity=Math.max(clarity,.12+.88*door.open*spill);
  }
  return {pan,gain:gain*clarity,cutoff:650+clarity*3350};
}
type PointDoor = Pick<import("./doors.ts").CabDoors["leaves"][number],"deck"|"x"|"z"|"axis"|"open">;

export function roadRoughness(distance: number) {
  return 0.5 + 0.31 * Math.sin(distance * 0.29) + 0.19 * Math.cos(distance * 0.81);
}
