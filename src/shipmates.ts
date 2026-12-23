import * as T from "three";
import { locate, type Listener } from "./acoustics.ts";
import { conditionsAt, type Sky } from "./animalWeather.ts";
import { mixer } from "./audio.ts";
import type { coop } from "./coop.ts";
import { Crew, hurt, onShift, roster, skills, traits } from "./crew.ts";
import { animalJobs, breakerJobs, doorJobs, gunJobs, lockdownJobs } from "./crewJobs.ts";
import { isCat, type Defense, type Pack } from "./dogs.ts";
import { Hunt, type Animal } from "./hunt.ts";
import type { Hold } from "./holds.ts";
import { fillRows, meter, pct } from "./inspector.ts";
import { nearbySofa } from "./lounge.ts";
import { roadHeight } from "./exterior.ts";
import { elevation, eyeScale, outfit, person } from "./model.ts";
import type { mounts } from "./mounts.ts";
import type { AnimalTarget } from "./petting.ts";
import { record } from "./experiences.ts";
import type { Journey } from "./power.ts";
import { article, captor, requiredPresses } from "./struggle.ts";
import type { Eagle, Quarry } from "./birds.ts";
import type { Snatch } from "./snatch.ts";
import { decks, type Position, type Walker } from "./ship.ts";
import { isPlayer, type Player } from "./player.ts";
import type { World } from "./world.ts";
import { exposed } from "./exposure.ts";
import { captionOnly } from "./crewLines.ts";
import { Voices } from "./voices.ts";
import type { Deposit } from "./snow.ts";

const clothes: Record<string, Partial<typeof outfit>> = {
  Mara: { shirt: 0x4d5d3c, sleeve: 0x65784d, trim: 0xc7b07a, skin: 0x8a5638, hair: 0x9c2f2a, pack: 0x2f2b28 },
  Theo: { shirt: 0xd9a441, sleeve: 0xefc271, trim: 0x7a4a2b, skin: 0xe0ac86, hair: 0x6d4526, pack: 0x8a5b33 },
  Imogen: { shirt: 0x2d6f9e, sleeve: 0x4793c4, trim: 0xffe08a, skin: 0xc98d62, hair: 0xe7e2d4, pack: 0xb9471f },
  Dez: { shirt: 0x8b4a9c, sleeve: 0xab69bb, trim: 0x7fe0c8, skin: 0x6b412b, hair: 0x1c1a22, pack: 0x23636b },
};

function model(name: string) {
  const { actor, limbs } = person({ ...outfit, ...clothes[name] });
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
  return { actor, limbs, blanket, ball, bandage };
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

export function shipmates(
  vehicle: T.Group,
  walker: Walker,
  world: World,
  me: Player,
  pack: Pack,
  flock: ReturnType<typeof coop>,
  guns: ReturnType<typeof mounts>,
  journey: Journey,
) {
  const crew = new Crew(pack);
  const hunt = new Hunt(() => [...pack.prey, ...flock.prey]);
  crew.hunt = hunt;
  const providers = [
    lockdownJobs(crew),
    doorJobs(crew),
    gunJobs(crew, guns),
    breakerJobs(crew, journey),
    animalJobs(crew, pack, flock, () => !journey.clock.daylight),
  ];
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
  crew.notice = (message) => tell(message);
  // Struggles on other decks are muffled by the floors between.
  const near = (i: number) => {
    const m = crew.members[i];
    return m.deck === walker.p.deck && Math.hypot(walker.p.x - m.x, walker.p.z - m.z) < 9;
  };
  crew.bitten = (i) => { if (near(i)) mixer?.bite(); };

  // Everything the crew say aloud, with a caption for each line.
  const caption = field("Speech");
  let outside: { snow?: Deposit[]; sky?: Sky; gust: number } = { gust: 0 };
  const voices = new Voices(crew, {
    alive: (name) => name === "Rusty" ? flock.prey.some((a) => a.name === name && a.health > 0)
      : pack.dogs.some((d, k) => !d.dead && (d.name === name || name === (isCat(k) ? "cat" : "dog"))),
    hears: near,
    night: () => !journey.clock.daylight,
    weather: (i) => {
      const m = crew.members[i], kinds = conditionsAt(m, outside.snow, outside.sky).map((c) => c.kind);
      return kinds.includes("rain") ? "rain" : kinds.includes("falling snow") ? "snow"
        : exposed(m) && outside.gust > 45 ? "wind" : undefined;
    },
  });
  voices.onSpeak = ({ name, text, clip }) => {
    caption.textContent = name + ": “" + text + "”";
    if (captionOnly(clip)) mixer?.speech.stop();
    else mixer?.speech.play(clip);
  };
  crew.cue = (i, key, tags) => { voices.say(i, key, tags); };
  crew.onGreet = (i, player, away) => voices.greet(i, player, away);
  crew.onTalk = (i, j, chat) => voices.converse(i, j, chat.turns) ? chat.seconds : 5;
  // For something the whole ship notices, whoever is awake nearest you.
  const anyone = (key: string) => voices.say(voices.witness(walker.p), key);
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
    siege.harm ||= struggling || world.players.some((p) => p.struggle.active);
  }
  crew.lockdown.onAlarm = () => {
    Object.assign(siege, { swarm: crew.lockdown.swarm, boarded: false, harm: false, over: false });
    const i = voices.witness(walker.p);
    if (i >= 0) voices.say(i, !siege.swarm ? "skitter" : voices.times(i, "Knocked out", "By a skitter") ? "swarmAgain" : "swarm");
    tell(crew.lockdown.swarm ? "Skitters! All hands to the doors and guns!" : "Skitter closing in! Shut the doors!");
  };
  crew.lockdown.onClear = () => {
    tell("All clear. Doors back to normal");
    siege.over = true;
  };
  const heard = new WeakSet<object>();
  const close = (a: Animal) => a.deck === walker.p.deck && Math.hypot(walker.p.x - a.x, walker.p.z - a.z) < 9;
  hunt.onSeize = (a, by) => tell((by === "eagle" ? "An " : "A ") + by + " has " + a.name + "!");
  hunt.onBite = (a) => { if (close(a)) mixer?.bite(); };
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
    crew.holdFire = !crew.holdFire;
    tell(crew.holdFire ? "Crew holding fire" : "Crew free to fire", 3);
    anyone(crew.holdFire ? "holdFire" : "fireAtWill");
    inspect();
  };

  function pose(i: number) {
    const m = crew.members[i], t = crew.tasks[i];
    const { actor, limbs, blanket, ball, bandage } = models.get(m.name)!;
    const time = crew.time + i * 1.7, scale = eyes ? eyeScale : 1;
    const kind = t.arrived > 0 && !t.waypoint ? t.job?.kind : undefined;
    const talking = t.paused > crew.time && !t.waypoint;
    actor.scale.setScalar(scale);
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
      actor.scale.setScalar(1);
      actor.rotation.set(Math.PI / 2, Math.PI, 0, "YXZ");
      actor.position.set(bed.x, y + 0.64, bed.z + 0.62);
      for (const { leg } of limbs) leg.visible = false;
      blanket.visible = true;
      blanket.position.set(bed.x, y + 0.59 + 0.012 * Math.sin(time * 1.6), bed.z + 0.1);
      blanket.scale.set(0.8, 0.3, 0.62);
    } else if (kind === "Relax") {
      const seat = nearbySofa(m, crew.map.plan);
      if (seat) {
        // Settle on a cushion, facing back into the room.
        actor.position.set(Math.round(m.x), elevation(seat.deck) + 0.08, seat.z);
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
        actor.scale.setScalar(1);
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
    crew,
    get prey() { return [...crew.prey, ...hunt.prey]; },
    // Everyone an eagle could swoop on, out in the open.
    get quarries(): Quarry[] {
      const spot = (kind: Quarry["kind"]) => (p: Position): Quarry => ({ victim: p, kind, feet: new T.Vector3(p.x, elevation(p.deck), p.z) });
      return [...crew.prey.filter(exposed).map(spot("person")), ...hunt.prey.filter(exposed).map(spot("animal"))];
    },
    // Before the pack, flock or crew are rebuilt underneath a struggle.
    release() { hunt.clear(); crew.lockdown.reset(); voices.reset(); before.clear(); siege.over = false; },
    step(dt: number, defense: Defense, snow: Deposit[], sky: Sky, gust: number, firstPerson: boolean, eagles: readonly Eagle[] = []) {
      eyes = firstPerson;
      hunt.step(dt, walker.doors, defense, eagles);
      crew.step(dt, {
        players: walker.p.deck >= -1 ? [{ id: me.id, at: walker.snowPosition, struggle: me.struggle }] : [],
        hour: journey.clock.hour, jobs: () => providers.flatMap((p) => p()), defense, snow, sky, gust, eagles,
      });
      outside = { snow, sky, gust };
      besieged(defense);
      routines();
      voices.step(dt);
      caption.hidden = !voices.now;
      crew.members.forEach((_, i) => pose(i));
      for (const h of [...crew.holds, ...hunt.holds]) {
        if (heard.has(h)) continue;
        heard.add(h);
        const { victim } = h;
        if (victim.deck === walker.p.deck && Math.hypot(walker.p.x - victim.x, walker.p.z - victim.z) < 9)
          h.attacker.skitter ? mixer?.shriek() : mixer?.snarl();
      }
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
      const hands = { ...walker.p, name: me.id };
      const friends = crew.aidable(hands).map(({ id, struggle }) => {
        const kind = captor(struggle.attacker!);
        return {
          name: say(id), body: root, distance: 0,
          prompt: "Pull the " + kind + " off " + say(id) + " · " + struggle.effort + "/" + requiredPresses,
          pet: () => {
            crew.aid(hands, id);
            mixer?.hit(170, 0.14, 0.12);
            mixer?.hit(900, 0.12, 0.09, true);
          },
        };
      });
      if (friends.length || crew.holds.length || hunt.holds.length || crew.snatches.length || hunt.snatches.length) {
        const pull = (h: Hold | Snatch) => {
          h.loosen(0.2, me.id);
          mixer?.hit(170, 0.14, 0.12);
          mixer?.hit(900, 0.12, 0.09, true);
        };
        const pets = [...hunt.holds, ...hunt.snatches].filter((h) => h.latched && !h.meal && h.victim.deck === walker.p.deck &&
          Math.hypot(walker.p.x - h.victim.x, walker.p.z - h.victim.z) < 1.8 &&
          !walker.doors.blocksSkitter(walker.p, h.victim, 0.15, walker.p.deck))
          .map((h) => ({
            name: h.victim.name, body: root, distance: 0,
            prompt: "Pull the " + h.kind + " off " + h.victim.name + " · " + pct(h.grip),
            pet: () => pull(h),
          }));
        const rescues = crew.members.flatMap((m, i) => crew.canRescue(walker.p, i) ? [{
          name: m.name, body: models.get(m.name)!.actor, distance: 0,
          prompt: "Pull the " + crew.held(i)!.kind + " off " + m.name + " · " + pct(crew.held(i)!.grip),
          pet: () => {
            crew.rescue({ ...walker.p, name: me.id }, i);
            mixer?.hit(170, 0.14, 0.12);
            mixer?.hit(900, 0.12, 0.09, true);
          },
        }] : []);
        if (friends.length || rescues.length || pets.length || urgent) return [...friends, ...rescues, ...pets];
      } else if (urgent) return [];
      return crew.members.flatMap((m, i) => crew.canTalk(walker.p, i) ? [{
        name: m.name, prompt: "Talk to " + m.name, body: models.get(m.name)!.actor,
        distance: Math.hypot(walker.p.x - m.x, walker.p.z - m.z),
        pet: () => {
          crew.talk({ ...walker.p, name: me.id }, i);
          mixer?.hit(420, 0.04, 0.1);
        },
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
    restore(save?: ReturnType<Crew["save"]>) {
      crew.reset(save, journey.clock.hour);
      until = refresh = 0;
      toast.hidden = caption.hidden = true;
      voices.reset();
      before.clear();
    },
  };
}
