import type { Position } from "./ship.ts";

// Axis is the direction of travel. Each leaf slides one cell toward the
// negative end of the other axis, into the adjoining wall.
export const entrances = [
  { deck: 0, name: "Port", x: -3.5, z: -8, axis: "x" },
  { deck: 0, name: "Patio", x: 0.5, z: -8, axis: "x" },
  { deck: 0, name: "Engineering", x: 0, z: -7.5, axis: "z" },
  { deck: -1, name: "Electronics", x: 0, z: -9.54, axis: "z" },
] as const;

export class CabDoors {
  readonly leaves = entrances.map((door) => ({ ...door, open: 0, hold: 0 }));

  sense(p: Position, dx: number, dz: number) {
    for (const door of this.leaves) {
      const side = door.axis === "x";
      const distance = p[door.axis] - door[door.axis];
      const across = side ? p.z - door.z : p.x - door.x;
      const approaching =
        distance * (side ? dx : dz) < 0 && Math.abs(distance) < 1.25;
      const occupied = Math.abs(distance) < 0.3;
      if (
        p.deck === door.deck &&
        Math.abs(across) < 0.72 &&
        (approaching || occupied)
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
        Math.min(1, door.open + dt * (door.hold ? 6 : -3)),
      );
    }
  }

  blocks(x: number, z: number, radius: number, deck = 0) {
    return this.leaves.some((d) => {
      if (d.deck !== deck) return false;
      const side = d.axis === "x";
      const distance = side ? x - d.x : z - d.z;
      const across = side ? z - d.z : x - d.x;
      return (
        Math.abs(distance) < radius + 0.025 &&
        Math.abs(across + d.open) < 0.5 + radius - 1e-8
      );
    });
  }
}
