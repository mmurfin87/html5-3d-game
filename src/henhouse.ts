import { birdResponse, breakUp, loseBird, names, newFlock, petBird, settle, startle, stepFlock, upgradeFlock, type Flock, type FlockSound } from "./chickens.ts";
import { conditionsAt, encounter, weatherState } from "./animalWeather.ts";
import type { CabDoors } from "./doors.ts";
import { record } from "./experiences.ts";
import type { Hold } from "./holds.ts";
import type { Animal } from "./hunt.ts";
import type { Sky } from "./animalWeather.ts";
import { pens, type Run } from "./pen.ts";
import { inReach } from "./petting.ts";
import { decks, type Position, type Structure } from "./ship.ts";
import type { Snatch } from "./snatch.ts";
import type { Deposit } from "./snow.ts";

// The hens, chicks and rooster aboard one vehicle. The rooster is bird -1.
export class Henhouse {
  flock = newFlock();
  pen?: Run;
  onSound?: (kind: FlockSound, at: Position, strength: number) => void;
  activity?: (title: string) => void; // Worth watching on camera.
  roosting?: boolean; // Whether it is night, once they have noticed.
  crowUntil = 0;
  readonly pets = new Map<number, { start: number; strength: number }>();
  readonly held = new Map<number, Hold<Animal> | Snatch<Animal>>();
  readonly reactions = names.map(() => weatherState());
  private lastTweet = -10;
  private lastSquawk = -10;
  private readonly structure: Structure;
  private readonly quarries: Animal[];
  constructor(structure: Structure) {
    this.structure = structure;
    this.quarries = [-1, ...names.keys()].map((id) => this.quarry(id));
    this.rebuild();
  }
  // Where the rooster stands guard.
  get perch() {
    const first = this.pen?.cells[0] ?? { x: 0, z: 0 };
    return { x: first.x + 0.18, z: first.z - 0.47 };
  }
  get prey() { return this.pen ? this.quarries.slice(0, this.flock.birds.length + 1) : []; }
  private readonly sound = (kind: FlockSound, p: { x: number; z: number }, strength = 1) => {
    const { flock, pen } = this;
    if (kind === "crow") this.activity?.("Rooster crowing");
    if (kind === "crack") this.activity?.("A chick hatched");
    if (kind === "tweet" && flock.elapsed - this.lastTweet < 2.5) return;
    if (kind === "squawk" && flock.elapsed - this.lastSquawk < 0.65) return;
    if (kind === "tweet") this.lastTweet = flock.elapsed;
    if (kind === "squawk") this.lastSquawk = flock.elapsed;
    flock.sounds[kind] = (flock.sounds[kind] ?? 0) + 1;
    if (!pen) return;
    flock.recentSounds.push({ time: flock.elapsed, kind, deck: pen.deck, x: p.x, z: p.z });
    if (flock.recentSounds.length > 20) flock.recentSounds.shift();
    this.onSound?.(kind, { deck: pen.deck, x: p.x, z: p.z }, strength);
  };
  private quarry(id: number): Animal {
    const house = this;
    const self = () => id < 0 ? house.flock.rooster : house.flock.birds[id];
    const at = () => id < 0 ? house.perch : house.flock.birds[id];
    const chick = () => id >= 0 && house.flock.birds[id].age < 120;
    return {
      name: id < 0 ? "Rusty" : names[id], size: 0.56, spine: 0.16,
      get damage() { return chick() ? 0.5 : 0.28; },
      get effort() { return id < 0 ? 0.14 : 0.05 + 0.06 * house.flock.birds[id].bold; },
      get x() { return at().x; },
      get z() { return at().z; },
      get deck() { return house.pen?.deck ?? NaN; },
      get health() { return self().health; },
      set health(n) { self().health = n; },
      exposed: () => !!house.pen && !!self() && !self().dead && !house.held.has(id),
      seized(hold) {
        house.held.set(id, hold);
        if (id >= 0) breakUp(house.flock, house.flock.birds[id]);
        house.sound("squawk", at());
        // The rest of the flock scatters.
        for (let i = 0; house.pen && i < 3; i++) startle(house.flock, house.pen, at(), house.sound);
      },
      freed() { house.held.delete(id); },
      killed() {
        if (id < 0) house.flock.rooster.dead = true;
        else loseBird(house.flock, id, house.held.get(id)?.kind === "skitter" ? "Skitter" : "Zombie");
      },
      finished() { house.held.delete(id); },
    };
  }
  // Birds awake enough to be petted by someone standing here.
  reachable(p: Position, doors: CabDoors) {
    const { flock, pen, held, pets } = this;
    if (!pen || pen.deck !== p.deck) return [];
    const { deck } = pen;
    return [
      ...flock.birds.filter((b) => !b.dead && b.fightUntil <= flock.elapsed).map((b) => ({ id: b.id, name: names[b.id], x: b.x, z: b.z })),
      ...(flock.rooster.dead ? [] : [{ id: -1, name: "Rooster", ...this.perch }]),
    ].filter((b) => !held.has(b.id) && flock.elapsed - (pets.get(b.id)?.start ?? -Infinity) >= 4 &&
      inReach(p, { deck, x: b.x, z: b.z }, doors, true));
  }
  pet(who: Position & { name: string }, name: string, doors: CabDoors) {
    const bird = this.reachable(who, doors).find((b) => b.name === name);
    if (!bird) return false;
    const strength = birdResponse(this.flock, bird.id);
    if (!petBird(this.flock, bird.id, who.name)) return false;
    this.pets.set(bird.id, { start: this.flock.elapsed, strength });
    this.sound("cluck", bird, strength);
    return true;
  }
  // A crew member reaches over the fence to the closest waking bird.
  tend(who: Position & { name: string }, doors: CabDoors) {
    const { flock, pen, held } = this;
    if (!pen) return;
    const { deck } = pen;
    const bird = flock.birds
      .filter((b) => !b.dead && !held.has(b.id) && b.fightUntil <= flock.elapsed && b.action !== "Sleeping" &&
        inReach(who, { deck, x: b.x, z: b.z }, doors, true))
      .sort((a, b) => Math.hypot(a.x - who.x, a.z - who.z) - Math.hypot(b.x - who.x, b.z - who.z))[0];
    if (!bird) return;
    const strength = birdResponse(flock, bird.id);
    const name = petBird(flock, bird.id, who.name);
    if (!name) return;
    this.pets.set(bird.id, { start: flock.elapsed, strength });
    this.sound("cluck", bird, strength * 0.6);
    return name;
  }
  fights() {
    const { flock, pen } = this;
    if (!pen) return [];
    const deck = decks[pen.deck];
    return flock.birds.flatMap((b) => b.id < b.opponent && b.fightUntil > flock.elapsed
      ? [names[b.id] + " vs " + names[b.opponent] + " · " + deck] : []);
  }
  gunshot(source?: { x: number; z: number }) {
    if (this.pen && source && this.flock.elapsed - this.lastSquawk > 3) startle(this.flock, this.pen, source, this.sound);
  }
  save() { return structuredClone(this.flock); }
  restore(save?: Flock) {
    this.flock = save ? structuredClone(save) : newFlock();
    upgradeFlock(this.flock);
    this.roosting = undefined;
    this.crowUntil = 0;
    this.lastTweet = this.lastSquawk = -10;
    this.position();
  }
  // The pen may have moved or gone.
  rebuild() {
    this.pen = pens(this.structure.plan)[0];
    this.position();
  }
  private position() {
    this.reactions.forEach((_, i) => { this.reactions[i] = weatherState(); });
    this.pets.clear();
    if (this.pen) settle(this.flock, this.pen);
  }
  step(dt: number, night: boolean, snow?: Deposit[], sky?: Sky) {
    const { flock, pen } = this;
    const dawn = this.roosting && !night;
    this.roosting = night;
    if (!pen) return;
    if (dawn && !flock.rooster.dead) {
      this.sound("crow", this.perch);
      this.crowUntil = flock.elapsed + 3.55;
    }
    stepFlock(flock, dt, night, pen, this.sound, this.held);
    if (!this.held.has(-1) && !flock.rooster.dead) flock.rooster.health = Math.min(1, flock.rooster.health + 0.004 * dt);
    if(Math.floor(flock.elapsed*4)!==Math.floor((flock.elapsed-dt)*4)){
      for(const b of flock.birds){
        if(b.dead||this.held.has(b.id)||b.fightUntil>flock.elapsed||!["Roaming","Socializing","Pecking"].includes(b.action))continue;
        const moving=Math.hypot(b.x-b.goal.x,b.z-b.goal.z)>.01;
        const conditions=conditionsAt({deck:pen.deck,x:b.x,z:b.z},snow,sky).filter(c=>moving||c.kind!=="snow underfoot");
        if(!conditions.length)continue;
        const r=encounter(this.reactions[b.id],flock.elapsed,conditions,{
          activity:b.age<120?.8:.5,curiosity:b.social,confidence:b.bold,sensitivity:1-b.bold
        },()=>.5);
        if(!r)continue;
        const actor=names[b.id];
        record(flock.journal,{actor,kind:r.label,other:r.kind,time:flock.elapsed,at:Math.round(b.x)+","+Math.round(b.z),changes:{}},48);
        this.activity?.(actor+" · "+r.label);
        this.sound(r.mood==="Dislike"?"squawk":b.age<120?"tweet":"cluck",b);
        if(r.mood==="Dislike"){
          const dry=pen.cells.find(c=>!conditionsAt({...c,deck:pen.deck},snow,sky).length);
          if(dry)b.goal={x:dry.x,z:dry.z};
        }
      }
    }
  }
}
