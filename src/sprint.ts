import { chance } from "./chance.ts";

// An injured zombie screams and charges the way the injury came from. For the
// first second it sets off others close by, and each of those does the same.
export const sprintSeconds = 20;
export const rallySeconds = 1;
export const rallyRange = 3;
// How close someone has to be to turn a sprinter aside.
export const notice = 18;
// After a sprint, only an injury can set a zombie off again. Otherwise a group
// stopped at a wall would keep rousing itself.
const restSeconds = 10;

// Once it has found something to attack it goes after that, still sprinting.
export type Sprint = { heading: number; age: number; found?: boolean };
export type Runner = {
  x: number; z: number; yaw: number; speed: number;
  skitter: boolean; aboard: boolean; climbing: boolean; grabbed: boolean;
  delay: number; stun: number; flight?: unknown;
  sprint?: Sprint; cue?: { sprint: Sprint; wait: number }; rest: number; scream: number;
};

export const sprintSpeed = (a: Pick<Runner, "speed">) => 4.2 + a.speed / 2;

function start(a: Runner, heading: number) {
  a.sprint = { heading, age: 0 };
  a.cue = undefined;
  a.rest = restSeconds;
}
// The offset points from the zombie toward whatever hurt it. An injury from
// straight above or below has no direction, so it charges the way it faces.
export function provoke(a: Runner, dx: number, dz: number) {
  if (a.skitter || a.delay) return;
  start(a, Math.hypot(dx, dz) < 0.05 ? a.yaw : Math.atan2(dx, dz));
  a.scream = 1.5;
}
export function step(a: Runner, dt: number) {
  if (a.sprint) {
    a.sprint.age += dt;
    if (a.sprint.age >= sprintSeconds - 1e-8) a.sprint = undefined;
    // Scream for the whole sprint, or briefly when something stops it at once.
    else if (a.scream) a.scream = 1.5;
  } else a.rest = Math.max(0, a.rest - dt);
  if (!a.sprint) a.scream = Math.max(0, a.scream - dt);
}

const free = (a: Runner) => !a.delay && !a.stun && !a.grabbed && !a.flight;
// Everyone a new sprinter passes near reacts, each at a random moment before its
// first second is up. It may be well ahead of them by then.
export function rally(crowd: readonly Runner[], dt: number) {
  if (!dt) return;
  const leaders = crowd.filter((a) => a.sprint && a.sprint.age < rallySeconds && free(a));
  for (const a of crowd) {
    if (a.skitter || a.sprint || a.rest || a.climbing || !free(a)) {
      a.cue = undefined;
      continue;
    }
    if (!a.cue) {
      const leader = leaders.find((b) => b.aboard === a.aboard && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= rallyRange * rallyRange);
      if (leader) a.cue = { sprint: leader.sprint!, wait: chance() * (rallySeconds - leader.sprint!.age) };
    }
    if (a.cue && (a.cue.wait -= dt) <= 0) start(a, a.cue.sprint.heading);
  }
}
