import { reactionSeconds, conditionsAt, type Sky } from "./animalWeather.ts";
import type { Eagle, Quarry } from "./birds.ts";
import { bedSeat } from "./beds.ts";
import { Company } from "./company.ts";
import { Crew, hurt } from "./crew.ts";
import { animalJobs, breakerJobs, doorJobs, gunJobs, lockdownJobs, type Guns } from "./crewJobs.ts";
import { isCat, Pack, type Defense } from "./dogs.ts";
import type { Emit } from "./events.ts";
import { record } from "./experiences.ts";
import { exposed } from "./exposure.ts";
import { roadHeight } from "./exterior.ts";
import { Henhouse } from "./henhouse.ts";
import { Hunt } from "./hunt.ts";
import { elevation } from "./model.ts";
import { isPlayer } from "./player.ts";
import type { Journey } from "./power.ts";
import type { Rider } from "./riders.ts";
import type { Strike } from "./severe.ts";
import { decks, type Position } from "./ship.ts";
import type { Deposit } from "./snow.ts";
import { strikeDistance } from "./thunder.ts";
import type { Vehicle } from "./vehicle.ts";
import { Voices } from "./voices.ts";
import * as T from "three";
import type { Weather } from "./weather.ts";

// Whatever is out to get them.
export type Threats = { readonly defense: Defense; readonly eagles?: readonly Eagle[] };
const nobody: Defense = { voices: [], bite() {}, gnaw() {} };

// The crew, dogs, cats and birds living aboard one vehicle.
export class Household {
  readonly pack: Pack;
  readonly henhouse: Henhouse;
  readonly crew: Crew;
  readonly hunt: Hunt;
  readonly voices: Voices;
  readonly company: Company;
  guns?: Guns; // The mounted guns the crew can man.
  // Put back as if new, or as they were in a save.
  readonly restore: (save: Residents, hour: number, strike: Strike) => void;
  readonly rebuild: () => void;
  readonly step: (dt: number, weather: Weather, road: number, threats?: Threats) => void;
  constructor(craft: Vehicle, journey: Journey, riders: readonly Rider[], emit: Emit) {
    const { doors, consoles: { monitors }, snow: ground } = craft;
    const pack = this.pack = new Pack(doors);
    const flock = this.henhouse = new Henhouse(craft.structure);
    const crew = this.crew = new Crew(pack);
    const hunt = this.hunt = new Hunt(() => [...pack.prey, ...flock.prey]);
    crew.hunt = hunt;
    crew.occupied = (bed) => !!craft.seats.occupant(bedSeat(bed));
    // Nobody pays any mind to a player who is dead.
    const living = () => riders.filter((r) => !r.player.struggle.lost);
    monitors.pets = pack.dogs.length;
    const near = (at: Position) => riders.some(({ walker: { p } }) => p.deck === at.deck && Math.hypot(p.x - at.x, p.z - at.z) < 9);
    const spot = ({ deck, x, z }: Position) => ({ deck, x, z });

    // The flock and pets.
    flock.activity = (title) => { monitors.activity(title); };
    flock.onSound = (sound, at, strength) => emit({ is: "poultry", sound, at, strength });
    const petNotice = (text: string, seconds: number) => {
      emit({ is: "notice", about: "pets", text, seconds });
      busy = pack.time + seconds;
    };
    const cry = (pet: number) => emit({ is: "cry", pet });
    const place = (deck: number) => decks[deck] ?? "Stairs";
    let last: Strike | undefined, busy = 0, nextWeather = 0;
    pack.onPrint = (at, yaw, wet, cat) => emit({ is: "print", at, yaw, wet, cat });
    pack.onShake = (pet, flakes) => {
      monitors.activity(pack.dogs[pet].name + (flakes ? " shakes off snow" : " shakes off water"), pet);
      emit({ is: "shake", pet });
    };
    pack.weatherNotice = (i, r) => {
      if (pack.time < nextWeather || pack.time < busy) return;
      nextWeather = pack.time + 10;
      busy = pack.time + reactionSeconds;
      const text = pack.dogs[i].name + " · " + r.label;
      monitors.activity(text, i);
      emit({ is: "notice", about: "pets", text, seconds: reactionSeconds, minor: true });
      if (isCat(i) || r.mood === "Play") cry(i);
    };
    pack.meow = cry;
    pack.chaseNotice = (dog, cat, site) => {
      const hunter = pack.dogs.findIndex((d) => d.name === dog);
      monitors.activity(dog + " chases " + cat, pack.dogs.findIndex((d) => d.name === cat), hunter);
      cry(hunter);
      petNotice(dog + " chased " + cat + "! · " + decks[site.entry.deck], 6);
    };
    pack.dispute = (i, j, kind) => {
      const [a, b] = [pack.dogs[i].name, pack.dogs[j].name];
      monitors.activity(a + (kind === "Scuffle" ? " vs " : " warns off ") + b, i, j);
      cry(i);
      if (kind !== "Scuffle") petNotice(a + " warns off " + b, 6);
    };
    pack.alert = (i, deck, x) => {
      const { name } = pack.dogs[i];
      monitors.activity(name + " spots a zombie", i);
      cry(i);
      petNotice(name + " barks! Zombie aboard · " +
        (deck === -1 ? Math.abs(x) > 6 ? (x < 0 ? "Port" : "Starboard") + " catwalk" : "Engineering" : place(deck)), 7);
    };

    // The crew, and what they say aloud.
    const guns: Guns = {
      posts: (...at) => this.guns?.posts(...at) ?? [],
      crew: (...post) => this.guns!.crew(...post),
      relieve: (gunner) => this.guns?.relieve(gunner),
    };
    const jobs = [lockdownJobs(crew), doorJobs(crew), gunJobs(crew, guns), breakerJobs(crew, journey),
      animalJobs(crew, pack, flock, () => !journey.clock.daylight)];
    const tell = (text: string, seconds = 5) => emit({ is: "notice", about: "crew", text, seconds });
    crew.notice = (text) => tell(text);
    crew.bitten = (i) => emit({ is: "bite", at: spot(crew.members[i]) });
    let outside: { snow?: Deposit[]; sky?: Sky; gust: number } = { gust: 0 };
    const voices = this.voices = new Voices(crew, {
      alive: (name) => name === "Rusty" ? flock.prey.some((a) => a.name === name && a.health > 0)
        : pack.dogs.some((d, k) => !d.dead && (d.name === name || name === (isCat(k) ? "cat" : "dog"))),
      hears: (i) => near(crew.members[i]),
      night: () => !journey.clock.daylight,
      weather: (i) => {
        const m = crew.members[i], kinds = conditionsAt(m, outside.snow, outside.sky).map((c) => c.kind);
        return kinds.includes("rain") ? "rain" : kinds.includes("falling snow") ? "snow"
          : exposed(m) && outside.gust > 45 ? "wind" : undefined;
      },
    });
    voices.onSpeak = (speech) => emit({ is: "speech", speech });
    crew.cue = (i, key, tags) => { voices.say(i, key, tags); };
    crew.onGreet = (i, player, away) => voices.greet(i, player, away);
    crew.onTalk = (i, j, chat) => voices.converse(i, j, chat.turns) ? chat.seconds : 5;
    // For something the whole ship notices, whoever is awake nearest any player.
    const witness = () => voices.witness(...riders.map((r) => r.walker.p));
    const anyone = (key: string) => voices.say(witness(), key);
    pack.heard = (s, intensity) => {
      crew.sound(s, intensity);
      if (s === "Thunder" && intensity > 0.35) anyone("thunder");
    };
    const siege = { swarm: false, boarded: false, harm: false, over: false };
    // Going to bed, getting up, and getting hurt or better.
    const before = new Map<string, { asleep: boolean; bed: boolean; health: number; low: boolean }>();
    function routines() {
      crew.members.forEach((m, i) => {
        const old = before.get(m.name), job = crew.tasks[i].job;
        const asleep = crew.asleep(i), bed = job?.kind === "Sleep", low = m.health < hurt || !!old?.low && m.health < 0.85;
        before.set(m.name, { asleep, bed, health: m.health, low });
        if (!old) return;
        if (old.asleep && !asleep) (m.said ??= {}).slept = crew.time;
        if (crew.helpless(i) || job?.critical) return;
        if (bed && !old.bed && !asleep) voices.say(i, m.health < hurt ? "hurt" : "bed");
        if (old.low && !low) voices.say(i, "healed", [], { level: 1 });
        else if (old.asleep && !asleep && m.health >= 0.8) voices.say(i, "up");
      });
    }
    let heapSeen = -Infinity;
    function besieged(defense: Defense) {
      // Warn once per heap, as soon as one is standing on another's back.
      const heaped = defense.voices.find((a) => a.under && !a.delay && a.y > roadHeight + 0.9);
      if (heaped && crew.time > heapSeen + 20) tell("Zombies are piling up at the " + (Math.abs(heaped.x) > 5 ? (heaped.x < 0 ? "port" : "starboard") + " catwalk!" : heaped.z < 0 ? "front steps!" : "motor catwalk!"));
      if (heaped) heapSeen = crew.time;
      const { lockdown } = crew, struggling = crew.holds.length > 0 || hunt.holds.length > 0 || crew.snatches.length > 0 || hunt.snatches.length > 0;
      // The doors reopen once nothing is outside, but it is not over with one still loose aboard.
      if (siege.over && !struggling && !defense.voices.some((a) => a.aboard && !a.delay)) {
        siege.over = false;
        anyone(siege.harm ? "clearHurt" : "clear");
        if (siege.swarm && !siege.boarded) for (const m of crew.members)
          record(m.journal, { time: crew.time, actor: m.name, kind: "Held off", other: "Held off a swarm", at: m.anchor, changes: {} });
      }
      if (!lockdown.alarm && !siege.over) return;
      siege.swarm ||= lockdown.swarm;
      siege.boarded ||= defense.voices.some((a) => a.aboard && a.skitter && !a.delay);
      siege.harm ||= struggling || riders.some((r) => r.player.struggle.helpless);
    }
    crew.lockdown.onAlarm = () => {
      Object.assign(siege, { swarm: crew.lockdown.swarm, boarded: false, harm: false, over: false });
      const i = witness();
      if (i >= 0) voices.say(i, !siege.swarm ? "skitter" : voices.times(i, "Knocked out", "By a skitter") ? "swarmAgain" : "swarm");
      tell(crew.lockdown.swarm ? "Skitters! All hands to the doors and guns!" : "Skitter closing in! Shut the doors!");
    };
    crew.lockdown.onClear = () => {
      tell("All clear. Doors back to normal");
      siege.over = true;
    };
    hunt.onSeize = (a, by) => tell((by === "eagle" ? "An " : "A ") + by + " has " + a.name + "!");
    hunt.onBite = (a) => emit({ is: "bite", at: spot(a) });
    hunt.onFree = (a, by, helper) => {
      tell(helper ? helper + " saved " + a.name : a.name + " got away from the " + by);
      const k = crew.members.findIndex((m) => m.name === helper);
      if (k >= 0) {
        crew.experience(k, a.name, "Rescued", 0.12);
        voices.say(k, "petSaved");
      }
      if (isPlayer(helper)) for (const m of crew.members)
        record(m.journal, { time: crew.time, actor: m.name, kind: "Saw a rescue", other: helper + " saved " + a.name, at: m.anchor, changes: {} });
    };
    hunt.onTaken = (a) => tell("An eagle carried " + a.name + " off!", 8);
    hunt.onHome = (a) => tell(a.name + " is back aboard");
    hunt.onKill = (a, by) => {
      tell(a.name + " was killed by a " + by, 8);
      // Only those who saw it know. With no witness, the nearest person finds out first.
      const pet = crew.species(a.name) !== "hen", first = voices.witness(a);
      crew.members.forEach((m, i) => {
        const saw = m.deck === a.deck && Math.hypot(m.x - a.x, m.z - a.z) < 9 && !crew.asleep(i);
        if (pet && !saw && i !== first) return;
        crew.mourn(i, a.name);
        if (pet) (m.facts ??= {})["lost:" + a.name] = crew.time;
      });
    };

    // What players do to them.
    const company = this.company = new Company(pack, flock, crew, hunt);
    company.onOrder = (who, holding) => {
      tell(holding ? "Crew holding fire" : "Crew free to fire", 3);
      // Whoever is awake nearest the one who gave the order answers.
      voices.say(voices.witness(who), holding ? "holdFire" : "fireAtWill");
    };
    company.onPet = ({ name: who }, name) => emit({ is: "petted", who, name });
    company.onPull = ({ name: who }) => emit({ is: "pulled", who });
    company.onTalk = ({ name: who }) => emit({ is: "talked", who });

    const heard = new WeakSet<object>();
    // Before any of them are rebuilt underneath a struggle.
    const release = () => {
      hunt.clear();
      crew.lockdown.reset();
      voices.reset();
      before.clear();
      siege.over = false;
    };
    this.rebuild = () => {
      release();
      flock.rebuild();
      pack.reset(pack.save());
      crew.reset(crew.save());
    };
    this.restore = (save, hour, strike) => {
      release();
      flock.restore(save.flock);
      last = strike;
      pack.reset(save.dogs);
      busy = nextWeather = 0;
      crew.reset(save.crew, hour);
    };
    let fights: string[] = [];
    this.step = (dt, weather, road, { defense, eagles = [] } = { defense: nobody }) => {
      const { clock } = journey, snow = ground.deposits, sky = weather.local, { strike } = weather;
      const gust = Math.hypot(sky.surface.east, sky.surface.forward) * sky.gust;
      flock.step(dt, !clock.daylight, snow, sky);
      const scuffles = flock.fights();
      for (const fight of scuffles) if (!fights.includes(fight)) monitors.activity(fight);
      fights = scuffles;
      if (last !== strike && strike.time >= 0)
        pack.sound("Thunder", strike.intensity / (1 + strikeDistance({ x: 0, y: 0, z: 0, rightX: 1, rightZ: 0 }, strike, road) / 800));
      last = strike;
      pack.step(dt, living().map(({ player, walker }) => ({ ...walker.snowPosition, name: player.id })), clock.day, defense, snow, sky);
      hunt.step(dt, doors, defense, eagles);
      crew.step(dt, {
        players: living().filter(({ walker }) => walker.p.deck >= -1).map(({ player, walker }) =>
          ({ id: player.id, at: walker.snowPosition, struggle: player.struggle })),
        hour: clock.hour, jobs: () => jobs.flatMap((p) => p()), defense, snow, sky, gust, eagles,
      });
      outside = { snow, sky, gust };
      besieged(defense);
      routines();
      voices.step(dt);
      for (const h of [...crew.holds, ...hunt.holds]) {
        if (heard.has(h)) continue;
        heard.add(h);
        emit({ is: "caught", at: spot(h.victim), by: h.attacker.skitter ? "skitter" : "zombie" });
      }
    };
  }
  get prey() { return [...this.crew.prey, ...this.hunt.prey]; }
  // Everyone an eagle could swoop on, out in the open.
  get quarries(): Quarry[] {
    const spot = (kind: Quarry["kind"]) => (p: Position): Quarry => ({ victim: p, kind, feet: new T.Vector3(p.x, elevation(p.deck), p.z) });
    return [...this.crew.prey.filter(exposed).map(spot("person")), ...this.hunt.prey.filter(exposed).map(spot("animal"))];
  }
  gunshot(source?: { x: number; z: number }) {
    this.pack.sound("Gunfire", 1, source);
    this.henhouse.gunshot(source);
  }
  save() { return { dogs: this.pack.save(), flock: this.henhouse.save(), crew: this.crew.save() }; }
}
export type Residents = { dogs?: Parameters<Pack["reset"]>[0]; flock?: Parameters<Henhouse["restore"]>[0]; crew?: ReturnType<Crew["save"]> };
