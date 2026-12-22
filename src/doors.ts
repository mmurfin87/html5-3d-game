import { isVan, Structure, type Position } from "./ship.ts";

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

export const modes = ["Auto", "Manual"] as const;
type Mode = typeof modes[number];

export class CabDoors {
  readonly structure: Structure;
  constructor(structure = new Structure()) { this.structure = structure; }
  get physical() {
    return isVan(this.structure.plan) ? this.cabLeaves : this.leaves;
  }
  readonly leaves = entrances.map((door) => ({ ...door, open: 0, hold: 0, mode: "Auto" as Mode, manualOpen: false,
    // Set while the crew have locked this door, to the state it goes back to.
    secured: undefined as "Auto" | "Open" | undefined,
    setMode(mode: Mode) {
      this.secured = undefined;
      if (this.mode === mode) return;
      this.mode = mode;
      this.hold = 0;
      this.manualOpen = false;
    },
    toggleManual() {
      if (this.mode !== "Manual") return;
      this.secured = undefined;
      this.manualOpen = !this.manualOpen;
      this.hold = 0;
    },
    slide: door.name === "Port bow" ? 1 : -1 }));

  readonly cabLeaves = this.leaves.filter(d => d.name === "Port" || d.name === "Patio" || d.name === "Cockpit");

  setAll(mode: Mode) {
    for (const door of this.physical) door.setMode(mode);
  }

  lockdown() {
    this.setAll("Manual");
    // Reissuing lockdown must also close doors already in Manual.
    for (const door of this.physical) {
      door.manualOpen = false;
      door.hold = 0;
    }
  }

  nearest(p: Position) {
    let range = 1.1;
    let nearest: typeof this.leaves[number] | undefined;
    for (const door of this.physical) {
      const distance = Math.hypot(p.x - door.x, p.z - door.z);
      if (door.deck === p.deck && distance < range) {
        nearest = door;
        range = distance;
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
        door.hold = 0.32;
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
    return this.leaves.some(d => {
      if (d.deck !== deck) return false;
      const axis = d.axis, cross = axis === "x" ? "z" : "x";
      const start = from[axis] - d[axis], end = to[axis] - d[axis];
      if (start * end >= 0 && (Math.abs(end) >= radius || Math.abs(end) >= Math.abs(start)))
        return false;
      const t = Math.min(1, start / (start - end));
      const across = from[cross] + (to[cross] - from[cross])*t - d[cross];
      if (Math.abs(across) >= 0.5 + radius) return false;
      return (d.mode === "Manual" && !d.manualOpen) ||
        Math.abs(across - d.slide*d.open) < 0.5 + radius - 1e-8;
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
