import { Vector3 } from "three";

const linger = 2.2; // Slow enough to pick out a target before the glow fades.

// The amber light that explosive rounds throw across the sky.
export class Flares {
  readonly bursts = Array.from({length:4},()=>({p:new Vector3(),power:0}));
  // Overlapping bursts merge into a steady glow instead of a strobe.
  get glow() {
    return 1-this.bursts.reduce((dark,b)=>dark*(1-b.power),1);
  }
  ignite(p: Vector3) {
    const dimmest = this.bursts.reduce((a,b)=>b.power<a.power ? b : a);
    dimmest.p.copy(p);
    dimmest.power = 1;
  }
  step(dt: number) {
    for (const b of this.bursts) {
      b.power *= Math.exp(-linger*dt);
      if (b.power<.01) b.power = 0;
    }
  }
  clear() {
    for (const b of this.bursts) b.power = 0;
  }
}
