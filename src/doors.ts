import type { Structure, Position } from "./ship.ts";
import type { Definition, Door } from "./definitions.ts";

type Mode = "Auto" | "Manual";

// Close enough to push a door without lining up with it first.
export const doorReach = 1.5;
export const pressOpen = 3; // Seconds a pressed door stays open when it closes itself.

// Looking through the doorway, not just toward it. The Patio and Cockpit doors
// share a corner, so a bearing alone cannot tell them apart.
export function faces(p: Pick<Position,"x"|"z">, facing: Pick<Position,"x"|"z">,
  door: {x: number; z: number; axis: "x"|"z"}) {
  const cross = door.axis === "x" ? "z" : "x";
  const ahead = facing[door.axis] * Math.sign(door[door.axis] - p[door.axis]);
  return ahead > 0.7 * Math.hypot(facing.x, facing.z) && Math.abs(door[cross] - p[cross]) < 0.9;
}

const senseHold = 0.32;

// A door's own state, on a vehicle or in a building.
export function fit<D extends object>(door: D, auto: boolean) {
  return { ...door, open: 0, hold: 0, mode: (auto ? "Auto" : "Manual") as Mode, manualOpen: false,
    // Someone aboard is in or approaching the doorway this tick.
    wanted: false,
    // Set while the crew have locked this door, to the state it goes back to.
    secured: undefined as "Auto" | "Open" | undefined,
    // Someone ran out in a lockdown and never looked back. Stays open until shut.
    ajar: false,
    leaveOpen() {
      this.manualOpen = this.ajar = true;
    },
    shutAgain() {
      this.manualOpen = this.ajar = false;
      this.hold = 0;
    },
    setMode(mode: Mode) {
      if (this.ajar) this.shutAgain();
      this.secured = undefined;
      if (this.mode === mode) return;
      this.mode = mode;
      this.hold = 0;
      this.manualOpen = false;
    },
    // A press always does something. A door that closes itself, or that the
    // crew have locked, opens long enough to walk through.
    press() {
      if (this.ajar) return this.shutAgain();
      if (this.mode === "Auto" || this.secured) {
        this.hold = pressOpen;
        return;
      }
      this.manualOpen = !this.manualOpen;
      this.hold = 0;
    },
    advance(dt: number) {
      this.hold = Math.max(0, this.hold - dt);
      if (this.wanted) this.hold = Math.max(this.hold, senseHold);
      this.wanted = false;
      this.open = Math.max(0, Math.min(1, this.open + dt * (this.hold || this.manualOpen ? 6 : -3)));
    } };
}
export type Leaf = ReturnType<typeof fit<Door>>;

export class CabDoors {
  readonly structure: Structure;
  #definition?: Definition;
  #leaves: Leaf[] = [];
  #fitted = new Map<Door, Leaf>();
  constructor(structure: Structure) { this.structure = structure; }
  // The whole vehicle is either in Auto or in lockdown, where every door waits
  // for a press.
  auto = true;
  // Counts the player's own Auto and Lockdown commands, which outrank the crew.
  commands = 0;
  // The doors this vehicle has. An edit can turn it into another type, which
  // keeps the state of the doors they share.
  get leaves(): readonly Leaf[] {
    const { definition } = this.structure;
    if (definition !== this.#definition) {
      this.#fitted = new Map(definition.doors.map(d => [d, this.#fitted.get(d) ?? fit(d, this.auto)]));
      this.#leaves = [...this.#fitted.values()];
      this.#definition = definition;
    }
    return this.#leaves;
  }
  leaf(name: string) { return this.leaves.find(d => d.name === name); }
  title(door: Pick<Door, "name">) { return this.structure.definition.titles?.[door.name] ?? door.name; }
  get locked() { return !this.auto || this.leaves.some(d => d.secured); }

  setAuto(on: boolean) {
    const { leaves } = this;
    this.auto = on;
    this.commands++;
    for (const door of leaves) door.setMode(on ? "Auto" : "Manual");
  }

  lockdown() {
    this.setAuto(false);
    // Reissuing lockdown must also close doors opened since.
    for (const door of this.leaves) {
      door.manualOpen = false;
      door.hold = 0;
    }
  }

  // Doors can stand side by side, so favor the one the player is facing.
  nearest(p: Position, facing?: Pick<Position,"x"|"z">) {
    let best = Infinity;
    let nearest: Leaf | undefined;
    for (const door of this.leaves) {
      const distance = Math.hypot(p.x - door.x, p.z - door.z);
      if (door.deck !== p.deck || distance >= doorReach) continue;
      const score = distance * (facing && faces(p, facing, door) ? 0.4 : 1);
      if (score < best) {
        nearest = door;
        best = score;
      }
    }
    return nearest;
  }

  private *near(p: Position, dx: number, dz: number) {
    for (const door of this.leaves) {
      const side = door.axis === "x";
      const distance = p[door.axis] - door[door.axis];
      const across = side ? p.z - door.z : p.x - door.x;
      const approaching =
        distance * (side ? dx : dz) < 0 && Math.abs(distance) < 1.25;
      // Manual closing waits for a clear threshold, but cannot trigger a closed leaf.
      const occupied = door.mode !== "Auto" ? door.open > 0 && Math.abs(distance) < 0.2 : Math.abs(distance) < 0.3;
      if (
        p.deck === door.deck &&
        Math.abs(across) < 0.72 &&
        ((approaching && door.mode === "Auto") || occupied)
      ) yield door;
    }
  }

  // Call for each player every tick, then advance the doors once for all.
  approach(p: Position, dx: number, dz: number) {
    for (const door of this.near(p, dx, dz)) door.wanted = true;
  }

  // Animals, crew and creatures hold a door from the moment they reach it.
  sense(p: Position, dx: number, dz: number, skitter = false) {
    for (const door of this.near(p, dx, dz)) {
      // Only Auto responds to a Skitter. The player safety hold must never
      // reverse a manual close for an approaching creature.
      if (skitter && door.mode !== "Auto") continue;
      door.hold = Math.max(door.hold, senseHold);
    }
  }

  advance(dt: number) {
    for (const door of this.leaves) door.advance(dt);
  }

  // After a jump in time or place, open only the doors someone stands in.
  settle(people: Position[]) {
    for (const door of this.leaves) {
      door.hold = 0;
      door.wanted = false;
      door.open = people.some(p => p.deck === door.deck && Math.abs(p[door.axis] - door[door.axis]) < .2 &&
        Math.hypot(p.x - door.x, p.z - door.z) < .74) ? 1 : 0;
    }
    for (const p of people) this.approach(p, 0, 0);
    this.advance(1);
  }

  // Test the full movement or bite, including commands issued while a leaf
  // is still sliding. A creature already past the plane can move away.
  blocksSkitter(from: Pick<Position,"x"|"z">, to: Pick<Position,"x"|"z">, radius: number, deck = 0) {
    return !!this.leafBetween(from, to, radius, deck);
  }

  leafBetween(from: Pick<Position,"x"|"z">, to: Pick<Position,"x"|"z">, radius: number, deck = 0) {
    return this.leaves.find(d => {
      if (d.deck !== deck) return false;
      const axis = d.axis, cross = axis === "x" ? "z" : "x";
      const start = from[axis] - d[axis], end = to[axis] - d[axis];
      if (start * end >= 0 && (Math.abs(end) >= radius || Math.abs(end) >= Math.abs(start)))
        return false;
      const t = Math.min(1, start / (start - end));
      const across = from[cross] + (to[cross] - from[cross])*t - d[cross];
      if (Math.abs(across) >= 0.5 + radius) return false;
      // Only the leaf itself is in the way, whatever the door is set to do.
      return Math.abs(across - d.slide*d.open) < 0.5 + radius - 1e-8;
    });
  }

  blocks(x: number, z: number, radius: number, deck = 0) {
    return this.leaves.some((d) => {
      if (d.deck !== deck) return false;
      const side = d.axis === "x";
      const distance = side ? x - d.x : z - d.z;
      const across = side ? z - d.z : x - d.x;
      return (
        Math.abs(distance) < radius &&
        Math.abs(across) < 0.5 + radius &&
        Math.abs(across - d.slide * d.open) < 0.5 + radius - 1e-8
      );
    });
  }
}
