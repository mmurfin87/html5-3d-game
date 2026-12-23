import type { Pack } from "./dogs.ts";
import { isCat } from "./dogs.ts";
import { distance, flat } from "./dogRoutes.ts";
import type { Crew, Job } from "./crew.ts";
import { Gunner } from "./gunner.ts";
import { withinReach } from "./gunSites.ts";
import type { mounts } from "./mounts.ts";
import { systems, wings } from "./electrical.ts";
import type { Journey } from "./power.ts";
import type { coop } from "./coop.ts";

type Guns = Pick<ReturnType<typeof mounts>, "posts" | "crew" | "relieve">;
type Flock = Pick<ReturnType<typeof coop>, "pen" | "tend">;

export function gunJobs(crew: Crew, guns: Guns) {
  const lastSeen = new Map<number, number>();
  const manned = new Map<number, { gunner: Gunner; hits: number }>();
  return (): Job[] => {
    return guns.posts(6, crew.lockdown.raiders).flatMap(({ index, site, name, aa, threats, incoming }) => {
      const at = crew.map.nodes.find((n) => withinReach(n, site));
      if (!at) return [];
      if (crew.holdFire) threats = incoming = 0;
      if (threats || incoming) lastSeen.set(index, crew.time);
      // Stay a few seconds for stragglers before standing down.
      const since = crew.time - (lastSeen.get(index) ?? -Infinity);
      const hot = threats + incoming > 0 || (since >= 0 && since < 5 && manned.has(index));
      return [{
        id: "gun:" + index, kind: hot ? "Gun" : "Watch",
        label: (threats ? "Firing the " : hot ? "Manning the " : "Keeping watch at the ") + name,
        at, critical: hot, cue: hot ? (aa ? "eagle" : "gun") : "watch", skill: "gunnery", minSkill: 0.3, need: "duty",
        urgency: hot ? (threats || incoming ? 1.45 + 0.1 * Math.max(threats, incoming) + (aa ? 0.2 : 0) : 0.9) : 0.2,
        seconds: hot ? Infinity : 20,
        start(i) {
          const m = crew.members[i];
          const gunner = new Gunner(m.name, m.skills.gunnery);
          manned.set(index, { gunner, hits: 0 });
          guns.crew(index, gunner);
        },
        work(i) {
          const post = manned.get(index);
          if (!post) return;
          const { gunner } = post;
          gunner.skill = crew.members[i].skills.gunnery;
          gunner.hold = crew.holdFire;
          if (gunner.hits > post.hits) {
            crew.practice(i, "gunnery", 0.002 * (gunner.hits - post.hits));
            if (!post.hits) {
              crew.notice?.(gunner.name + " opens fire · " + name, i);
              crew.cue?.(i, "hit");
            }
            post.hits = gunner.hits;
          }
        },
        end() {
          const post = manned.get(index);
          if (post) guns.relieve(post.gunner);
          manned.delete(index);
        },
      } satisfies Job];
    });
  };
}

// Whoever is least use on a gun runs for the LOCKDOWN button.
export function lockdownJobs(crew: Crew) {
  return (): Job[] => {
    const { lockdown } = crew, at = crew.map.cells.get("0,-8");
    if (!lockdown.alarm || lockdown.sealed || !at) return [];
    return [{
      id: "lockdown", kind: "Lockdown", cue: "lockdown", label: "Locking down the ship", at, face: { x: -1, z: -9, deck: 0 },
      critical: true, urgency: 3, seconds: Infinity,
      suit: (i) => 0.4 - 0.8 * crew.members[i].skills.gunnery,
      work(i) {
        if (crew.tasks[i].arrived < 0.4) return;
        lockdown.seal();
        crew.notice?.(crew.members[i].name + " locked down the ship", i);
        crew.cue?.(i, "sealed");
        return true;
      },
    }];
  };
}

// Someone has to shut the door behind whoever ran out of it. They hold it for a
// person they trust to come back, for as long as they dare.
export function doorJobs(crew: Crew) {
  const waited = new Map<object, number>();
  return (): Job[] => {
    const { lockdown, breaches } = crew;
    for (const d of waited.keys()) if (!lockdown.ajar.some((o) => o === d)) waited.delete(d);
    return lockdown.ajar.flatMap((d) => {
      const at = lockdown.threshold(d);
      if (!at) return [];
      const runner = crew.members.findIndex((m) => breaches.open.some((b) => b.doors.has(d) && b.who === m.name));
      const out = () => runner >= 0 && lockdown.outside(crew.map.cells.get(crew.members[runner].anchor)!);
      return [{
        id: "door:" + d.name, kind: "Lockdown", label: "Shutting the " + d.name + " door", at, face: d,
        critical: true, urgency: 2.4, seconds: Infinity,
        suit: (i) => i === runner && out() ? -9 : 0.4 * crew.profile(i).diligence,
        work(i, dt) {
          const threat = lockdown.raiders.some((a) => a.deck === d.deck && flat(a, d) < 4);
          const spent = (waited.get(d) ?? 0) + dt * (threat ? 3 : 1);
          waited.set(d, spent);
          if (out() && spent < 8 * (crew.members[i].bonds[crew.members[runner].name]?.trust ?? 0.5)) return;
          d.shutAgain();
          crew.notice?.(crew.members[i].name + " shut the " + d.name + " door" + (out() ? " with " + crew.members[runner].name + " still outside" : ""), i);
          crew.cue?.(i, "sealed");
          return true;
        },
      } satisfies Job];
    });
  };
}

function circuitName(id: string): string {
  for (const s of systems) if (id in s.circuits) return Reflect.get(s.circuits, id);
  for (const w of wings) {
    const n = w.sections.indexOf(id);
    if (n >= 0) return w.name + " solar " + (n + 1);
  }
  return id;
}
// Reset trips only. An isolated circuit stays open because the player chose it.
export function breakerJobs(crew: Crew, journey: Journey) {
  const tried = new Map<string, number>();
  return (): Job[] => Object.entries(journey.trips).flatMap(([id, trip]) => {
    const last = tried.get(id);
    // A fault that comes straight back needs time to clear.
    if (!trip || (last !== undefined && crew.time >= last && crew.time - last < 25)) return [];
    if (id === "actuator" && journey.motorBlocked) return [];
    const side = id in systems[0].circuits ? -1 : 1;
    const at = crew.map.cells.get("-1:" + side + ",-8");
    if (!at) return [];
    const name = circuitName(id);
    return [{
      id: "breaker:" + id, kind: "Breaker", cue: id === "main" ? "breaker main" : "breaker", label: "Resetting " + name, at,
      face: { x: side, z: -7, deck: -1 }, critical: true, skill: "electrical", minSkill: 0.4, need: "duty",
      urgency: id === "main" ? 2 : 1.35, seconds: Infinity,
      work(i) {
        if (crew.tasks[i].arrived < 5 - 3.5 * crew.members[i].skills.electrical) return;
        tried.set(id, crew.time);
        journey.resetBreaker(id);
        crew.notice?.(crew.members[i].name + " reset " + name, i);
        const before = crew.members.reduce((n, m) => n + (m.journal.counts[m.name + " / Breaker / Resetting " + name] ?? 0), 0);
        crew.cue?.(i, "reset", before > 1 ? ["again"] : []);
        return true;
      },
    } satisfies Job];
  });
}

export function animalJobs(crew: Crew, pack: Pack, flock: Flock, night: () => boolean) {
  return (): Job[] => {
    const jobs: Job[] = pack.dogs.flatMap((d, k) => {
      if (!pack.able(k)) return [];
      const scared = d.fear > 0.35;
      const mine = crew.tasks.some((t) => t.job?.id === "pet:" + d.name && t.arrived > 0);
      if (!mine && !pack.canPlay(k, scared ? 8 : 35)) return [];
      const cat = isCat(k);
      return [{
        id: "pet:" + d.name, kind: scared ? "Comfort" : "Play",
        label: scared ? "Comforting " + d.name : cat ? "Fussing over " + d.name : "Playing fetch with " + d.name,
        near: { x: d.x, z: d.z, deck: d.deck }, reach: 2.1, face: d,
        cue: scared ? "comfort" : cat ? "cat" : "dog",
        critical: scared && !mine, skill: "animals", minSkill: scared ? 0.5 : 0, need: "play",
        urgency: scared ? 0.95 : 0.25 + 0.15 * d.social, seconds: cat ? 5 : 7,
        start(i) { pack.invite(k, crew.members[i].name); },
        end(i, done) {
          if (!done) return;
          const m = crew.members[i];
          const result = pack.playWith(k, m, m.skills.animals);
          if (result) crew.experience(i, d.name, result.scared ? "Comforted" : "Played together", 0.06 + 0.1 * result.delight);
        },
      } satisfies Job];
    });
    const { pen } = flock;
    if (pen && !night())
      for (const [at, cell] of pack.watch) {
        if (at.deck !== pen.deck) continue;
        jobs.push({
          id: "flock:" + at.x + "," + at.z, kind: "Tend", cue: "tend", label: "Tending the chickens",
          at, face: cell, skill: "animals", need: "play", urgency: 0.2, seconds: 8,
          end(i, done) {
            const m = crew.members[i];
            const name = done && flock.tend(m, pack.doors);
            if (name) crew.experience(i, name, "Tended", 0.08);
          },
        });
      }
    // Share the attention out. Nobody lines up at an animal with company.
    return jobs.filter((j) => !crew.members.some((m, i) => j.near && crew.tasks[i].job?.id !== j.id &&
      crew.tasks[i].job?.kind === "Play" && crew.tasks[i].arrived && distance(m, j.near) < 0.8));
  };
}
