import { isVan, type Structure, type Position } from "./ship.ts";

// Axis is the direction of travel. Each leaf slides one cell toward the
// other axis, into the adjoining wall.
export const entrances = [
  { deck: 0, name: "Port", x: -3.5, z: -8, axis: "x" },
  { deck: 0, name: "Patio", x: 0.5, z: -8, axis: "x" },
  { deck: 0, name: "Cockpit", x: 0, z: -7.5, axis: "z" },
  { deck: -1, name: "Engineering", x: 0, z: -9.54, axis: "z" },
  { deck: 0, name: "Port bow", x: -4, z: -7.5, axis: "z" },
  { deck: 0, name: "Main patio", x: 3, z: -7.5, axis: "z" },
  { deck: 2, name: "Greenhouse", x: 0, z: 7.5, axis: "z" },
  ...[-1, 1].flatMap(side => [-5, 0, 5].map((z, i) => ({
    deck: 0, x: side * 4.5, z, axis: "x" as const,
    name: (side < 0 ? "Port " : "Starboard ") + ["fore", "mid", "aft"][i],
  }))).filter(door => door.name !== "Starboard fore"),
] as const;

type Mode = "Auto" | "Manual";

// Close enough to push a door without lining up with it first.
export const doorReach = 1.5;
const pressOpen = 3; // Seconds a pressed door stays open when it closes itself.

export function doorTitle(door: {name: string}, camper: boolean) {
  if (!camper) return door.name;
  return door.name === "Patio" ? "Starboard" : door.name === "Cockpit" ? "Living area" : door.name;
}

// Looking through the doorway, not just toward it. The Patio and Cockpit doors
// share a corner, so a bearing alone cannot tell them apart.
export function faces(p: Pick<Position,"x"|"z">, facing: Pick<Position,"x"|"z">,
  door: {x: number; z: number; axis: "x"|"z"}) {
  const cross = door.axis === "x" ? "z" : "x";
  const ahead = facing[door.axis] * Math.sign(door[door.axis] - p[door.axis]);
  return ahead > 0.7 * Math.hypot(facing.x, facing.z) && Math.abs(door[cross] - p[cross]) < 0.9;
}

export class CabDoors {
  readonly structure: Structure;
  constructor(structure: Structure) { this.structure = structure; }
  get physical() {
    return isVan(this.structure.plan) ? this.cabLeaves : this.leaves;
  }
  // The whole vehicle is either in Auto or in lockdown, where every door waits
  // for a press.
  auto = true;
  // Counts the player's own Auto and Lockdown commands, which outrank the crew.
  commands = 0;
  get locked() { return !this.auto || this.leaves.some(d => d.secured); }
  readonly leaves = entrances.map((door) => ({ ...door, open: 0, hold: 0, mode: "Auto" as Mode, manualOpen: false,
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
    slide: door.name === "Port bow" ? 1 : -1 }));

  readonly cabLeaves = this.leaves.filter(d => d.name === "Port" || d.name === "Patio" || d.name === "Cockpit");

  setAuto(on: boolean) {
    this.auto = on;
    this.commands++;
    for (const door of this.leaves) door.setMode(on ? "Auto" : "Manual");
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
    let nearest: typeof this.leaves[number] | undefined;
    for (const door of this.physical) {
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

  sense(p: Position, dx: number, dz: number, skitter = false) {
    for (const door of this.physical) {
      // Only Auto responds to a Skitter. The player safety hold must never
      // reverse a manual close for an approaching creature.
      if (skitter && door.mode !== "Auto") continue;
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
      ) {
        door.hold = Math.max(door.hold, 0.32);
      }
    }
  }

  step(p: Position, dx: number, dz: number, dt: number) {
    for (const door of this.leaves) door.hold = Math.max(0, door.hold - dt);
    this.sense(p, dx, dz);
    for (const door of this.leaves) {
      door.open = Math.max(
        0,
        Math.min(1, door.open + dt * (door.hold || door.manualOpen ? 6 : -3)),
      );
    }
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
    return this.physical.some((d) => {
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
