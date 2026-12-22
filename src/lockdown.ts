import type { Defense } from "./dogs.ts";
import type { CabDoors } from "./doors.ts";
import { flat } from "./dogRoutes.ts";
import type { Position } from "./ship.ts";
import type { FloorMap } from "./travel.ts";

type Leaf = CabDoors["leaves"][number];
type Raider = Defense["voices"][number];
const swarmSize = 3;
const calm = 8; // Seconds without a skitter outside before standing down.
// Only leads from one room to another.
const interior = (d: Leaf) => d.name === "Cockpit";
// Distance from the hull, along the road.
const gap = (a: Position) => Math.hypot(Math.max(0, Math.abs(a.x) - 5), Math.max(0, Math.abs(a.z) - 9));

// The crew's own lockdown. Doors return to the way the player left them, and
// any door the player touches in the meantime stays under their control.
export class Lockdown {
  alarm = false;
  danger = false; // On the hull, or about to be.
  sealed = false;
  raiders: Raider[] = [];
  onAlarm?: () => void;
  onClear?: () => void;
  private doors: CabDoors;
  private time = 0;
  private commands = 0;
  private until = -Infinity;
  private ours = new Set<Leaf>();
  private released = new Set<Leaf>();
  private passing = new Map<Leaf, number>();
  private map?: FloorMap;
  private inside = new Set<Position>();
  private engineering = new Set<Position>();
  constructor(doors: CabDoors) { this.doors = doors; }

  get swarm() { return this.raiders.length >= swarmSize; }
  private get exits() { return this.doors.physical.filter((d) => !interior(d)); }

  private survey(map: FloorMap) {
    if (map === this.map) return;
    this.map = map;
    const flood = (...starts: (Position | undefined)[]) => {
      const found = new Set(starts.filter((p) => p !== undefined));
      for (const p of found)
        for (const { to, door } of map.edges.get(p)!)
          if (!door || interior(door)) found.add(to);
      return found;
    };
    this.inside = flood(map.cells.get("0,-7"), map.cells.get("0,-8"));
    this.engineering = flood(map.cells.get("-1:0,-9"));
  }
  outside(anchor: Position) { return !this.inside.has(anchor) && !this.engineering.has(anchor); }
  // Is this a sensible place to send someone while the alarm is up?
  permits(from: Position, to: Position, kind: string) {
    if (!this.alarm) return true;
    if (this.outside(to)) return (kind === "Gun" && !this.danger) || (kind === "Defend" && !this.swarm);
    return this.engineering.has(from) === this.engineering.has(to) || (!this.danger && kind === "Breaker") ||
      (this.engineering.has(to) && this.outside(from));
  }

  // Whether going out means unlocking something.
  get closed() { return this.alarm || this.doors.locked; }
  get ajar() { return this.exits.filter((d) => d.ajar); }
  // Throw a locked door open and forget about it, whatever is on the other side.
  // Returns true if it was shut until now.
  breach(d: Leaf) {
    if (d.mode === "Auto" || (d.manualOpen && !this.passing.has(d))) return false;
    this.passing.delete(d);
    d.leaveOpen();
    return true;
  }
  // Where to stand to shut a door from the safe side.
  threshold(d: Leaf) {
    let found: Position | undefined;
    for (const [p, edges] of this.map?.edges ?? [])
      if (edges.some((e) => e.door === d) && (!found || !this.outside(p))) found = p;
    return found;
  }

  private shut(d: Leaf) {
    if (this.released.has(d) || this.ours.has(d) || (d.mode === "Manual" && !d.manualOpen)) return;
    d.secured = d.mode === "Auto" ? "Auto" : "Open";
    d.mode = "Manual";
    d.manualOpen = false;
    d.hold = 0;
    this.ours.add(d);
  }
  seal() {
    this.sealed = true;
    for (const d of this.exits) this.shut(d);
  }
  // Crew carry keys, but nobody opens up with a skitter waiting outside.
  // With automatic doors off they work each one by hand and shut it behind them.
  admit(d: Leaf) {
    if (d.mode === "Auto" || (d.manualOpen && !this.passing.has(d))) return;
    if (this.raiders.some((a) => flat(a, d) < 3)) return;
    d.manualOpen = true;
    this.passing.set(d, this.time + 0.5);
  }
  private restore() {
    for (const d of this.doors.leaves) if (d.ajar) d.shutAgain();
    for (const d of this.ours) {
      if (!d.secured) continue;
      const { secured } = d;
      d.secured = undefined;
      d.mode = secured === "Auto" ? "Auto" : "Manual";
      d.manualOpen = secured === "Open";
    }
    this.ours.clear();
    this.released.clear();
    this.passing.clear();
    this.sealed = false;
  }
  reset() {
    this.restore();
    this.alarm = this.danger = false;
    this.raiders = [];
    this.until = -Infinity;
  }
  // Hands are the crew free to push a door shut as they pass it.
  step(dt: number, map: FloorMap, voices: readonly Raider[], hands: Position[]) {
    this.time += dt;
    this.survey(map);
    for (const [d, until] of this.passing) {
      if (until > this.time) continue;
      this.passing.delete(d);
      if (d.mode === "Manual") d.manualOpen = false;
    }
    const loose = voices.filter((a) => a.skitter && !a.delay && (!a.aboard || a.climbing));
    const close = loose.filter((a) => a.climbing || gap(a) < 45);
    this.raiders = close.length >= swarmSize ? close : close.filter((a) => a.climbing || gap(a) < 25);
    if (this.raiders.length) this.until = this.time + calm;
    this.danger = this.raiders.some((a) => a.climbing || gap(a) < 10);
    const before = this.alarm;
    this.alarm = this.time < this.until;
    if (!this.alarm) {
      if (!before) return;
      const locked = this.ours.size;
      this.restore();
      if (locked) this.onClear?.();
      return;
    }
    if (!before) this.onAlarm?.();
    // Auto or Lockdown pressed by the player settles every door for this alarm.
    else if (this.commands !== this.doors.commands) {
      this.ours.clear();
      for (const d of this.exits) this.released.add(d);
    }
    this.commands = this.doors.commands;
    for (const d of this.ours) {
      if (!d.secured) {
        this.ours.delete(d);
        this.released.add(d);
      }
    }
    for (const d of this.exits)
      if (this.sealed || hands.some((p) => p.deck === d.deck && flat(p, d) < 1.6)) this.shut(d);
  }
}
