// A direction in the vehicle's frame: +x is starboard and +z is aft.
export type Heading = {
  x: number;
  z: number;
  // The camera has turned since this direction was pressed.
  held: boolean;
};

// Turns one player's keys or thumbstick into vehicle directions. On the side
// walkways the camera looks across the vehicle, so the controls turn with it.
export class WalkControls {
  // Keep the direction of a held key through a camera cut until the next input.
  // A thumbstick never holds perfectly still, so only a real turn counts as new.
  private last?: { right: number; down: number };
  private frame = 0;
  reset() { this.last = undefined; }
  // Input relative to the outside camera. `side` is the walkway it is watching.
  follow(right: number, down: number, side: number): Heading {
    const { last } = this;
    if (!right && !down) {
      this.last = undefined;
      return { x: 0, z: 0, held: false };
    }
    if (!last || right*last.right + down*last.down <
        .76 * Math.hypot(right,down) * Math.hypot(last.right,last.down)) {
      this.last = { right, down };
      this.frame = side;
    }
    const { frame } = this;
    return { x: frame ? down * frame : right, z: frame ? -right * frame : down, held: frame !== side };
  }
  // Input relative to the player's own eyes.
  look(right: number, down: number, yaw: number): Heading {
    this.reset();
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    return { x: right * cos + down * sin, z: down * cos - right * sin, held: false };
  }
}
