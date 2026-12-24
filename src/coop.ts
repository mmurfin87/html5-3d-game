import {reactionSeconds} from "./animalWeather.ts";
import { spar } from "./animalDisplay.ts";
import { fade, clucks } from "./affection.ts";
import type { AnimalTarget } from "./petting.ts";
import type { Position, Walker } from "./ship.ts";
import * as T from "three";
import { Parts, elevation } from "./model.ts";
import { names, living, type Flock, type FlockSound } from "./chickens.ts";
import type { Henhouse } from "./henhouse.ts";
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
// Draws one vehicle's flock.
export function coop(vehicle: T.Group, house: Henhouse) {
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
  let next = 0;
  const pending = new Map<
    FlockSound,
    { x: number; y: number; z: number; strength: number }
  >();
  const { pets, held, reactions } = house;
  function bob(id: number, head: T.Group) {
    const { flock } = house;
    const pet = pets.get(id);
    if (!pet) return;
    const age = flock.elapsed - pet.start;
    const lift = pet.strength * fade(age, 2.4 + 0.5 * clucks(pet.strength));
    const nod = Math.sin((2 * Math.PI * age) / 0.21);
    head.position.y += lift * (0.115 + 0.055 * nod);
    head.rotation.z += lift * (0.48 + 0.36 * nod);
  }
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
    const { flock } = house;
    const r=reactions[id].reaction;
    return r && flock.elapsed-r.start<reactionSeconds?r:undefined;
  }
  function label(b: Flock["birds"][number]) {
    const { flock } = house;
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
    const { flock, pen } = house;
    list.textContent = pen
      ? [
          decks[pen.deck] +
            " · Hens & chicks " +
            living(flock).length +
            " / " +
            names.length +
            (flock.brood
              ? " · Egg " + Math.floor((flock.brood / 36) * 100) + "%"
              : ""),
          "Rusty · Rooster · " +
            (flock.rooster.dead ? "Eaten" : house.roosting
              ? "Roosting"
              : flock.elapsed < house.crowUntil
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
  describe();
  return {
    targets(walker: Walker, pet: (name: string) => void): AnimalTarget[] {
      return house.reachable(walker.p, walker.doors).map(({ id, name, x, z }) => ({
        name, body: (id < 0 ? rooster : models[id]).body, distance: Math.hypot(walker.p.x - x, walker.p.z - z), pet: () => pet(name),
      }));
    },
    // After loading or changing the layout.
    refresh() {
      pending.clear();
      next = 0;
      describe();
    },
    hear(kind: FlockSound, at: Position, strength: number) {
      pending.set(kind, { x: at.x, y: elevation(at.deck) + 0.48, z: at.z, strength });
    },
    step() {
      const { flock, pen } = house;
      if (!pen || flock.elapsed < next || !list.closest("details")?.open) return;
      describe();
      next = flock.elapsed + 0.5;
    },
    listen(ear: Listener) {
      for (const [kind, at] of pending)
        mixer?.poultry(kind, ear, at, at.strength);
      pending.clear();
    },
    render(levels: T.Group[]) {
      const { flock, pen: run } = house;
      root.visible = !!run && levels[run.deck].visible;
      if (!root.visible || !run) return;
      const { nest } = run;
      root.position.y = elevation(run.deck);
      basket.position.set(nest.x, 0, nest.z);
      const crow = flock.elapsed < house.crowUntil, wasNight = house.roosting;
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
      const { perch } = house, lost = held.get(-1);
      rooster.body.visible = (!flock.rooster.dead || !!lost) && !gone(lost);
      rooster.body.position.set(perch.x, 0.6, perch.z);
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
