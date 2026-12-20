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

export const initialAmmo = { shells: 6, port: 5, starboard: 5, portReserve: 20, starboardReserve: 20 };
export type Ammo = typeof initialAmmo;
export type Launcher = "hand" | "rail" | "port" | "starboard";

export const reserveSlot = { port: "portReserve", starboard: "starboardReserve" } as const;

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
    if (this.cooldown || this.loading) return false;
    // Hand throws and rail launchers share the unlimited player supply.
    if (source === "port" || source === "starboard") {
      if (!this.ammo[source]) return false;
      this.ammo[source]--;
    }
    this.cooldown = source === "rail" ? 1.6 : 0.8;
    return true;
  }

  reload(source: Launcher) {
    if (this.loading || source === "rail") return;
    if (source === "hand" ? this.ammo.shells === 6 :
        !this.ammo[reserveSlot[source]] || this.ammo[source] === 5) return;
    this.loadingFor = source;
    this.loading = 2;
  }

  step(dt: number, source: Launcher | undefined) {
    this.pump = Math.max(0, this.pump - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.loading) return;
    if (source !== this.loadingFor || !source) {
      this.loading = 0;
      return;
    }
    this.loading = Math.max(0, this.loading - dt);
    if (this.loading) return;
    if (source === "hand") this.ammo.shells = 6;
    else if (source !== "rail") {
      const reserve = reserveSlot[source];
      const count = Math.min(5 - this.ammo[source], this.ammo[reserve]);
      this.ammo[source] += count;
      this.ammo[reserve] -= count;
    }
  }
}
