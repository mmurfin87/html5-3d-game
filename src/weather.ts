import { conditions, evolve, type Cell } from "./fronts.ts";

export class Weather {
  elapsed = 0;
  climateTime = 0;
  seed = Math.floor(Math.random() * 4294967296);
  stormSeed = this.seed;
  cells: Cell[] = [];
  drift = 0;
  flash = 0;
  nextStrike = 0;
  #local = this.sample(14,0,0);
  get local() { return this.#local; }
  sample(hour: number, x: number, y: number) {
    return conditions(this.seed,this.climateTime,hour,x,y,this.cells);
  }
  refresh(hour: number, road: number) {
    this.#local = this.sample(hour,0,road);
  }
  #random = () => {
    this.stormSeed = (Math.imul(this.stormSeed,1664525)+1013904223) >>> 0;
    return this.stormSeed/4294967296;
  };
  get strength() { return this.local.strength; }
  get hail() { return this.local.type === "Hail"; }
  get wind() { return this.local.surface.east*this.local.gust/3.6; }
  get report() {
    const a = this.local;
    return (a.fog>.65 && !a.mm ? "Fog" : a.type) + (a.mm ? " "+a.mm.toFixed(1)+" mm/h" : "") +
      " · "+Math.round(Math.hypot(a.surface.east,a.surface.forward)*a.gust)+" km/h · Vis "+Math.round(a.sight.metres)+" m";
  }
  // Developer scrubbing replaces the active population. Replay one maximum
  // lifetime at this location so previews don't inherit another season's cells.
  seek(time: number, hour: number, road: number) {
    this.climateTime = time;
    this.stormSeed = this.seed;
    this.cells = [];
    for (let t=Math.floor(time)-179;t<=time;t++)
      evolve(this.cells,this.seed,t,(hour+24+(t-time)/10)%24,road,this.#random);
    this.flash = this.nextStrike = 0;
    this.refresh(hour,road);
  }
  step(dt: number, rate: number, climateRate = 1, hour = 14, road = 0) {
    const sim = dt*rate;
    this.elapsed += sim;
    const start = Math.floor(this.climateTime);
    this.climateTime += sim*climateRate;
    for (let t=start+1;t<=this.climateTime;t++)
      evolve(this.cells,this.seed,t,hour,road,this.#random);
    this.refresh(hour,road);
    this.drift += this.wind*dt;
    this.flash = Math.max(0,this.flash-dt*4);
    this.nextStrike -= dt;
    if (this.local.charge>.4 && this.strength>.45 && this.nextStrike<=0) {
      this.flash = 1;
      this.nextStrike = 6+(this.seed%801)/100;
    }
  }
}
