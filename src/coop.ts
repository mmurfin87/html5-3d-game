import {conditionsAt,encounter,weatherState,reactionSeconds,type Sky} from "./animalWeather.ts";
import {record} from "./experiences.ts";
import type {Deposit} from "./snow.ts";
import { spar } from "./animalDisplay.ts";
import { fade, clucks } from "./affection.ts";
import { inReach, type AnimalTarget } from "./petting.ts";
import type { Position, Structure, Walker } from "./ship.ts";
import type { Player } from "./player.ts";
import type { CabDoors } from "./doors.ts";
import * as T from "three";
import { Parts, elevation } from "./model.ts";
import {
  names,
  petBird,
  birdResponse,
  newFlock,
  upgradeFlock,
  settle,
  startle,
  loseBird,
  breakUp,
  living,
  stepFlock,
  type Flock,
  type FlockSound,
} from "./chickens.ts";
import { pens } from "./pen.ts";
import type { Hold } from "./holds.ts";
import type { Snatch } from "./snatch.ts";
import type { Animal } from "./hunt.ts";
import { decks } from "./ship.ts";
import { mixer } from "./audio.ts";
import type { Listener } from "./acoustics.ts";

function chicken(color: number, rooster = false) {
  const p = new Parts(),
    gold = 0xffac26;
  for (const s of [-1, 1]) {
    p.box(0.02, 0.06, s * 0.06, 0.03, 0.12, 0.03, gold);
    p.box(0.05, 0.017, s * 0.06, 0.09, 0.026, 0.04, gold);
    p.box(-0.035, 0.2, s * 0.124, 0.21, 0.12, 0.035, color);
  }
  p.box(0, 0.2, 0, 0.32, 0.22, 0.24, color);
  p.box(-0.17, 0.29, 0, 0.1, 0.17, 0.17, color, 0.52);
  p.box(-0.21, 0.33, 0, 0.06, 0.13, 0.12, 0x42323a, 0.65);
  if (rooster) {
    for (let i = 0; i < 3; i++)
      p.box(
        -0.235 - i * 0.045,
        0.39 - i * 0.05,
        0,
        0.075,
        0.29,
        0.14,
        [0x127570, 0x163649, 0x24998a][i],
        0.5 + i * 0.21,
      );
    p.box(0.12, 0.315, 0, 0.15, 0.23, 0.185, 0xffaf36);
  }
  const body = p.finish(),
    h = new Parts();
  h.box(0, 0, 0, 0.18, 0.19, 0.18, color);
  h.box(0.125, -0.02, 0, 0.09, 0.055, 0.069, gold);
  h.box(0, 0.11, 0, 0.105, 0.056, 0.045, 0xe64330);
  h.box(0.08, -0.078, 0, 0.05, 0.073, 0.04, 0xd23030);
  for (const s of [-1, 1])
    h.box(0.045, 0.02, s * 0.092, 0.032, 0.038, 0.016, 0x261e26);
  if (rooster)
    for (let i = -1; i <= 1; i++)
      h.box(
        i * 0.056,
        0.142 - 0.02 * Math.abs(i),
        0,
        0.046,
        0.085,
        0.065,
        0xe32c18,
      );
  const head = h.finish();
  body.add(head);
  return { body, head };
}
export function coop(vehicle: T.Group, structure: Structure, me: Player, activity?:(title:string)=>void) {
  const root = new T.Group(),
    egg = new T.Mesh(
      new T.SphereGeometry(0.075, 12, 8),
      new T.MeshLambertMaterial({ color: 0xfff1ca }),
    );
  const straw = new Parts(),
    rooster = chicken(0xc85520, true);
  for (const side of [-1, 1]) {
    straw.box(side * 0.29, 0.235, 0, 0.06, 0.14, 0.64, 0x915134);
    straw.box(0, 0.23, side * 0.29, 0.56, 0.13, 0.05, 0x915134);
  }
  straw.box(0, 0.202, 0, 0.54, 0.08, 0.54, 0xffdc69);
  egg.position.set(0.2, 0.32, 0.12);
  egg.scale.y = 1.25;
  const basket = straw.finish();
  basket.add(egg);
  root.add(basket, rooster.body);
  rooster.body.scale.setScalar(1.12);
  rooster.body.rotation.y = Math.PI;
  vehicle.add(root);
  const models = [
    0xfff1d0, 0x635d74, 0xc86133, 0xffdc58, 0xffcc75, 0xffe891, 0xe99b45,
    0xffda71,
  ].map((color) => chicken(color));
  for (const { body } of models) root.add(body);
  const list = document.getElementById("flock")!;
  let flock = newFlock(),
    active = pens(structure.plan)[0],
    next = 0;
  let wasNight: boolean | undefined,
    crowUntil = 0,
    lastTweet = -10,
    lastSquawk = -10;
  const pending = new Map<
    FlockSound,
    { x: number; y: number; z: number; strength: number }
  >();
  function sound(kind: FlockSound, p: { x: number; z: number }, strength = 1) {
    if (kind === "crow") activity?.("Rooster crowing");
    if (kind === "crack") activity?.("A chick hatched");
    if (kind === "tweet" && flock.elapsed - lastTweet < 2.5) return;
    if (kind === "squawk" && flock.elapsed - lastSquawk < 0.65) return;
    if (kind === "tweet") lastTweet = flock.elapsed;
    if (kind === "squawk") lastSquawk = flock.elapsed;
    flock.sounds[kind] = (flock.sounds[kind] ?? 0) + 1;
    if (active) {
      flock.recentSounds.push({
        time: flock.elapsed,
        kind,
        deck: active.deck,
        x: p.x,
        z: p.z,
      });
      if (flock.recentSounds.length > 20) flock.recentSounds.shift();
    }
    pending.set(kind, { x: p.x, y: root.position.y + 0.48, z: p.z, strength });
  }
  const pets = new Map<number, { start: number; strength: number }>();
  function bob(id: number, head: T.Group) {
    const pet = pets.get(id);
    if (!pet) return;
    const age = flock.elapsed - pet.start;
    const lift = pet.strength * fade(age, 2.4 + 0.5 * clucks(pet.strength));
    const nod = Math.sin((2 * Math.PI * age) / 0.21);
    head.position.y += lift * (0.115 + 0.055 * nod);
    head.rotation.z += lift * (0.48 + 0.36 * nod);
  }
  const reactions=names.map(()=>weatherState());
  // Birds face along X, and beat their wings in vain until there is nothing left.
  function flap(hold: Hold<Animal> | Snatch<Animal>, body: T.Group, size: number) {
    hold.brace(body);
    body.position.y -= root.position.y;
    body.rotateY(-Math.PI / 2);
    if (!hold.meal) body.rotation.x += 0.3 * Math.sin(hold.elapsed * 34);
    body.scale.setScalar(size * hold.remains);
  }
  const gone = (hold?: Hold<Animal> | Snatch<Animal>) => hold?.kind === "eagle" && hold.phase === "gone";
  function current(id:number){
    const r=reactions[id].reaction;
    return r && flock.elapsed-r.start<reactionSeconds?r:undefined;
  }
  function position() {
    reactions.forEach((_,i)=>reactions[i]=weatherState());
    pets.clear();
    pending.clear();
    if (!active) return;
    settle(flock, active);
    root.position.y = elevation(active.deck);
    basket.position.set(active.nest.x, 0, active.nest.z);
    const first = active.cells[0];
    rooster.body.position.set(first.x + 0.18, 0.6, first.z - 0.47);
  }
  position();
  // The rooster is bird -1 here, as he is for petting.
  const held = new Map<number, Hold<Animal> | Snatch<Animal>>();
  function quarry(id: number): Animal {
    const self = () => id < 0 ? flock.rooster : flock.birds[id];
    const at = () => id < 0 ? rooster.body.position : flock.birds[id];
    const chick = () => id >= 0 && flock.birds[id].age < 120;
    return {
      name: id < 0 ? "Rusty" : names[id], size: 0.56, spine: 0.16,
      get damage() { return chick() ? 0.5 : 0.28; },
      get effort() { return id < 0 ? 0.14 : 0.05 + 0.06 * flock.birds[id].bold; },
      get x() { return at().x; },
      get z() { return at().z; },
      get deck() { return active?.deck ?? NaN; },
      get health() { return self().health; },
      set health(n) { self().health = n; },
      exposed: () => !!active && !!self() && !self().dead && !held.has(id),
      seized(hold) {
        held.set(id, hold);
        if (id >= 0) breakUp(flock, flock.birds[id]);
        sound("squawk", at());
        // The rest of the flock scatters.
        for (let i = 0; active && i < 3; i++) startle(flock, active, at(), sound);
      },
      freed() { held.delete(id); },
      killed() {
        if (id < 0) flock.rooster.dead = true;
        else loseBird(flock, id, held.get(id)?.kind === "skitter" ? "Skitter" : "Zombie");
        describe();
      },
      finished() { held.delete(id); },
    };
  }
  const prey = [-1, ...names.keys()].map(quarry);
  function label(b: Flock["birds"][number]) {
    const trait =
      b.age < 120
        ? "Chick"
        : b.bold > 0.7
          ? "Feisty"
          : b.social > 0.7
            ? "Friendly"
            : b.social < 0.25
              ? "Solitary"
              : "Curious";
    const best = Math.max(...b.affinity);
    const bond =
      best >= 0.35 ? " · Likes " + names[b.affinity.indexOf(best)] : "";
    const action =
      b.fightUntil > flock.elapsed
        ? "Scuffling with " + names[b.opponent]
        : current(b.id)?.label??b.action;
    const worst = Math.min(...b.affinity);
    return (
      names[b.id] +
      " · " +
      trait +
      " · " +
      action +
      bond +
      (worst < -0.15 ? " · Avoids " + names[b.affinity.indexOf(worst)] : "")
    );
  }
  function describe() {
    list.textContent = active
      ? [
          decks[active.deck] +
            " · Hens & chicks " +
            living(flock).length +
            " / " +
            names.length +
            (flock.brood
              ? " · Egg " + Math.floor((flock.brood / 36) * 100) + "%"
              : ""),
          "Rusty · Rooster · " +
            (flock.rooster.dead ? "Eaten" : wasNight
              ? "Roosting"
              : flock.elapsed < crowUntil
                ? "Crowing"
                : "On watch"),
          ...living(flock).map(label),
          ...flock.journal.recent
            .slice(-3)
            .reverse()
            .map((e) => e.actor + " · " + e.kind + " " + e.other),
        ].join("\n")
      : "Place a Chicken pen in Edit layout to resume the flock.";
  }
  return {
    get pen(){return active;},
    get prey(){return active ? prey.slice(0, flock.birds.length + 1) : [];},
    targets(walker: Walker, heart: (name: string) => void) {
      const targets: AnimalTarget[] = [];
      if (!active || active.deck !== walker.p.deck) return targets;
      const deck = active.deck;
      function add(
        id: number,
        name: string,
        body: T.Group,
        x: number,
        z: number,
      ) {
        if (
          held.has(id) ||
          flock.elapsed - (pets.get(id)?.start ?? -Infinity) < 4 ||
          !inReach(walker.p, { deck, x, z }, walker.doors, true)
        )
          return;
        targets.push({
          name,
          body,
          distance: Math.hypot(walker.p.x - x, walker.p.z - z),
          pet: () => {
            const strength = birdResponse(flock, id);
            if (!petBird(flock, id, me.id)) return;
            pets.set(id, { start: flock.elapsed, strength });
            sound("cluck", { x, z }, strength);
            heart(name);
          },
        });
      }
      for (const b of flock.birds)
        if (!b.dead && b.fightUntil <= flock.elapsed)
          add(b.id, names[b.id], models[b.id].body, b.x, b.z);
      if (!flock.rooster.dead) add(
        -1,
        "Rooster",
        rooster.body,
        rooster.body.position.x,
        rooster.body.position.z,
      );
      return targets;
    },
    // A crew member reaches over the fence to the closest waking bird.
    tend(who: Position & { name: string }, doors: CabDoors) {
      if (!active) return;
      const { deck } = active;
      const bird = flock.birds
        .filter((b) => !b.dead && !held.has(b.id) && b.fightUntil <= flock.elapsed && b.action !== "Sleeping" &&
          inReach(who, { deck, x: b.x, z: b.z }, doors, true))
        .sort((a, b) => Math.hypot(a.x - who.x, a.z - who.z) - Math.hypot(b.x - who.x, b.z - who.z))[0];
      if (!bird) return;
      const strength = birdResponse(flock, bird.id);
      const name = petBird(flock, bird.id, who.name);
      if (!name) return;
      pets.set(bird.id, { start: flock.elapsed, strength });
      sound("cluck", bird, strength * 0.6);
      return name;
    },
    fights() {
      if (!active) return [];
      const deck = decks[active.deck];
      return flock.birds.flatMap((b) =>
        b.id < b.opponent && b.fightUntil > flock.elapsed
          ? [names[b.id] + " vs " + names[b.opponent] + " · " + deck]
          : [],
      );
    },
    save: () => structuredClone(flock),
    restore(save?: Flock) {
      flock = save ? structuredClone(save) : newFlock();
      upgradeFlock(flock);
      wasNight = undefined;
      crowUntil = 0;
      lastTweet = lastSquawk = -10;
      position();
      next = 0;
      describe();
    },
    rebuild() {
      active = pens(structure.plan)[0];
      position();
      describe();
    },
    gunshot(source?: { x: number; z: number }) {
      if (active && source && flock.elapsed - lastSquawk > 3)
        startle(flock, active, source, sound);
    },
    step(dt: number, night: boolean,snow?:Deposit[],sky?:Sky) {
      const dawn = wasNight && !night;
      wasNight = night;
      if (!active) return;
      if (dawn && !flock.rooster.dead) {
        sound("crow", rooster.body.position);
        crowUntil = flock.elapsed + 3.55;
      }
      stepFlock(flock, dt, night, active, sound, held);
      if (!held.has(-1) && !flock.rooster.dead) flock.rooster.health = Math.min(1, flock.rooster.health + 0.004 * dt);
      if(Math.floor(flock.elapsed*4)!==Math.floor((flock.elapsed-dt)*4)){
        for(const b of flock.birds){
          if(b.dead||held.has(b.id)||b.fightUntil>flock.elapsed||!["Roaming","Socializing","Pecking"].includes(b.action))continue;
          const moving=Math.hypot(b.x-b.goal.x,b.z-b.goal.z)>.01;
          const conditions=conditionsAt({deck:active.deck,x:b.x,z:b.z},snow,sky).filter(c=>moving||c.kind!=="snow underfoot");
          if(!conditions.length)continue;
          const r=encounter(reactions[b.id],flock.elapsed,conditions,{
            activity:b.age<120?.8:.5,curiosity:b.social,confidence:b.bold,sensitivity:1-b.bold
          },()=>.5);
          if(!r)continue;
          const actor=names[b.id];
          record(flock.journal,{actor,kind:r.label,other:r.kind,time:flock.elapsed,at:Math.round(b.x)+","+Math.round(b.z),changes:{}},48);
          activity?.(actor+" · "+r.label);
          sound(r.mood==="Dislike"?"squawk":b.age<120?"tweet":"cluck",b);
          if(r.mood==="Dislike"){
            const dry=active.cells.find(c=>!conditionsAt({...c,deck:active!.deck},snow,sky).length);
            if(dry)b.goal={x:dry.x,z:dry.z};
          }
        }
      }
      if (flock.elapsed >= next && list.closest("details")?.open) {
        describe();
        next = flock.elapsed + 0.5;
      }
    },
    listen(ear: Listener) {
      for (const [kind, at] of pending)
        mixer?.poultry(kind, ear, at, at.strength);
      pending.clear();
    },
    render(levels: T.Group[]) {
      root.visible = !!active && levels[active.deck].visible;
      if (!root.visible || !active) return;
      const run = active,
        nest = run.nest;
      const crow = flock.elapsed < crowUntil;
      rooster.head.position.set(
        0.13,
        wasNight
          ? 0.31
          : crow
            ? 0.48
            : 0.405 + 0.014 * Math.sin(flock.elapsed * 3),
        0,
      );
      rooster.head.rotation.z = crow
        ? 0.72 + 0.22 * Math.sin(flock.elapsed * 9)
        : wasNight
          ? -0.6
          : 0.1 * Math.sin(flock.elapsed * 1.5);
      bob(-1, rooster.head);
      const first = run.cells[0], lost = held.get(-1);
      rooster.body.visible = (!flock.rooster.dead || !!lost) && !gone(lost);
      rooster.body.position.set(first.x + 0.18, 0.6, first.z - 0.47);
      rooster.body.rotation.set(0, Math.PI, 0);
      rooster.body.scale.setScalar(1.12);
      if (lost) flap(lost, rooster.body, 1.12);
      egg.visible = flock.brood > 0;
      models.forEach(({ body, head }, i) => {
        const b = flock.birds[i];
        const caught = held.get(i);
        body.visible = !!b && (!b.dead || !!caught) && !gone(caught);
        if (!body.visible) return;
        const target = run.waypoint(b, b.goal);
        const dx = target.x - b.x,
          dz = target.z - b.z,
          walking = Math.hypot(dx, dz) > 0.001;
        const sleep = b.action === "Sleeping" && !walking;
        const scale = 0.48 + 0.52 * Math.min(1, b.age / 120);
        const t = flock.elapsed * 11 + i;
        const peck = b.action === "Pecking" ? 0.5 + 0.5 * Math.sin(t) : 0;
        if (walking) body.rotation.y = Math.atan2(-dz, dx);
        const onNest =
          Math.abs(b.x - nest.x) < 0.29 && Math.abs(b.z - nest.z) < 0.29;
        body.position.set(b.x, onNest ? 0.25 : 0.17, b.z);
        body.scale.setScalar(
          scale *
            Math.min(
              1,
              Math.sqrt((run.cells.length * 1.8) / flock.birds.length),
            ),
        );
        body.rotation.x = walking ? 0.18 * Math.sin(t) : 0;
        body.rotation.z = sleep ? 0 : -0.25 * peck;
        if (b.fightUntil > flock.elapsed) {
          const rival = flock.birds[b.opponent];
          const { leap, recoil, twist } = spar(
            b.fightUntil - flock.elapsed,
            b.action === "Chasing",
          );
          body.rotation.y = Math.atan2(b.z - rival.z, rival.x - b.x);
          body.position.y += 0.47 * leap + 0.11 * recoil;
          body.translateX(0.14 * (leap - recoil));
          body.rotation.z = 0.49 * leap - 0.35 * recoil;
          body.rotation.x = 0.48 * twist;
        }
        head.rotation.z = -peck * 0.8;
        head.position.set(
          sleep ? 0.07 : 0.13 + 0.09 * peck,
          sleep ? 0.27 : 0.35 - 0.19 * peck + 0.01 * Math.sin(t * 0.3),
          0,
        );
        const r=current(i);
        if(r && b.fightUntil<=flock.elapsed && !sleep && !onNest){
          const age=flock.elapsed-r.start;
          const f=fade(age,reactionSeconds);
          if(r.mood==="Play")body.position.y+=f*.26*Math.abs(Math.sin(age*5));
          if(r.mood==="Dislike")body.rotation.x+=f*.38*Math.sin(age*21);
          if(r.mood==="Inspect")head.rotation.z+=f*(r.kind==="snow underfoot"?-.65:.65)*Math.abs(Math.sin(age*4));
        }
        if (b.fightUntil <= flock.elapsed) bob(i, head);
        if (caught) flap(caught, body, body.scale.x);
      });
    },
  };
}
