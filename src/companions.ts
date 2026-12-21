import { pillowAt } from "./lounge.ts";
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
const pct = (x: number) => Math.round(x * 100) + "%";
export function companions(
  vehicle: T.Group,
  walker: Walker,
  flock: () => import("./chickens.ts").Flock,
) {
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
      status.textContent = "Dog and chicken behavior copied.";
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
  pack.dispute = (i, j, kind) => {
    mixer?.bark(i);
    toast.textContent =
      pack.dogs[i].name +
      (kind === "Scuffle" ? " scuffles with " : " warns off ") +
      pack.dogs[j].name;
    toast.hidden = false;
    until = pack.time + 3;
  };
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
  const field = (id: string) => document.getElementById("pet" + id)!;
  // Update only changed values so live data never resets scrolling or open sections.
  function rows(id: string, values: string[][]) {
    const box = field(id);
    while (box.childElementCount > values.length)
      box.lastElementChild!.remove();
    values.forEach((values, i) => {
      const row =
        box.children[i] ?? box.appendChild(document.createElement("div"));
      row.className = "petRow";
      while (row.childElementCount > values.length)
        row.lastElementChild!.remove();
      values.forEach((value, j) => {
        const cell =
          row.children[j] ??
          row.appendChild(document.createElement(j ? "b" : "span"));
        if (cell.textContent !== value) cell.textContent = value;
      });
    });
  }
  const meters = ["Energy", "Fear", "Wants company", "Wants to explore"].map(
    (label) => {
      const block = document.createElement("div");
      block.innerHTML =
        '<div class="petRow"><span></span><b></b></div><div class="track"><i></i></div>';
      block.querySelector("span")!.textContent = label;
      field("Vitals").append(block);
      return (value: number) => {
        const percent = pct(value);
        if (block.querySelector("b")!.textContent !== percent) {
          block.querySelector("b")!.textContent = percent;
          block.querySelector("i")!.style.width = percent;
        }
      };
    },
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
  const who = (name: string) => (name === "Player" ? "You" : name);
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
        i === 1 ? "M5 12h6v15H5zm24 0h6v15h-6z" : "M9 5l9 9H9zm22 0v9h-9z",
      );
    }
    field("Deck").textContent =
      d.deck === -1 ? "Engineering" : (decks[d.deck] ?? "Stairs");
    const target = t.target === "Player" ? "you" : t.target;
    const activity = {
      Rest: t.arrived
        ? pillowAt(d)
          ? "Napping on a pillow"
          : "Resting"
        : "Looking for a resting spot",
      Wander: "Exploring the ship",
      Approach: "Walking over to " + target,
      Follow: "Following " + target,
      Investigate:
        t.target === "Call"
          ? t.arrived
            ? "Answered your call"
            : "Coming when called"
          : "Checking out gunfire",
      Retreat: t.defending ? "Backing away from a zombie" : "Moving to safety",
      Attack: "Defending against a zombie",
    }[t.action];
    field("Activity").textContent =
      pack.time < t.displayUntil
        ? t.display
        : t.waiting
          ? "Waiting for a clear route"
          : activity;
    field("Activity").classList.toggle("alert", t.defending || t.waiting);
    field("Nearby").textContent = t.noticed.length
      ? "Nearby · " + t.noticed.map(who).join(", ")
      : "No companions nearby";
    [d.energy, d.fear, d.social, d.explore].forEach((v, j) => meters[j](v));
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
          ? "Affection for you"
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
        dispute = pack.time < t.displayUntil,
        rest = !dispute && t.action === "Rest" && t.arrived > 0;
      body.position.set(
        d.x,
        elevation(pack.height(i)) + (pillowAt(d) ? 0.165 : 0.025),
        d.z,
      );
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
      if (dispute) {
        const hop = Math.abs(Math.sin((t.displayUntil - pack.time) * 8));
        body.rotation.y = t.facing;
        body.rotation.x = -0.14 * hop;
        if (t.display === "Scuffle") {
          body.translateZ(0.14 * hop);
          body.position.y += 0.1 * hop;
        }
      }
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
      report.hidden = true;
      report.value = status.textContent = "";
      refresh = until = 0;
    },
  };
}
