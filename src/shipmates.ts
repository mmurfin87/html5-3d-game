import { alongBed } from "./beds.ts";
import { lieInBed } from "./passing.ts";
import * as T from "three";
import { locate, type Listener } from "./acoustics.ts";
import { mixer } from "./audio.ts";
import { hurt, onShift, roster, skills, traits } from "./crew.ts";
import type { Household } from "./household.ts";
import { fillRows, meter, pct } from "./inspector.ts";
import { nearbySofa } from "./lounge.ts";
import { bodyScale, elevation, eyeScale, seatDrop, outfit, person } from "./model.ts";
import type { Battery } from "./battery.ts";
import type { AnimalTarget } from "./petting.ts";
import type { Journey } from "./power.ts";
import { article, captor, requiredPresses } from "./struggle.ts";
import { decks, type Walker } from "./ship.ts";
import type { Send } from "./commands.ts";
import type { Player } from "./player.ts";
import type { World } from "./world.ts";
import { captionOnly } from "./crewLines.ts";
import type { Speech } from "./voices.ts";

const clothes: Record<string, Partial<typeof outfit>> = {
  Mara: { shirt: 0x4d5d3c, sleeve: 0x65784d, trim: 0xc7b07a, skin: 0x8a5638, hair: 0x9c2f2a, pack: 0x2f2b28 },
  Theo: { shirt: 0xd9a441, sleeve: 0xefc271, trim: 0x7a4a2b, skin: 0xe0ac86, hair: 0x6d4526, pack: 0x8a5b33 },
  Imogen: { shirt: 0x2d6f9e, sleeve: 0x4793c4, trim: 0xffe08a, skin: 0xc98d62, hair: 0xe7e2d4, pack: 0xb9471f },
  Dez: { shirt: 0x8b4a9c, sleeve: 0xab69bb, trim: 0x7fe0c8, skin: 0x6b412b, hair: 0x1c1a22, pack: 0x23636b },
};

function model(name: string) {
  const { actor, limbs, shadow } = person({ ...outfit, ...clothes[name] });
  const cube = new T.BoxGeometry();
  const blanket = new T.Mesh(cube, new T.MeshStandardMaterial({ color: 0x33898c }));
  // A bandage around the brow until the wound heals.
  const bandage = new T.Mesh(cube, new T.MeshStandardMaterial({ color: 0xf1ece0 }));
  bandage.position.set(0, 0.875, -0.005);
  bandage.scale.set(0.32, 0.055, 0.31);
  actor.add(bandage);
  // Turn before leaning, so people always bend forward.
  actor.rotation.order = "YXZ";
  const ball = new T.Mesh(new T.SphereGeometry(0.055, 10, 8), new T.MeshStandardMaterial({ color: 0xff6a4d }));
  actor.traverse((o) => { if (o instanceof T.Mesh && !o.material.transparent) o.castShadow = true; });
  return { actor, limbs, shadow, blanket, ball, bandage };
}
type Limb = ReturnType<typeof person>["limbs"][number];
// Swing from the shoulder and hip rather than the middle of each box.
function raise({ arm, s }: Limb, forward: number, inward = 0) {
  arm.rotation.set(forward, 0, 0);
  arm.position.set((0.218 - inward) * s, 0.757 - 0.177 * Math.cos(forward), -0.177 * Math.sin(forward));
}
function stepLeg({ leg }: Limb, angle: number) {
  leg.rotation.x = angle;
  leg.position.set(leg.position.x, 0.43 - 0.215 * Math.cos(angle), -0.215 * Math.sin(angle));
}

// Draws one vehicle's crew, with their captions and the crew panel.
export function shipmates(
  vehicle: T.Group,
  walker: Walker,
  world: World,
  me: Player,
  send: Send,
  { crew, hunt, voices }: Household,
  guns: Battery,
  journey: Journey,
) {
  const models = new Map(roster.map((r) => [r.name, model(r.name)]));
  const root = new T.Group();
  vehicle.add(root);
  for (const m of models.values()) root.add(m.actor, m.blanket, m.ball);

  const field = (id: string) => document.getElementById("crew" + id)!;
  const panel = field("Inspector"), toast = field("Notice"), toggle = document.getElementById("crew")!;
  const hold = document.getElementById("holdFire")!;
  let selected = roster[0].name, until = 0, refresh = 0, eyes = false;
  const say = (text: string) => world.describe(text, me);
  function tell(text: string, seconds = 5) {
    toast.textContent = say(text);
    toast.hidden = false;
    until = crew.time + seconds;
  }
  const caption = field("Speech");

  const tabs = roster.map(({ name }) => {
    const button = document.createElement("button"), status = document.createElement("small");
    button.append(name, status);
    button.onclick = () => {
      selected = name;
      field("Readout").scrollTop = 0;
      inspect();
    };
    field("Tabs").append(button);
    return { name, button, status };
  });
  const meters = ["Health", "Energy", "Fear", "Wants company", "Wants to explore", "Wants animals", "Wants to work"]
    .map((label) => meter(field("Vitals"), label));
  const place = (deck: number) => deck === -1 ? "Engineering" : (decks[deck] ?? "Stairs");
  const text = (node: Element, value: string) => { if (node.textContent !== value) node.textContent = value; };
  const clock = (h: number) => String(h).padStart(2, "0") + ":00";
  function activity(i: number) {
    const t = crew.tasks[i], hold = crew.held(i);
    if (hold?.kind === "eagle" && !hold.latched) return hold.phase === "gone" ? "Carried off by an eagle" : "Being carried off!";
    if (hold) return "In " + article(hold.kind) + "’s grip!";
    if (crew.members[i].down) return "Knocked out";
    if (!t.job) return "Thinking it over";
    if (t.arrived || ["Shelter", "Defend"].includes(t.job.kind)) return t.job.label;
    return t.job.kind === "Sleep" ? "Heading to bed" : "On the way · " + t.job.label;
  }
  function inspect() {
    for (const { name, button, status } of tabs) {
      const i = crew.members.findIndex((m) => m.name === name);
      button.setAttribute("aria-pressed", String(name === selected));
      text(status, i < 0 ? "No bunk" : crew.snatched(i)?.phase === "gone" ? "Taken" : crew.held(i) ? "Grabbed!" : crew.members[i].down ? "Down" : crew.members[i].health < hurt ? "Injured" : crew.tasks[i].job?.kind === "Gun" ? "On a gun" : crew.asleep(i) ? "Asleep"
        : crew.tasks[i].job?.critical ? "Responding" : onShift(roster.findIndex((r) => r.name === name), journey.clock.hour) ? "On shift" : "Off shift");
    }
    hold.setAttribute("aria-pressed", String(crew.holdFire));
    text(hold, crew.holdFire ? "Holding fire · Tap to allow" : "Fire at will · Tap to hold");
    const r = roster.find((r) => r.name === selected)!;
    const i = crew.members.findIndex((m) => m.name === selected), m = crew.members[i];
    text(field("Name"), r.name);
    text(field("Role"), r.role + (m ? " · " + place(m.deck) : ""));
    field("Vitals").hidden = !m;
    for (const d of field("Readout").querySelectorAll("details")) d.hidden = !m;
    if (!m) {
      text(field("Activity"), "Waiting for a bunk");
      text(field("Nearby"), "Place another Bed in Edit layout to bring " + r.name + " aboard.");
      return;
    }
    const t = crew.tasks[i], bed = crew.bed(i)!;
    text(field("Activity"), say(activity(i)));
    field("Activity").classList.toggle("alert", !!t.job?.critical || crew.helpless(i));
    text(field("Nearby"), "Bunk · " + place(bed.deck) + " (" + bed.x + "," + bed.z + ") · Sleeps " + clock(r.bed) + "–" + clock(r.wake));
    [m.health, m.energy, m.fear, m.social, m.explore, m.play, m.duty].forEach((v, j) => meters[j](v));
    const title = (s: string) => s[0].toUpperCase() + s.slice(1);
    fillRows(field("Skills"), skills.map((s) => [title(s), pct(m.skills[s])]));
    fillRows(field("Traits"), traits.map((s) => [title(s), pct(r[s])]));
    const bonds = Object.entries(m.bonds).sort((a, b) => b[1].affection - a[1].affection);
    fillRows(field("Bonds"), bonds.length ? [["Name", "Affection", "Trust"],
      ...bonds.map(([n, b]) => [say(n), pct(b.affection), pct(b.trust)])] : [["Still getting to know everyone"]]);
    const events = m.journal.recent.slice(-6).reverse();
    fillRows(field("Events"), events.length ? events.map((e) => [
      Object.keys(e.changes).length ? e.kind + " · " + say(e.other) : say(e.other),
      Math.round(crew.time - e.time) + " s ago"]) : [["Nothing to report"]]);
    fillRows(field("Scores"), t.choices.map((c) => [say(c.label), c.score.toFixed(2)]));
  }
  function show(open: boolean) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (!open) return;
    // The two inspectors share the same corner of the screen.
    if (!document.getElementById("petInspector")!.hidden) document.getElementById("closePets")!.click();
    inspect();
  }
  toggle.onclick = () => show(!!panel.hidden);
  document.getElementById("closeCrew")!.onclick = () => show(false);
  document.getElementById("pets")!.addEventListener("click", () => show(false));
  hold.onclick = () => {
    send({ do: "holdFire", on: !crew.holdFire });
    inspect();
  };
  function pose(i: number) {
    const m = crew.members[i], t = crew.tasks[i];
    const { actor, limbs, shadow, blanket, ball, bandage } = models.get(m.name)!;
    const time = crew.time + i * 1.7, scale = bodyScale * (eyes ? eyeScale : 1);
    const kind = t.arrived > 0 && !t.waypoint ? t.job?.kind : undefined;
    const talking = t.paused > crew.time && !t.waypoint;
    actor.scale.setScalar(scale);
    shadow.visible = true;
    actor.position.set(m.x, elevation(crew.height(i)) + 0.045, m.z);
    actor.rotation.x = actor.rotation.z = 0;
    blanket.visible = ball.visible = false;
    bandage.visible = m.health < 0.85;
    for (const l of limbs) {
      l.leg.visible = l.arm.visible = true;
      stepLeg(l, 0);
      raise(l, 0);
    }
    function look(p: { x: number; z: number }) {
      if (Math.hypot(p.x - m.x, p.z - m.z) < 0.05) return;
      actor.rotation.y = Math.atan2(m.x - p.x, m.z - p.z);
    }
    const hold = crew.held(i);
    if (hold) {
      hold.scale = scale;
      hold.stance(actor);
      const above = hold.kind !== "zombie";
      // Look up and freeze, then claw at the jaws and stamp for balance.
      for (const l of limbs) {
        if (!hold.latched && hold.kind !== "eagle") { raise(l, 0.5); continue; }
        stepLeg(l, l.s * 0.38 * Math.sin(time * 9));
        raise(l, (above ? 2.65 : 1.5) + 0.28 * Math.sin(time * 15 + l.s * 1.3), above ? 0.02 : 0.05);
      }
      return;
    }
    if (m.down) {
      // Flat out, then propped up as they come round.
      const rise = Math.max(0, 1 - m.down / 1.5);
      actor.rotation.x = Math.PI / 2 * (1 - rise);
      const back = 0.5 * scale * (1 - rise);
      actor.position.x -= back * Math.sin(actor.rotation.y);
      actor.position.z -= back * Math.cos(actor.rotation.y);
      actor.position.y += 0.2 * scale * (1 - rise);
      raise(limbs[0], 0.5);
      return;
    }
    if (t.moving && t.waypoint) {
      look(t.waypoint);
      const run = !!t.job?.critical;
      const swing = Math.sin(time * (run ? 18 : 12)) * (run ? 0.8 : 0.55);
      for (const l of limbs) {
        stepLeg(l, l.s * swing);
        raise(l, -l.s * swing);
      }
      if (m.health < hurt) {
        // Hold the sore head and favor one leg.
        stepLeg(limbs[0], -0.25 * swing);
        raise(limbs[1], 2.5);
        actor.rotation.z = 0.09 * Math.sin(time * 6);
        actor.rotation.x = -0.12;
      }
      return;
    }
    if (talking && kind !== "Gun" && t.facing) {
      look(t.facing);
      raise(limbs[1], 0.7 + 0.35 * Math.sin(time * 5));
      return;
    }
    const face = t.job?.face;
    if (kind && face) look(face);
    if (kind === "Sleep") {
      const bed = crew.bed(i)!;
      const y = elevation(bed.deck);
      // Lie face up with the head on the pillow and a rising, falling blanket.
      lieInBed({ actor, limbs, shadow }, bed);
      for (const { leg } of limbs) leg.visible = false;
      blanket.visible = true;
      const middle = alongBed(bed, -0.82);
      blanket.position.set(middle.x, y + 0.61 + 0.012 * Math.sin(time * 1.6), middle.z);
      blanket.rotation.y = actor.rotation.y;
      blanket.scale.set(0.86, 0.34, 1.26);
    } else if (kind === "Relax") {
      const seat = nearbySofa(m, crew.map.plan);
      if (seat) {
        // Settle on a cushion, facing back into the room.
        actor.position.set(Math.round(m.x), elevation(seat.deck) + 0.08 - seatDrop, seat.z);
        actor.rotation.y = seat.yaw;
        for (const l of limbs) {
          stepLeg(l, 1.45);
          l.leg.position.set(l.leg.position.x, 0.41, -0.22);
          raise(l, 0.5);
        }
      }
    } else if (kind === "Gun" || kind === "Watch") {
      const index = Number(t.job!.id.slice(4)), sight = guns.sight(index);
      actor.rotation.y = Math.atan2(m.x - sight.x, m.z - sight.z);
      const post = guns.posts(0).find((p) => p.index === index);
      if (post?.site.deck === 1) {
        // Climb through the hatch into the bubble.
        actor.scale.setScalar(bodyScale);
        actor.position.set(post.site.x - Math.sign(post.site.x) * 0.12, elevation(1) + 0.4, post.site.z);
      }
      for (const l of limbs) raise(l, 1.35 + sight.pitch, 0.06);
    } else if (kind === "Breaker") {
      raise(limbs[1], 1.7 + 0.25 * Math.sin(time * 9));
      raise(limbs[0], 0.9);
    } else if (kind === "Play" && face) {
      const cat = t.job!.seconds < 7;
      if (cat) {
        actor.rotation.x = -0.42;
        raise(limbs[1], 1.15 + 0.2 * Math.sin(time * 6));
      } else {
        // Toss a ball back and forth.
        const f = 0.5 - 0.5 * Math.cos(time * 3);
        ball.visible = true;
        ball.position.set(m.x + (face.x - m.x) * (0.25 + 0.6 * f),
          actor.position.y + 0.25 + 0.5 * scale * (1 - f) + 0.55 * Math.sin(Math.PI * f), m.z + (face.z - m.z) * (0.25 + 0.6 * f));
        raise(limbs[1], 1.1 + 0.9 * Math.cos(time * 3));
      }
    } else if (kind === "Comfort" || kind === "Tend") {
      actor.rotation.x = -0.38;
      for (const l of limbs) raise(l, 1.1 + 0.15 * Math.sin(time * 4 + l.s));
    } else if (kind === "Defend") {
      raise(limbs[1], 2.3 - 1.6 * Math.max(0, Math.sin(time * 5.2)));
      raise(limbs[0], 1);
    } else if (kind === "Talk") raise(limbs[1], 0.7 + 0.35 * Math.sin(time * 5));
    else if (kind === "Stroll") actor.rotation.y += 0.004 * Math.sin(time * 0.9);
  }
  return {
    tell,
    // Caption a line, and play it if it was recorded.
    speak({ name, text, clip }: Speech) {
      caption.textContent = name + ": “" + text + "”";
      if (captionOnly(clip)) mixer?.speech.stop();
      else mixer?.speech.play(clip);
    },
    step(firstPerson: boolean) {
      eyes = firstPerson;
      caption.hidden = !voices.now;
      crew.members.forEach((_, i) => pose(i));
      if (crew.time >= until) toast.hidden = true;
      if (!panel.hidden && crew.time >= refresh) {
        inspect();
        refresh = crew.time + 0.25;
      }
    },
    key(code: string) {
      if (code === "KeyP") show(!!panel.hidden);
      else {
        if (code === "F7") show(false);
        return false;
      }
      return true;
    },
    // Urgent targets only: someone nearby who needs pulling free.
    targets(urgent = false): AnimalTarget[] {
      const pull = (name: string) => () => send({ do: "pull", from: name });
      const friends = crew.aidable({ ...walker.p, name: me.id }).map(({ id, struggle }) => ({
        name: say(id), body: root, distance: 0, pet: pull(id),
        prompt: "Pull the " + captor(struggle.attacker!) + " off " + say(id) + " · " + struggle.effort + "/" + requiredPresses,
      }));
      if (friends.length || crew.holds.length || hunt.holds.length || crew.snatches.length || hunt.snatches.length) {
        const pets = hunt.within(walker.p, walker.doors).map((h) => ({
          name: h.victim.name, body: root, distance: 0, pet: pull(h.victim.name),
          prompt: "Pull the " + h.kind + " off " + h.victim.name + " · " + pct(h.grip),
        }));
        const rescues = crew.members.flatMap((m, i) => crew.canRescue(walker.p, i) ? [{
          name: m.name, body: models.get(m.name)!.actor, distance: 0, pet: pull(m.name),
          prompt: "Pull the " + crew.held(i)!.kind + " off " + m.name + " · " + pct(crew.held(i)!.grip),
        }] : []);
        if (friends.length || rescues.length || pets.length || urgent) return [...friends, ...rescues, ...pets];
      } else if (urgent) return [];
      return crew.members.flatMap((m, i) => crew.canTalk(walker.p, i) ? [{
        name: m.name, prompt: "Talk to " + m.name, body: models.get(m.name)!.actor,
        distance: Math.hypot(walker.p.x - m.x, walker.p.z - m.z),
        pet: () => send({ do: "talk", to: m.name }),
      }] : []);
    },
    // Place the speaker's voice in the room. Floors muffle everything but a shout.
    listen(ear: Listener) {
      const { now } = voices;
      if (!mixer) return;
      if (!now) return mixer.speech.stop();
      const m = crew.members[now.i], same = m.deck === walker.p.deck;
      const { pan, gain } = locate(ear, { x: m.x, y: elevation(crew.height(now.i)) + 1.2, z: m.z }, now.loud ? 9 : 5);
      mixer.speech.place(pan, now.loud ? Math.max(0.4, gain) : same ? Math.max(0.15, gain) : 0.3 * gain, same ? 16000 : 1700);
    },
    visibility(levels: T.Group[], camera: T.Camera) {
      for (const [name, { actor, blanket, ball }] of models) {
        const i = crew.members.findIndex((m) => m.name === name);
        const height = i < 0 ? 0 : crew.height(i);
        const snatch = i < 0 ? undefined : crew.snatched(i);
        const shown = snatch && !snatch.latched ? snatch.phase !== "gone" : i >= 0 && (height < 0 || !!levels[Math.min(3, Math.floor(height))]?.visible);
        // Never fill the view from inside someone standing on the same cell.
        actor.visible = shown && !(eyes && Math.hypot(camera.position.x - actor.position.x, camera.position.z - actor.position.z) < 0.4 &&
          Math.abs(camera.position.y - actor.position.y) < 1.6);
        const asleep = i >= 0 && crew.asleep(i);
        blanket.visible = shown && asleep;
        const job = crew.tasks[i]?.job;
        ball.visible = shown && job?.kind === "Play" && job.seconds >= 7 && crew.tasks[i].arrived > 0 && !crew.tasks[i].waypoint;
      }
    },
    // After loading.
    refresh() {
      until = refresh = 0;
      toast.hidden = caption.hidden = true;
    },
  };
}
