export const capacity = 60;
export const reloadSeconds = 2.4;

export class Weapon {
  twin: boolean;
  rounds = capacity;
  reload = 0;
  heat = 0;
  overheated = false;
  cooldown = 0;
  barrel = 0;

  constructor(twin: boolean) {
    this.twin = twin;
  }

  replaceCan() {
    if (!this.twin && !this.reload && this.rounds < capacity)
      this.reload = reloadSeconds;
  }

  // Returns true once per shot at the game's fixed simulation rate.
  step(dt: number, trigger: boolean) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.reload) {
      this.reload = Math.max(0, this.reload - dt);
      if (!this.reload) this.rounds = capacity;
      return false;
    }
    if (!trigger || this.overheated) {
      this.heat = Math.max(0, this.heat - dt * 25);
      if (this.heat <= 20) this.overheated = false;
      return false;
    }
    if (this.cooldown > 1e-8 || !this.rounds) return false;
    this.cooldown = this.twin ? 1 / 15 : 1 / 10;
    if (this.twin) {
      this.barrel = 1 - this.barrel;
      this.heat = Math.min(100, this.heat + 1.5);
      this.overheated = this.heat >= 100;
    } else this.rounds--;
    return true;
  }
}
