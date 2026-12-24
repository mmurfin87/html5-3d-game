import {coatView,pawTrail} from "./coatView.ts";
import {shakeSeconds} from "./petCoat.ts";
import {reactionSeconds,type Sky} from "./animalWeather.ts";
import { fillRows, meter, pct } from "./inspector.ts";
import { spar, exchange, rubSeconds } from "./animalDisplay.ts";
import { fade } from "./affection.ts";
import { refugeSeconds } from "./refuges.ts";
import { pillowAt } from "./lounge.ts";
import * as T from "three";
import { elevation, Parts } from "./model.ts";
import { article } from "./struggle.ts";
import { mixer } from "./audio.ts";
import { isCat, Pack, type Defense } from "./dogs.ts";
import type { Deposit } from "./snow.ts";
import { decks, type Walker } from "./ship.ts";
import type { Send } from "./commands.ts";
import type { Player } from "./player.ts";
import type { World } from "./world.ts";
import type { Strike } from "./severe.ts";
import { strikeDistance } from "./thunder.ts";

const fur = [0x596377, 0xe9ac58, 0xb45132, 0xf2a149, 0x424759],
  collars = [0x54debe, 0xff7180, 0x69bdff, 0x68e8c4, 0xda94fc];
const sizes = [1, 0.78, 0.92, 0.75, 0.71];
const cube = new T.BoxGeometry();

function model(i: number) {
  // Batch rigid markings with the torso. Legs and tails keep their own pivots.
  const rigid = new Parts();
  function part(color:number,x:number,y:number,z:number,w:number,h:number,l:number,roll=0) {
    rigid.box(x,y,z,w,h,l,color,roll);
  }
  function finish() {
    const coat = rigid.finish(new T.MeshStandardMaterial());
    for (const mesh of coat.children) mesh.castShadow = true;
    body.add(coat);
    body.scale.setScalar(sizes[i]);
  }
  const body = new T.Group(),
    cream = 0xffead1,
    black = 0x241d20;
  function movingPart(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
  ) {
    const m = new T.Mesh(cube, new T.MeshStandardMaterial({ color }));
    m.position.set(x, y, z);
    m.scale.set(w, h, l);
    body.add(m);
    m.castShadow = true;
    return m;
  }
  if (isCat(i)) {
    const coat = fur[i],
      mark = i === 3 ? 0xa04925 : 0x161b2a;
    part(coat, 0, 0.235, 0, 0.213, 0.205, 0.415);
    part(cream, 0, 0.25, 0.166, 0.165, 0.194, 0.11);
    part(collars[i], 0, 0.342, 0.155, 0.218, 0.041, 0.15);
    part(coat, 0, 0.437, 0.212, 0.263, 0.212, 0.22);
    part(cream, 0, 0.398, 0.32, 0.144, 0.082, 0.041);
    part(0xef968c, 0, 0.423, 0.347, 0.044, 0.027, 0.025);
    const legs = [];
    for (const s of [-1, 1]) {
      part(
        i === 3 ? 0x96edaa : 0xffce60,
        s * 0.066,
        0.461,
        0.325,
        0.055,
        0.05,
        0.014,
      );
      part(black, s * 0.066, 0.461, 0.335, 0.018, 0.042, 0.009);
      const ear = new T.Mesh(
        new T.ConeGeometry(0.095, 0.16, 4),
        new T.MeshStandardMaterial({ color: coat }),
      );
      ear.position.set(s * 0.092, 0.583, 0.212);
      ear.rotation.z = -s * 0.18;
      ear.scale.z = 0.65;
      body.add(ear);
      part(0xe89688, s * 0.094, 0.556, 0.257, 0.055, 0.056, 0.014);
      for (const z of [-0.14, 0.14])
        legs.push(movingPart(cream, s * 0.069, 0.104, z, 0.063, 0.208, 0.079));
      for (const y of [0.392, 0.41])
        part(cream, s * 0.119, y, 0.342, 0.126, 0.007, 0.008,
          s * (y - 0.401) * 14);
    }
    for (const z of [-0.14, -0.04, 0.06])
      part(mark, 0, 0.34, z, 0.194, 0.016, 0.034);
    const tail = new T.Group();
    body.add(tail);
    tail.position.set(0, 0.24, -0.19);
    for (const [y, z, angle, color] of [
      [0.089, -0.069, -0.65, coat],
      [0.25, -0.134, -0.1, coat],
      [0.39, -0.121, 0.34, mark],
      [0.456, -0.077, 0.9, cream],
    ]) {
      const tuft = movingPart(color, 0, y, z, 0.056, y > 0.44 ? 0.102 : 0.19, 0.056);
      tail.add(tuft);
      tuft.rotation.x = angle;
    }
    finish();
    return { body, legs, tail };
  }
  part(fur[i], 0, 0.26, 0, 0.26, 0.23, 0.48);
  part(cream, 0, 0.26, 0.18, 0.24, 0.24, 0.16);
  part(collars[i], 0, 0.37, 0.18, 0.275, 0.055, 0.19);
  part(fur[i], 0, 0.46, 0.23, 0.3, 0.235, 0.25);
  part(cream, 0, 0.43, 0.36, 0.17, 0.12, 0.13);
  part(black, 0, 0.46, 0.425, 0.09, 0.055, 0.04);
  const legs = [];
  for (const side of [-1, 1]) {
    part(black, side * 0.083, 0.495, 0.36, 0.037, 0.046, 0.018);
    part(
      i === 1 ? 0x964920 : black,
      side * 0.14,
      i === 1 ? 0.475 : 0.596,
      0.19,
      0.078,
      i === 1 ? 0.21 : 0.135,
      0.12,
      side * (i === 1 ? 0.16 : -0.22),
    );
    for (const z of [-0.16, 0.16]) {
      const leg = movingPart(cream, side * 0.088, 0.11, z, 0.079, 0.22, 0.09);
      legs.push(leg);
    }
  }
  const tail = new T.Group();
  body.add(tail);
  tail.position.set(0, 0.29, -0.21);
  const tip = movingPart(fur[i], 0, 0.09, -0.067, 0.069, 0.25, 0.071);
  tail.add(tip);
  tip.rotation.x = -0.66;
  finish();
  return { body, legs, tail };
}
export function companions(
  vehicle: T.Group,
  walker: Walker,
  world: World,
  me: Player,
  send: Send,
  flock: () => import("./chickens.ts").Flock,
  activity:(title:string,pet:number,partner?:number)=>void=()=>{},
) {
  const player = walker.p,
    pack = new Pack(walker.doors),
    root = new T.Group(),
    models = fur.map((_, i) => model(i));
  const coats=models.map(({body},i)=>coatView(body,isCat(i)));
  const trail=pawTrail(root);
  let generation=pack.tasks;
  pack.onPrint=(p,yaw,wet,cat)=>trail.add(p,yaw,wet,cat,pack.time);
  pack.onShake=(i,flakes)=>{
    activity(pack.dogs[i].name+(flakes?" shakes off snow":" shakes off water"),i);
    for(let j=0;j<9;j++)mixer?.hit(1100+700*(j%2),.13*(1-j/12),.17,true,j*.21);
  };
  vehicle.add(root);
  for (const m of models) root.add(m.body);
  const panel = document.getElementById("petInspector")!;
  const toggle = document.getElementById("pets")!;
  const toast = document.getElementById("petNotice")!;
  const readout = document.getElementById("petReadout")!;
  const exportButton =
    document.querySelector<HTMLButtonElement>("#exportBehavior")!;
  const status = document.getElementById("exportStatus")!;
  const report = document.querySelector<HTMLTextAreaElement>("#behaviorText")!;
  report.onkeydown = (event) => event.stopPropagation();
  exportButton.onclick = async () => {
    const text = pack.behaviorReport(flock());
    report.hidden = true;
    report.value = "";
    exportButton.disabled = true;
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Animal behavior copied.";
    } catch {
      status.textContent =
        "Clipboard unavailable. Copy the selected report below.";
      report.hidden = false;
      report.value = text;
      report.focus();
      report.select();
    } finally {
      exportButton.disabled = false;
      status.scrollIntoView({ block: "nearest" });
    }
  };
  toggle.onclick = () => key("F7");
  document.getElementById("closePets")!.onclick = () => key("F7");
  document.getElementById("nextDog")!.onclick = () => key("BracketRight");
  document.getElementById("callDogs")!.onclick = () => key("KeyJ");
  document.getElementById("petDog")!.onclick = () => key("KeyK");
  let selected = 0,
    until = 0,
    refresh = 0,
    last: Strike | undefined;
  let nextWeather=0;
  pack.weatherNotice=(i,r)=>{
    if(pack.time<nextWeather||pack.time<until)return;
    nextWeather=pack.time+10;
    const message=pack.dogs[i].name+" · "+r.label;
    activity(message,i);
    toast.textContent=message;
    toast.hidden=false;
    until=pack.time+reactionSeconds;
    if(isCat(i))mixer?.meow(i);
    else if(r.mood==="Play")mixer?.bark(i);
  };
  pack.meow = (i) => mixer?.meow(i);
  pack.chaseNotice = (dog, cat, site) => {
    const hunter=pack.dogs.findIndex(d=>d.name===dog);
    activity(dog+" chases "+cat,pack.dogs.findIndex(d=>d.name===cat),hunter);
    mixer?.bark(hunter);
    toast.textContent =
      dog + " chased " + cat + "! · " + decks[site.entry.deck];
    toast.hidden = false;
    until = pack.time + 6;
  };
  pack.dispute = (i, j, kind) => {
    activity(pack.dogs[i].name+(kind==="Scuffle"?" vs ":" warns off ")+pack.dogs[j].name,i,j);
    if (isCat(i)) mixer?.meow(i);
    else mixer?.bark(i);
    if (kind === "Scuffle") return;
    toast.textContent = pack.dogs[i].name + " warns off " + pack.dogs[j].name;
    toast.hidden = false;
    until = pack.time + 6;
  };
  pack.alert = (i, deck, x) => {
    activity(pack.dogs[i].name+" spots a zombie",i);
    mixer?.bark(i);
    toast.textContent =
      pack.dogs[i].name +
      " barks! Zombie aboard · " +
      (deck === -1 && Math.abs(x) > 6 ? (x < 0 ? "Port" : "Starboard") + " catwalk" : deck === -1 ? "Engineering" : (decks[deck] ?? "Stairs"));
    toast.hidden = false;
    until = pack.time + 7;
  };
  function notify(message: string) {
    toast.textContent = message;
    toast.hidden = false;
    until = pack.time + 4;
  }
  function key(code: string, index?: number) {
    if (code === "F7") {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) readout.scrollTop = 0;
    } else if (code === "BracketRight" && !panel.hidden) {
      selected = (selected + 1) % models.length;
      readout.scrollTop = 0;
    } else if (code === "KeyJ" || code === "KeyK") {
      let message = "Return aboard to interact with your pets";
      if (player.deck >= -1) {
        if (code === "KeyJ") {
          send({ do: "call" });
          message = "Called the dogs and cats";
        } else {
          const pet = me.struggle.active ? undefined : index ?? pack.pettable(player);
          message = "Get close to a pet or wait for its next activity";
          if (pet !== undefined) {
            message = "";
            send({ do: "pet", name: pack.dogs[pet].name });
          }
        }
      }
      if (message) notify(message);
    } else return false;
    if (!panel.hidden) inspect();
    refresh = 0;
    return true;
  }
  const field = (id: string) => document.getElementById("pet" + id)!;
  const rows = (id: string, values: string[][]) => fillRows(field(id), values);
  const meters = ["Health", "Energy", "Fear", "Wants company", "Wants to explore"].map(
    (label) => meter(field("Vitals"), label),
  );
  function spot(id: string) {
    const [deck, cell] = id.includes(":") ? id.split(":") : ["0", id];
    return (
      (deck === "-1" ? "Engineering" : (decks[Number(deck)] ?? "Stairs")) +
      " (" +
      cell +
      ")"
    );
  }
  const change = (n: number) =>
    n === 0 ? "No change" : (n > 0 ? "+" : "") + (n * 100).toFixed(2) + " pts";
  const who = (text: string) => world.describe(text, me);
  function inspect() {
    const i = selected,
      d = pack.dogs[i],
      t = pack.tasks[i];
    if (!d) return;
    if (field("Name").textContent !== d.name) {
      field("Name").textContent = d.name;
      panel.style.setProperty(
        "--fur",
        "#" + fur[i].toString(16).padStart(6, "0"),
      );
      panel.style.setProperty(
        "--collar",
        "#" + collars[i].toString(16).padStart(6, "0"),
      );
      field("Ears").setAttribute(
        "d",
        isCat(i)
          ? "M8 15L9 3L19 13ZM21 13L31 3L32 15Z"
          : i === 1
            ? "M5 12h6v15H5zm24 0h6v15h-6z"
            : "M9 5l9 9H9zm22 0v9h-9z",
      );
    }
    field("Deck").textContent =
      (isCat(i) ? "Cat · " : "Dog · ") +
      (d.dead ? "Remembered" : d.deck === -1 ? "Engineering" : (decks[d.deck] ?? "Stairs"));
    const activity = who({
      Rest: t.arrived
        ? pillowAt(d, pack.map.plan)
          ? "Napping on a pillow"
          : "Resting"
        : "Looking for a resting spot",
      Sniff: "Sniffing around",
      Survey: "Looking around",
      Lookout: t.shelter ? "Watching from a cat tree" : "Heading to a cat tree",
      Chase: "Chasing " + t.target,
      Escape: "Running from " + t.target,
      Perch: "Safe on a cat tree",
      Hide: "Hiding under a table",
      Watch: t.arrived ? "Watching the chickens" : "Heading to the chicken pen",
      Wander: "Exploring the ship",
      Approach: (t.arrived ? "Relaxing with " : "Walking over to ") + t.target,
      Follow: "Following " + t.target,
      Investigate:
        t.target === "Call"
          ? t.arrived
            ? "Answered your call"
            : "Coming when called"
          : "Checking out gunfire",
      Retreat: t.defending ? "Backing away from a zombie" : "Moving to safety",
      Attack: "Defending against a zombie",
    }[t.action]);
    field("Activity").textContent =
      d.dead ? "Killed by a boarder" : t.held ? t.held.kind === "eagle" && !t.held.latched ? "Carried off by an eagle" : "Caught by " + article(t.held.kind) + "!"
        : pack.time < t.displayUntil
        ? t.display
        : pack.time-t.shakeStart<shakeSeconds ? "Shaking off "+(t.shakeSnow>t.shakeWater?"snow":"water")
        : t.weather.reaction&&pack.time-t.weather.reaction.start<reactionSeconds&&!t.defending&&!t.shelter&&!(t.action==="Rest"&&t.arrived) ? t.weather.reaction.label+" · "+activity : t.waiting
          ? "Waiting for a clear route"
          : activity;
    field("Activity").classList.toggle("alert", d.dead || !!t.held || t.defending || t.waiting);
    field("Nearby").textContent = d.dead ? "Lost, but not forgotten" : t.noticed.length
      ? "Nearby · " + t.noticed.map(who).join(", ")
      : "No companions nearby";
    [d.health, d.energy, d.fear, d.social, d.explore].forEach((v, j) => meters[j](v));
    const p = pack.personality(i);
    rows("Traits", [
      ["Confidence", pct(p.confidence)],
      ["Sociability", pct(p.sociability)],
      ["Curiosity", pct(p.curiosity)],
      ["Sensitivity", pct(p.sensitivity)],
      ["Activity", pct(p.activity)],
    ]);
    rows("Bonds", [
      ["Name", "Familiarity", "Affection", "Trust"],
      ...Object.entries(d.bonds).map(([id, b]) => [
        who(id),
        pct(b.familiarity),
        pct(b.affection),
        pct(b.trust),
      ]),
    ]);
    const best = Object.entries(d.places)
      .filter(([, v]) => v.familiarity > 0)
      .sort((a, b) => b[1].comfort - a[1].comfort)[0];
    const history = d.history
      .slice(0, 5)
      .map((h) => [
        h.action === "Pet"
          ? who("Affection for " + h.target)
          : h.action === "Habituate"
            ? "Fear of " + h.target.toLowerCase()
            : h.action === "Rest"
              ? "Comfort · " + spot(h.target)
              : h.action + " · " + who(h.target),
        pct(h.before) + " → " + pct(h.after),
      ]);
    const territory = pack.territory(i);
    rows("Learning", [
      ["Home turf", territory ? spot(territory.tile) : "Still settling in"],
      ...(history.length ? history : [["No experiences recorded yet"]]),
      [
        "Favorite spot",
        best ? spot(best[0]) + " · " + pct(best[1].comfort) : "Still exploring",
      ],
      ["Thunder risk", pct(d.sounds.Thunder.danger)],
      ["Gunfire risk", pct(d.sounds.Gunfire.danger)],
      ["Confidence change", change(d.confidence)],
      ["Sociability change", change(d.sociability)],
    ]);
    rows("Scores", [
      ["Position", d.x.toFixed(1) + ", " + d.z.toFixed(1)],
      ["Last decision", "Score"],
      ...t.choices
        .filter((v, j, a) => a.findIndex((c) => c.action === v.action) === j)
        .map((v) => [
          v.action +
            " · " +
            (v.target.includes(",") ? spot(v.target) : who(v.target)),
          v.score.toFixed(2),
        ]),
    ]);
  }
  const baseYaw = models.map(() => 0);
  function step(
    dt: number,
    day: number,
    strike: Strike,
    road: number,
    defense: Defense,
    snow: Deposit[],sky?:Sky,
  ) {
    if (last !== strike && strike.time >= 0) {
      const m = strikeDistance(
        { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0 },
        strike,
        road,
      );
      pack.sound("Thunder", strike.intensity / (1 + m / 800));
    }
    last = strike;
    if(generation!==pack.tasks){trail.clear();generation=pack.tasks;}
    pack.step(dt, [{ ...walker.snowPosition, name: me.id }], day, defense, snow,sky);
    models.forEach(({ body, legs, tail }, i) => {
      const d = pack.dogs[i],
        t = pack.tasks[i];
      body.visible = !!d && (!d.dead || !!t.held);
      if (!body.visible) return;
      if (t.held) {
        // Kick and thrash until the fight is lost.
        t.held.brace(body);
        const alive = !t.held.meal;
        body.scale.setScalar(sizes[i] * t.held.remains);
        legs.forEach((leg, j) => (leg.rotation.x = alive ? 0.8 * Math.sin(pack.time * 26 + j * 1.7) : 0.3));
        tail.rotation.x = -1.2;
        tail.rotation.z = 0;
        baseYaw[i] = body.rotation.y;
        return;
      }
      body.scale.setScalar(sizes[i]);
      body.rotation.order = "XYZ";
      const scale = sizes[i],
        dispute = pack.time < t.displayUntil,
        rest = !dispute && t.action === "Rest" && t.arrived > 0;
      body.position.set(
        d.x,
        elevation(pack.height(i)) + (pillowAt(d, pack.map.plan) ? 0.165 : 0.025),
        d.z,
      );
      body.rotation.y = baseYaw[i];
      body.rotation.z = 0;
      if (t.moving && t.waypoint)
        body.rotation.y = Math.atan2(t.waypoint.x - d.x, t.waypoint.z - d.z);
      if (isCat(i) && t.action === "Watch" && t.arrived && t.goal) {
        const pen = pack.watch.get(t.goal);
        if (pen)
          body.rotation.y =
            Math.atan2(pen.x - d.x, pen.z - d.z) +
            0.17 * Math.sin(pack.time * 2);
      }
      const bite = Math.sin(
        Math.PI * Math.min(1, (pack.time - t.lastBite) / 0.72),
      );
      const bark =
        Math.sin(3 * Math.PI * Math.min(1, (pack.time - t.lastBark) / 1.15)) **
        2;
      if (bite > 0.001) {
        body.rotation.y = t.facing;
        body.translateZ(0.28 * bite);
      }
      body.rotation.x = 0.28 * bite - 0.25 * bark;
      if (dispute) {
        const remaining = t.displayUntil - pack.time;
        const { leap, recoil, twist } = spar(remaining, t.challenger);
        body.rotation.y = t.facing + 0.18 * twist;
        body.rotation.x = -0.32 * leap + 0.16 * recoil;
        body.rotation.z = 0.16 * twist;
        const fighting = t.display === "Scuffle";
        body.position.y += (fighting ? 0.34 : 0.12) * leap;
        body.translateZ((fighting ? 0.22 : 0.09) * (leap - recoil));
        if (
          exchange(remaining, dt) &&
          t.challenger === (Math.floor(remaining) % 2 === 0)
        ) {
          if (isCat(i)) mixer?.meow(i);
          else mixer?.bark(i);
        }
      }
      body.scale.y =
        scale * ((rest ? 0.55 : 1) + 0.018 * Math.sin(3 * pack.time + i));
      if (t.arrived && !dispute) {
        if (t.action === "Sniff") {
          body.rotation.x = 0.35 + 0.2 * Math.sin(pack.time * 9);
          body.rotation.y = t.facing + 0.75 * Math.sin(pack.time * 2);
        }
        if (t.action === "Survey")
          body.rotation.y = t.facing + 1.1 * Math.sin(pack.time * 1.2);
        if (t.action === "Approach") body.scale.y *= 0.82;
      }
      legs.forEach(
        (leg, j) =>
          (leg.rotation.x = t.moving
            ? Math.sin(13 * pack.time) * (j === 0 || j === 3 ? 0.5 : -0.5)
            : 0),
      );
      baseYaw[i] = body.rotation.y;
      const age = pack.time - t.lastPet;
      const joy =
        dispute || t.defending || t.shelter || t.action === "Escape"
          ? 0
          : t.delight * fade(age, 3.5 + 3 * t.delight);
      const wag = joy ? Math.sin(age * (12 + 13 * t.delight)) : 0;
      tail.rotation.z =
        wag * joy * 1.35 + (1 - joy) * 0.25 * Math.sin(pack.time * 6);
      if (joy && !isCat(i)) {
        body.rotation.z = 0.17 * joy * wag;
        body.rotation.x -= 0.14 * joy;
        body.position.y += 0.1 * joy * Math.abs(wag);
      }
      tail.rotation.x = -d.fear * 2;
      if (isCat(i)) {
        tail.rotation.x = rest ? -1.23 : -0.23 - d.fear;
        tail.rotation.z =
          (rest ? 0.1 : 0.36) *
          Math.sin(pack.time * (t.action === "Watch" ? 5 : 2) + i);
        if (joy) {
          tail.rotation.x += 0.35 * joy;
          tail.rotation.z += 0.24 * joy * Math.sin(age * 8);
          const dx = player.x - d.x,
            dz = player.z - d.z,
            r = Math.hypot(dx, dz);
          if (!t.moving && r > 0.01 && r < 1.35 && player.deck === d.deck) {
            const rub = fade(age, rubSeconds) * Math.min(1, t.delight * 1.65);
            const turn = Math.atan2(dx, dz) + Math.PI / 2 - baseYaw[i];
            body.rotation.y += rub * Math.atan2(Math.sin(turn), Math.cos(turn));
            const lean =
              rub * Math.min(Math.max(0, r - 0.29), 0.24 + 0.62 * t.delight);
            const brush = 0.25 * joy * rub * Math.sin(5 * age);
            body.position.x += (dx * lean + dz * brush) / r;
            body.position.z += (dz * lean - dx * brush) / r;
            body.rotation.z = 0.21 * joy * rub;
            body.scale.y *= 1 + 0.13 * joy * rub;
          }
        }
        const site = t.shelter;
        if (site) {
          const elapsed =
            t.action === "Lookout" ? pack.time - t.climbedAt : t.age;
          const amount = Math.min(
            1,
            elapsed / 1.15,
            Math.max(0, (refugeSeconds - elapsed) / 1.15),
          );
          const f = amount * amount * (3 - 2 * amount);
          const dx = site.furniture.x - d.x,
            dz = site.furniture.z - d.z;
          body.position.x += dx * f;
          body.position.z += dz * f;
          body.rotation.y =
            Math.atan2(dx, dz) +
            Math.PI * Math.min(1, Math.max(0, (elapsed - 1.05) * 2));
          if (site.kind === "tree") {
            body.position.y += 1.07 * f + 0.54 * Math.sin(Math.PI * f);
          } else {
            body.scale.y *= 1 - 0.38 * f;
            tail.rotation.x = -1.15 * f;
          }
        }
      }
      const reaction=t.weather.reaction;
      const shakeAge=pack.time-t.shakeStart;
      coats[i](d.coat,shakeAge,t.shakeSnow,t.shakeWater);
      if(shakeAge<shakeSeconds&&!dispute&&!t.defending&&!t.shelter&&!["Escape","Chase"].includes(t.action)){
        const f=fade(shakeAge,shakeSeconds);
        body.rotation.z+=.34*f*Math.sin(shakeAge*25);
        body.rotation.y+=.48*f*Math.cos(shakeAge*25);
        tail.rotation.z+=.85*f*Math.sin(shakeAge*25-1);
      }else if(reaction && pack.time-reaction.start<reactionSeconds && !rest && !joy&&!t.defending&&!dispute&&!t.shelter&&!["Escape","Chase"].includes(t.action)){
        const elapsed=pack.time-reaction.start;
        const f=fade(elapsed,reactionSeconds);
        const bounce=Math.max(0,Math.sin(elapsed*6));
        if(reaction.mood==="Play"){
          body.position.y+=.29*f*bounce;
          body.rotation.x-=.28*f*bounce;
          tail.rotation.z+=f*Math.sin(elapsed*16);
          legs.forEach((leg,j)=>leg.rotation.x+=f*bounce*(j%2?.65:-.65));
        }else if(reaction.mood==="Dislike"){
          body.rotation.z+=f*.24*Math.sin(elapsed*24);
          body.scale.y*=1-.22*f;
          tail.rotation.x-=.85*f;
        }else{
          body.rotation.x+=f*(reaction.kind==="snow underfoot"?.32:-.23);
          body.rotation.y+=f*.55*Math.sin(elapsed*3);
        }
      }
    });
    if (pack.time >= until) toast.hidden = true;
    if (!panel.hidden && pack.time >= refresh) {
      inspect();
      refresh = pack.time + 0.25;
    }
  }
  return {
    position:(i:number)=>models[i].body.position,
    fights() {
      return pack.tasks.flatMap((t, i) =>
        t.challenger && t.display === "Scuffle" && t.displayUntil > pack.time
          ? [
              pack.dogs[i].name +
                " vs " +
                pack.dogs[t.rival].name +
                " · " +
                (decks[pack.dogs[i].deck] ?? "Engineering"),
            ]
          : [],
      );
    },
    targets() {
      return pack.dogs.flatMap((d, i) =>
        pack.canPet(player, i)
          ? [
              {
                name: d.name,
                body: models[i].body,
                distance: Math.hypot(player.x - d.x, player.z - d.z),
                pet: () => {
                  key("KeyK", i);
                },
              },
            ]
          : [],
      );
    },
    // This player has petted a dog, cat or bird.
    heart(name: string) {
      const pet = pack.dogs.findIndex((d) => d.name === name);
      if (pet >= 0 && isCat(pet)) mixer?.purr(pack.tasks[pet].delight);
      notify("♥  " + name);
    },
    visibility(levels: T.Group[]) {
      trail.show(pack.time,levels);
      models.forEach(({ body }, i) => {
        const dog = pack.dogs[i];
        body.visible = !!dog && (!dog.dead || !!pack.tasks[i].held);
        if (body.visible) {
          const { held } = pack.tasks[i], height = pack.height(i);
          if (held?.kind === "eagle" && !held.latched) {
            body.visible = held.phase !== "gone";
            return;
          }
          body.visible = height < 0 || levels[Math.floor(height)].visible;
        }
      });
    },
    key,
    step,
    pack,
    restore(save: Parameters<Pack["reset"]>[0], strike: Strike) {
      last = strike;
      pack.reset(save);
      nextWeather=0;
      report.hidden = true;
      report.value = status.textContent = "";
      refresh = until = 0;
    },
  };
}
