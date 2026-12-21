import { formatSpeed } from "./units.ts";
import {sweepPanels} from "./eaveSnow.ts";
import {solarPose} from "./solarGeometry.ts";
import { newSnow, snowSample, applySnow, type SnowSample } from "./snow.ts";
import { discharge, disturbance, strikeModel, type Scenario } from "./severe.ts";
import {stormBase, stormDefaults, type StormSettings} from "./stormSettings.ts";
import { conditions, evolve, type Cell } from "./fronts.ts";

type SnowStats={snowPhysicsMs:number; snowTicks:number};

export const boltLimit = 4;

export class Weather {
  #pending:SnowSample[]=[];
  retract(before:number,after:number){
    // Pending climate samples must not repopulate an already swept strip.
    const slide=solarPose(after).slide;
    for(const sample of this.#pending) sample.panelSlide=Math.min(sample.panelSlide,slide);
    sweepPanels(this.snow,before,after);
  }
  flushSnow(stats?:SnowStats) {
    if(!this.#pending.length) return;
    const start=stats ? performance.now() : 0;
    applySnow(this.snow,this.#pending);
    this.#pending.length=0;
    if(stats){
      stats.snowPhysicsMs+=performance.now()-start;
      stats.snowTicks++;
    }
  }
  // A save captures any partial group without changing live simulation timing.
  snapshotSnow(){
    const copy=structuredClone(this.snow);
    applySnow(copy,this.#pending);
    return copy;
  }

  powderTicks=0;
  queueSnow(hour:number,road:number){
    this.powderTicks+=20;
    this.refresh(hour,road);
  }

  elapsed = 0;
  climateTime = 0;
  seed = Math.floor(Math.random() * 4294967296);
  stormSeed = this.seed;
  tuning:StormSettings = {...stormDefaults};
  cells: Cell[] = [];
  snow = newSnow();
  drift = 0;
  strike = {...strikeModel};
  flash = 0;
  // Background discharges never hit equipment or consume the storm simulation RNG.
  visibleStrike = this.strike;
  boltPower = 0;
  // Only the latest contact belongs in the weather readout and save file.
  #tails: {strike: typeof strikeModel, power:number}[] = [];
  #show(strike:typeof strikeModel) {
    if (this.boltPower>0) {
      this.#tails.push({strike:this.visibleStrike,power:this.boltPower});
      if (this.#tails.length>=boltLimit) this.#tails.shift();
    }
    this.visibleStrike = strike;
    this.boltPower = 1;
  }
  clearBoltTails() { this.#tails.length = 0; }
  get bolts() {
    return this.boltPower>0
      ? [...this.#tails,{strike:this.visibleStrike,power:this.boltPower}]
      : [];
  }
  arcDelay = 0;
  trigger(kind: Scenario, x: number, y: number) {
    if (this.cells.length>=96) return false;
    this.cells.push(disturbance(kind,x,y,this.tuning));
    return true;
  }
  get warning() {
    if (this.strike.time>=0 && this.climateTime-this.strike.time<6 &&
        !["Cloud","Ground"].includes(this.strike.target)) return "Lightning hit · "+this.strike.target;
    return "";
  }
  nextStrike = 0;

  strikeAt(x:number,z:number,distance:number,height=-4.4,target="Ground") {
    const y = (distance-z)*1.8;
    this.strike = {
      time:this.climateTime, originX:x*1.8, originY:y, x:x*1.8, y,
      altitude:(height+4.4)*1.8, intensity:1, target,
    };
    this.#show(this.strike);
    this.arcDelay = 1.65;
    // Repeated clicks can launch bolts without strobing the whole screen.
    if (this.nextStrike<=0) {
      this.flash = 1;
      this.nextStrike = 6;
    }
    return this.strike;
  }
  #local = this.sample(14,0,0);
  get local() { return this.#local; }
  // Keep underlying visibility and temperature so the developer can
  // inspect accumulation without triggering a whiteout in clear weather.
  sample(hour: number, x: number, y: number, time=this.climateTime) {
    const air=conditions(this.seed,time,hour,x,y,this.cells,this.tuning);
    if(this.powderTicks){
      air.type="Snow";
      air.mm=120;
      air.strength=1;
    }
    return air;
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
      " · "+formatSpeed(Math.hypot(a.surface.east,a.surface.forward)*a.gust) + " · Vis "+Math.round(a.sight.metres)+" m";
  }
  // Developer scrubbing replaces the active population. Replay one maximum
  // lifetime at this location so previews don't inherit another season's cells.
  seek(time: number, hour: number, road: number) {
    this.flushSnow();
    this.climateTime = time;
    this.stormSeed = this.seed;
    this.cells = [];
    this.strike = {...strikeModel};
    for (let t=Math.floor(time)-Math.round(stormBase.life[1]*this.tuning.duration)+1;t<=time;t++)
      evolve(this.cells,this.seed,t,(hour+24+(t-time)/10)%24,road,this.#random,this.tuning);
    this.flash = this.nextStrike = this.arcDelay = this.boltPower = 0;
    this.clearBoltTails();
    this.visibleStrike = this.strike;
    this.refresh(hour,road);
  }
  #chargedCell(road:number){
    let source:Cell|undefined, range=1440;
    for(const c of this.cells){
      const distance=Math.hypot(c.x,c.y-road);
      if(distance<range && c.age>=14 && c.life-c.age>8 && c.charge>.48 && c.peak>0){
        source=c;
        range=distance;
      }
    }
    return source;
  }
  step(dt: number, rate: number, climateRate = 1, hour = 14, road = 0, extension = 0,
       stats?: SnowStats) {
    const group=rate===8 ? 4 : 1;
    if(group===1 || !climateRate) this.flushSnow(stats);
    const sim = dt*rate;
    this.elapsed += sim;
    const start = Math.floor(this.climateTime);
    this.climateTime += sim*climateRate;
    // 480 additions of 1/60 can otherwise miss the eighth climate tick.
    const nearest=Math.round(this.climateTime);
    if(climateRate && Math.abs(nearest-this.climateTime)<1e-9) this.climateTime=nearest;
    this.flash = Math.max(0,this.flash-dt*1.6);
    this.boltPower = Math.max(0,this.boltPower-dt*1.6);
    for (const bolt of this.#tails) bolt.power -= dt*1.6;
    while (this.#tails.length && this.#tails[0].power<=0) this.#tails.shift();
    this.arcDelay -= dt;
    this.nextStrike -= dt;
    for (let t=start+1;t<=this.climateTime;t++) {
      evolve(this.cells,this.seed,t,hour,road,this.#random,this.tuning);
      const powder=this.powderTicks>0;
      const air=this.sample(hour,0,road,t);
      this.#pending.push(snowSample(air,extension,powder));
      if(powder) this.powderTicks--;
      if(this.#pending.length===group) this.flushSnow(stats);
      // Physical strikes use climate time. Flash limits use real seconds.
      if (this.strike.time>=0 && t-this.strike.time<9) continue;
      const source=this.#chargedCell(road);
      if (source) {
        this.strike=discharge(source,t,road,extension,this.#random);
        source.charge *= .95;
        if (this.nextStrike<=0 || this.arcDelay<=0) {
          this.#show(this.strike);
          // Allow a nearby cell to answer while the first channel still glows.
          this.arcDelay=.28;
        }
        if(this.nextStrike<=0){
          this.flash=1;
          this.nextStrike=6+(this.seed%801)/100;
        }
      }
    }
    // Leave a gap before the next possible full flash, including in fast travel.
    const remaining=this.strike.time+9-this.climateTime;
    const imminent=this.strike.time>=0 && remaining<=1.6*rate*climateRate && this.nextStrike<=1.6;
    if(climateRate && this.arcDelay<=0 && !imminent){
      const cell=this.#chargedCell(road);
      if(cell){
        const phase=this.climateTime*12.9898+this.seed;
        const angle=phase*.217;
        const x=cell.x+165*Math.cos(angle), y=cell.y+165*Math.sin(angle);
        const cloud=Math.hypot(x,y-road)<100 || Math.sin(phase)>.55;
        this.#show({time:this.climateTime,originX:cell.x,originY:cell.y,
          x,y,altitude:cloud?75:0,intensity:cell.charge*.8,target:cloud?"Cloud":"Ground"});
        this.arcDelay=(stormBase.boltDelay+.25*Math.cos(phase))/this.tuning.lightning;
      } else this.arcDelay=.25;
    }
    this.refresh(hour,road);
    this.drift += this.wind*dt;
  }
}
