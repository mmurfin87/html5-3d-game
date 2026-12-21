import * as T from "three";
import { elevation } from "./model.ts";
import { mixer } from "./audio.ts";
import { Pack, type Defense } from "./dogs.ts";
import { decks, type Walker } from "./ship.ts";
import type { Strike } from "./severe.ts";
import { strikeDistance } from "./thunder.ts";

const fur = [0x596377, 0xe9ac58, 0xb45132],
  collars = [0x54debe, 0xff7180, 0x69bdff];
const cube = new T.BoxGeometry();
function model(i: number) {
  const body = new T.Group(),
    cream = 0xffead1,
    black = 0x241d20;
  function part(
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
  part(fur[i], 0, 0.26, 0, 0.26, 0.23, 0.48);
  part(cream, 0, 0.26, 0.18, 0.24, 0.24, 0.16);
  part(collars[i], 0, 0.37, 0.18, 0.275, 0.055, 0.19);
  part(fur[i], 0, 0.46, 0.23, 0.3, 0.235, 0.25);
  part(cream, 0, 0.43, 0.36, 0.17, 0.12, 0.13);
  part(black, 0, 0.46, 0.425, 0.09, 0.055, 0.04);
  const legs = [];
  for (const side of [-1, 1]) {
    part(black, side * 0.083, 0.495, 0.36, 0.037, 0.046, 0.018);
    const ear = part(
      i === 1 ? 0x964920 : black,
      side * 0.14,
      i === 1 ? 0.475 : 0.596,
      0.19,
      0.078,
      i === 1 ? 0.21 : 0.135,
      0.12,
    );
    ear.rotation.z = side * (i === 1 ? 0.16 : -0.22);
    for (const z of [-0.16, 0.16]) {
      const leg = part(cream, side * 0.088, 0.11, z, 0.079, 0.22, 0.09);
      legs.push(leg);
    }
  }
  const tail = new T.Group();
  body.add(tail);
  tail.position.set(0, 0.29, -0.21);
  const tip = part(fur[i], 0, 0.09, -0.067, 0.069, 0.25, 0.071);
  tail.add(tip);
  tip.rotation.x = -0.66;
  body.scale.setScalar([1, 0.78, 0.92][i]);
  return { body, legs, tail };
}
const pct = (x: number) => Math.round(x * 100);
export function companions(vehicle: T.Group, walker: Walker) {
  const player = walker.p,
    pack = new Pack(walker.doors),
    root = new T.Group(),
    models = fur.map((_, i) => model(i));
  vehicle.add(root);
  for (const m of models) root.add(m.body);
  const panel = document.getElementById("petInspector")!;
  const toggle = document.getElementById("pets")!;
  const toast = document.getElementById("petNotice")!;
  const readout = document.getElementById("petReadout")!;
  toggle.onclick = () => key("F7");
  document.getElementById("closePets")!.onclick = () => key("F7");
  document.getElementById("nextDog")!.onclick = () => key("BracketRight");
  document.getElementById("callDogs")!.onclick = () => key("KeyJ");
  document.getElementById("petDog")!.onclick = () => key("KeyK");
  let selected = 0,
    until = 0,
    refresh = 0,
    last: Strike | undefined;
  pack.alert = (i, deck) => {
    mixer?.bark(i);
    toast.textContent =
      pack.dogs[i].name +
      " barks! Zombie aboard · " +
      (deck === -1 ? "Engineering" : (decks[deck] ?? "Stairs"));
    toast.hidden = false;
    until = pack.time + 4;
  };
  function key(code: string) {
    if (code === "F7") {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) readout.scrollTop = 0;
    } else if (code === "BracketRight" && !panel.hidden) {
      selected = (selected + 1) % models.length;
      readout.scrollTop = 0;
    } else if (code === "KeyJ" || code === "KeyK") {
      let message = "Return aboard to interact with the dogs";
      if (player.deck >= -1) {
        if (code === "KeyJ") {
          pack.sound("Call");
          message = "Called the dogs";
        } else {
          const name = pack.pet(player);
          message = name
            ? "♥  " + name
            : "Get close to a dog or wait for its next activity";
        }
      }
      toast.textContent = message;
      toast.hidden = false;
      until = pack.time + 2;
    } else return false;
    if (!panel.hidden) inspect();
    refresh = 0;
    return true;
  }
  function inspect() {
    const i = selected,
      d = pack.dogs[i],
      t = pack.tasks[i];
    if (!d) {
      readout.textContent = "No open floor";
      return;
    }
    const p = pack.personality(i);
    const best = Object.entries(d.places).sort(
      (a, b) => b[1].comfort - a[1].comfort,
    )[0];
    readout.textContent = [
      pack.dogs.map((a, j) => (i === j ? "● " : "") + a.name).join("  "),
      d.name +
        "  ·  " +
        t.action +
        " → " +
        t.target +
        (t.waiting ? " (route blocked)" : ""),
      (d.deck === -1 ? "Engineering" : (decks[d.deck] ?? "Stairs")) +
        " · " +
        d.x.toFixed(1) +
        ", " +
        d.z.toFixed(1) +
        "  ·  Nearby " +
        (t.noticed.join(", ") || "—"),
      "",
      "TRAITS    confidence " +
        pct(p.confidence) +
        "  social " +
        pct(p.sociability),
      "Curious " +
        pct(p.curiosity) +
        "   sensitive " +
        pct(p.sensitivity) +
        "   active " +
        pct(p.activity),
      "Learned Δ   " +
        d.confidence.toFixed(4) +
        "  /  " +
        d.sociability.toFixed(4),
      "Fear " +
        pct(d.fear) +
        "   energy " +
        pct(d.energy) +
        "   company " +
        pct(d.social) +
        "   explore " +
        pct(d.explore),
      "",
      "LAST CHOICE             score",
      ...t.choices
        .filter((v, j, a) => a.findIndex((c) => c.action === v.action) === j)
        .map(
          (v) => (v.action + " " + v.target).padEnd(24) + v.score.toFixed(2),
        ),
      "Favorite spot   " +
        (best ? best[0] + " · comfort " + pct(best[1].comfort) : "—"),
      "Expected danger   thunder " +
        pct(d.sounds.Thunder.danger) +
        "   shots " +
        pct(d.sounds.Gunfire.danger),
      "",
      "BONDS       familiar / affection / trust",
      ...Object.entries(d.bonds).map(
        ([id, b]) =>
          id.padEnd(12) +
          [b.familiarity, b.affection, b.trust].map(pct).join("  /  "),
      ),
      "",
      "RECENT LEARNING",
      ...d.history
        .slice(0, 5)
        .map(
          (h) =>
            (h.action + " " + h.target).padEnd(24) +
            pct(h.before) +
            " → " +
            pct(h.after),
        ),
    ].join("\n");
  }
  function step(
    dt: number,
    day: number,
    strike: Strike,
    road: number,
    defense: Defense,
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
    pack.step(dt, walker.snowPosition, day, defense);
    models.forEach(({ body, legs, tail }, i) => {
      const d = pack.dogs[i],
        t = pack.tasks[i];
      body.visible = !!d;
      if (!d) return;
      const scale = [1, 0.78, 0.92][i],
        rest = t.action === "Rest" && t.arrived > 0;
      body.position.set(d.x, elevation(pack.height(i)) + 0.025, d.z);
      if (t.moving && t.waypoint)
        body.rotation.y = Math.atan2(t.waypoint.x - d.x, t.waypoint.z - d.z);
      const bite = Math.sin(
        Math.PI * Math.min(1, (pack.time - t.lastBite) / 0.32),
      );
      const bark =
        Math.sin(2 * Math.PI * Math.min(1, (pack.time - t.lastBark) / 0.58)) **
        2;
      if (bite > 0.001) {
        body.rotation.y = t.facing;
        body.translateZ(0.19 * bite);
      }
      body.rotation.x = 0.16 * bite - 0.13 * bark;
      body.scale.y =
        scale * ((rest ? 0.55 : 1) + 0.018 * Math.sin(3 * pack.time + i));
      legs.forEach(
        (leg, j) =>
          (leg.rotation.x = t.moving
            ? Math.sin(13 * pack.time) * (j === 0 || j === 3 ? 0.5 : -0.5)
            : 0),
      );
      tail.rotation.z =
        Math.sin(pack.time * (t.pet ? 19 : 6)) * (t.pet ? 1 : 0.3);
      tail.rotation.x = -d.fear * 2;
    });
    if (pack.time >= until) toast.hidden = true;
    if (!panel.hidden && pack.time >= refresh) {
      inspect();
      refresh = pack.time + 0.25;
    }
  }
  return {
    visibility(levels: T.Group[]) {
      models.forEach(({ body }, i) => {
        const dog = pack.dogs[i];
        if (dog) {
          const height = pack.height(i);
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
      refresh = until = 0;
    },
  };
}
