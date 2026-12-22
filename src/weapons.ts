export const capacity = 60;
export const reloadSeconds = 2.4;

export class Weapon {
  twin: boolean;
  // Paired guns each feed from their own can, so one fires while the other reloads.
  readonly cans: { rounds: number; reload: number }[];
  heat = 0;
  overheated = false;
  cooldown = 0;
  barrel = 0;

  readonly aa?: "quad"|"flak";
  constructor(twin: boolean, aa?: "quad"|"flak", paired = false) {
    this.cans = Array.from({ length: paired ? 2 : 1 }, () => ({ rounds: capacity, reload: 0 }));
    this.aa=aa;
    this.twin = twin;
  }

  get paired() { return this.cans.length > 1; }
  get rounds() { return this.cans.reduce((sum, c) => sum + c.rounds, 0); }
  // Until every gun is ready again.
  get reload() { return Math.max(...this.cans.map((c) => c.reload)); }
  // Which can to change next: the emptiest that is not already being changed.
  get spent() {
    let pick = -1;
    if (this.twin || this.aa) return pick;
    this.cans.forEach((c, i) => {
      if (!c.reload && c.rounds < (this.cans[pick]?.rounds ?? capacity)) pick = i;
    });
    return pick;
  }
  replaceCan() {
    const can = this.cans[this.spent];
    if (can) can.reload = reloadSeconds;
  }

  // Returns true once per shot at the game's fixed simulation rate.
  step(dt: number, trigger: boolean) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    const ready = this.cans.map((c) => !c.reload && c.rounds > 0);
    for (const c of this.cans) {
      if (!c.reload) continue;
      c.reload = Math.max(0, c.reload - dt);
      if (!c.reload) c.rounds = capacity;
    }
    if (!trigger || this.overheated) {
      this.heat = Math.max(0, this.heat - dt * 25);
      if (this.heat <= 20) this.overheated = false;
      return false;
    }
    if (this.cooldown > 1e-8 || !ready.includes(true)) return false;
    this.cooldown = this.aa==="flak" ? .48 : this.aa==="quad" ? 1/30 : this.twin ? 1/15 : 1/10;
    if (this.twin || this.aa) {
      this.barrel = (this.barrel+1) % (this.aa==="quad" ? 4 : 2);
      this.heat = Math.min(100, this.heat + (this.aa==="flak" ? 12.5 : this.aa ? .85 : 1.5));
      this.overheated = this.heat >= 100;
    } else {
      // Paired guns take turns while both can fire.
      if (this.paired && ready[1 - this.barrel]) this.barrel = 1 - this.barrel;
      if (this.paired && !ready.includes(false)) this.cooldown /= 2;
      this.cans[this.barrel].rounds--;
    }
    return true;
  }
}

export const initialAmmo = { shells: 6, port: 5, starboard: 5 };
export type Ammo = typeof initialAmmo;
export type Launcher = "hand" | "rail" | "port" | "starboard";

export class Loadout {
  ammo = { ...initialAmmo };
  pump = 0;
  cooldown = 0;
  loading = 0;
  loadingFor?: Launcher;

  shoot() {
    if (this.pump || this.loading || !this.ammo.shells) return false;
    this.ammo.shells--;
    this.pump = 0.75;
    return true;
  }

  launch(source: Launcher) {
    if (this.loading) return false;
    // Hand throws and rail launchers share the unlimited player supply.
    if (source === "port" || source === "starboard") {
      if (!this.ammo[source]) return false;
      this.ammo[source]--;
      if (!this.ammo[source]) this.reload(source);
      return true; // One shot per press, no single-shot launcher delay.
    }
    if (this.cooldown) return false;
    this.cooldown = source === "rail" ? 1.6 : 0.8;
    return true;
  }

  reload(source: Launcher) {
    if (this.loading || source === "rail") return;
    if (source === "hand" ? this.ammo.shells === 6 : this.ammo[source] === 5) return;
    this.loadingFor = source;
    this.loading = 2;
  }

  step(dt: number, source: Launcher | undefined) {
    this.pump = Math.max(0, this.pump - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (source !== this.loadingFor) this.loading = 0;
    // Restart an interrupted reload when returning to an empty turret.
    if ((source === "port" || source === "starboard") && !this.ammo[source] && !this.loading)
      this.reload(source);
    if (!this.loading || !source) return;
    this.loading = Math.max(0, this.loading - dt);
    if (this.loading) return;
    if (source === "hand") this.ammo.shells = 6;
    else if (source !== "rail") this.ammo[source] = 5;
  }
}
