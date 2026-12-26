import type { Command } from "./commands.ts";
import type { WorldEvent } from "./events.ts";
import type { PlayerId } from "./player.ts";
import type { SnowNews } from "./snowNews.ts";

// What a server and the browsers playing on it say to each other, as JSON.

// Change this whenever either side would misunderstand the other.
export const protocolVersion = 10;

export type ToServer =
  // The first message. `key` is the world's password. `token` is what the server
  // gave this browser last time, so that it gets the same player back.
  | { t: "hello"; version: number; key: string; name: string; token?: string }
  // Commands are numbered from 1, so the browser knows which have been carried out.
  // `at` is the moment of the server's time that this browser was showing.
  | { t: "do"; n: number; at?: number; command: Command }
  // Ask to be a developer, who may use the weather and enemies consoles. The page
  // asks again each time it is let in.
  | { t: "developer"; key: string };
export type ToBrowser =
  // `run` changes whenever the server restarts. `map` is which map its world is on, and
  // which version of that map's files: a page has to have loaded the same.
  | { t: "welcome"; you: PlayerId; token: string; run?: string; map: { name: string; version: string }; state: unknown }
  // What changed since the last one. `at` is the server's own time in seconds,
  // which never stops. `done` is the last command from this browser that it includes,
  // and `since` is for how many ticks the world has run with it.
  | { t: "tick"; at: number; done: number; since: number; change?: Change; events: WorldEvent[];
    // For each vehicle.
    snow?: (SnowNews | null)[] }
  // Whether this browser is a developer now. If not, `why` says so in words.
  | { t: "developer"; ok: boolean; why?: string };
// Why the server closed the connection.
export const reasons = { protocol: 4000, version: 4001, key: 4003, full: 4008, replaced: 4009, slow: 4010, busy: 4011 } as const;
export type Reason = keyof typeof reasons;

// How one JSON value became another: a new value, or changes to some of its
// parts and the names of any that are gone.
export type Change = [1, unknown] | [0, Record<string, Change>, string[]?];
type Parts = Record<string, unknown>;
const parts = (v: unknown): v is Parts => typeof v === "object" && v !== null;

export function compare(from: unknown, to: unknown): Change | undefined {
  if (from === to) return;
  if (!parts(from) || !parts(to) || Array.isArray(from) !== Array.isArray(to) ||
    Array.isArray(from) && Array.isArray(to) && from.length !== to.length) return [1, to];
  const changed: [string, Change][] = [];
  for (const key of Object.keys(to)) {
    const change: Change | undefined = Object.hasOwn(from, key) ? compare(from[key], to[key]) : [1, to[key]];
    if (change) changed.push([key, change]);
  }
  const gone = Object.keys(from).filter((key) => !Object.hasOwn(to, key));
  if (gone.length) return [0, Object.fromEntries(changed), gone];
  if (changed.length) return [0, Object.fromEntries(changed)];
}
// Bring a value up to date in place, and return it.
export function amend(value: unknown, change: Change | undefined): unknown {
  if (!change) return value;
  if (change[0]) return change[1];
  const whole = value as Parts;
  for (const [key, part] of Object.entries(change[1])) whole[key] = amend(whole[key], part);
  for (const key of change[2] ?? []) delete whole[key];
  return whole;
}

// Each kind of value a command may carry. These throw on anything else.
type Check = (v: unknown) => boolean;
const number: Check = (v) => typeof v === "number" && Number.isFinite(v);
const whole: Check = (v) => Number.isInteger(v);
const flag: Check = (v) => typeof v === "boolean";
const text: Check = (v) => typeof v === "string" && v.length <= 60;
const either = (...all: unknown[]): Check => (v) => all.includes(v);
const maybe = (check: Check): Check => (v) => v === undefined || check(v);
const side: Check = either(0, 1);
const plan: Check = (v) => parts(v) && !Array.isArray(v) && Object.entries(v).length <= 2000 &&
  Object.entries(v).every(([k, tile]) => k.length <= 20 && text(tile));
// Leaving a command out of this list is a type error. `perform` decides whether
// a command makes sense where its player is.
const commands: { [K in Command["do"]]: { [P in Exclude<keyof Extract<Command, { do: K }>, "do">]-?: Check } } = {
  move: { x: number, z: number, held: flag, run: flag, effort: number, dig: flag },
  aim: { yaw: number, pitch: number, auto: flag },
  trigger: { held: flag },
  attend: { to: either("ship", "overview", "menu", "pause") },
  launch: {}, reload: {}, stand: {}, carry: {}, push: {}, resist: {}, call: {}, stop: {}, silence: {}, clearDestination: {},
  draw: { weapon: maybe(either("shotgun", "rifle")) },
  sit: { seat: text },
  emplace: { yaw: number },
  power: { flip: (v) => ["generator", "main", "auto", "lockdown"].includes(v as string) || whole(v) },
  door: { name: text },
  doors: { auto: flag },
  pull: { from: text },
  pet: { name: text },
  talk: { to: text },
  holdFire: { on: flag },
  layout: { plan },
  pace: { fast: flag },
  enemies: { on: flag },
  enemyKind: { kind: text, enabled: maybe(flag), size: maybe(whole) },
  spawn: { kind: text, one: flag },
  storm: { kind: text, x: number, y: number },
  stormSetting: { key: text, value: number },
  lightning: { x: number, y: number, z: number, target: text, victim: maybe(whole) },
  instrument: { id: text, on: flag },
  snowfall: {},
  season: { time: number },
  climateRate: { rate: number },
  freePower: { on: flag },
  steer: { throttle: number, steering: number },
  pilot: { on: flag },
  steps: { up: flag },
  panels: { out: flag },
  cruise: { speed: number },
  headlights: { to: text },
  cabLight: { to: text },
  light: { name: text, on: flag },
  device: { id: text, on: flag },
  breaker: { id: text, closed: flag },
  resetBreaker: { id: text },
  shedFirst: { id: text },
  climate: { room: text, target: maybe(number), mode: maybe(text), vent: maybe(flag) },
  tune: { channel: whole },
  radar: { view: maybe(text), range: maybe(number) },
  monitor: { side, mode: text, feed: maybe(whole) },
  roofCamera: { pan: number, tilt: number, zoom: number },
  destination: { road: whole, at: number },
};
// A command from another machine, with only the parts it should have, or
// undefined if it is not one.
export function readCommand(raw: unknown): Command | undefined {
  if (!parts(raw) || typeof raw.do !== "string" || !Object.hasOwn(commands, raw.do)) return;
  const out: Parts = { do: raw.do };
  for (const [key, check] of Object.entries(commands[raw.do as Command["do"]] as Record<string, Check>)) {
    const value = Object.hasOwn(raw, key) ? raw[key] : undefined;
    if (!check(value)) return;
    if (value !== undefined) out[key] = value;
  }
  return out as Command;
}
