// Surface wind is in km/h. One road unit is 1.8 metres.
export class Anemometer {
  angle = 0;
  vane = 0;
  rate = 0;

  step(dt: number, surface: {east: number, forward: number}, gust: number, truckSpeed: number) {
    const east = surface.east * gust;
    const forward = surface.forward * gust - truckSpeed * 1.8 * 3.6;
    const speed = Math.hypot(east, forward);
    // Compress storm speeds to keep the three arms readable at low frame rates.
    const target = 12 * Math.tanh(speed / 32);
    this.rate += (target - this.rate) * (1 - Math.exp(-dt / 0.35));
    this.angle = (this.angle + this.rate * dt) % (2 * Math.PI);
    if (speed > 0.05) {
      // The tail points downwind. Forward on the truck is local -Z.
      const turn = Math.atan2(east, -forward) - this.vane;
      this.vane += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt / 0.2));
    }
  }
}
