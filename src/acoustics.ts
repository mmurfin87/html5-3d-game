type Point = {x:number, y:number, z:number};
export type Listener = Point & {rightX:number, rightZ:number};
export type Threat = Point & {delay:number, attacking:boolean, aboard:boolean, dx:number, dz:number};

// Coordinates are relative to the truck. The horizontal camera right vector
// keeps stereo aligned with the screen even in the overhead view.
export function locate(ear: Listener, source: Point, radius = 4) {
  const x = source.x - ear.x, z = source.z - ear.z;
  const distance = Math.hypot(x, source.y - ear.y, z);
  const pan = (x * ear.rightX + z * ear.rightZ) / Math.max(1, distance);
  return {pan: Math.max(-1, Math.min(1, pan)), gain: 1 / (1 + (distance / radius) ** 2)};
}

// Sample a different nearby voice each call without sorting the whole horde.
export function nearbyVoice(ear: Listener, crowd: readonly Threat[]) {
  let selected: Threat | undefined, count = 0, best = 0;
  for (const a of crowd) {
    if (a.delay > 0) continue;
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
