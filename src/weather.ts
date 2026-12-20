import { newSnow, snowStep } from "./snow.ts";
import { discharge, disturbance, strikeModel, type Scenario } from "./severe.ts";
import { conditions, evolve, type Cell } from "./fronts.ts";

export class Weather {
  elapsed = 0;
  climateTime = 0;
  seed = Math.floor(Math.random() * 4294967296);
  stormSeed = this.seed;
  cells: Cell[] = [];
  snow = newSnow();
  drift = 0;
  strike = {...strikeModel};
  flash = 0;
  trigger(kind: Scenario, x: number, y: number) {
    if (this.cells.length>=96) return false;
    this.cells.push(disturbance(kind,x,y));
    return true;
  }
  get warning() {
    const a=this.local;
    if (this.strike.time>=0 && this.climateTime-this.strike.time<6 &&
        !["Cloud","Ground"].includes(this.strike.target)) return "Lightning hit · "+this.strike.target;
    return a.nearest<1500 ? a.stage+" · "+Math.round(a.nearest)+" m" : "";
  }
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
    this.strike = {...strikeModel};
    for (let t=Math.floor(time)-179;t<=time;t++)
      evolve(this.cells,this.seed,t,(hour+24+(t-time)/10)%24,road,this.#random);
    this.flash = this.nextStrike = 0;
    this.refresh(hour,road);
  }
  step(dt: number, rate: number, climateRate = 1, hour = 14, road = 0, extension = 0,
       stats?: {snowPhysicsMs:number; snowTicks:number}) {
    const sim = dt*rate;
    this.elapsed += sim;
    const start = Math.floor(this.climateTime);
    this.climateTime += sim*climateRate;
    this.flash = Math.max(0,this.flash-dt*4);
    this.nextStrike -= dt;
    for (let t=start+1;t<=this.climateTime;t++) {
      evolve(this.cells,this.seed,t,hour,road,this.#random);
      const air=conditions(this.seed,t,hour,0,road,this.cells);
      const startSnow=stats ? performance.now() : 0;
      snowStep(this.snow,air,extension);
      if(stats) {
        stats.snowPhysicsMs+=performance.now()-startSnow;
        stats.snowTicks++;
      }
      // Physical strikes use climate time. Flash limits use real seconds.
      if (this.strike.time>=0 && t-this.strike.time<9) continue;
      let source: Cell | undefined, range=1200;
      for (const c of this.cells) {
        const distance=Math.hypot(c.x,c.y-road);
        if (distance<range && c.age>=14 && c.life-c.age>8 && c.charge>.55 && c.peak>0) {
          range=distance;
          source=c;
        }
      }
      if (source) {
        this.strike=discharge(source,t,road,extension,this.#random);
        source.charge *= .91;
        if (this.nextStrike<=0) {
          this.flash=1;
          this.nextStrike=6+(this.seed%801)/100;
        }
      }
    }
    this.refresh(hour,road);
    this.drift += this.wind*dt;
  }
}
