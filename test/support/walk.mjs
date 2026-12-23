import { WalkControls } from "../../src/walkControls.ts";

// One tick of the doors with a single player aboard.
export function stepDoors(doors, p, dx, dz, dt) {
  doors.approach(p, dx, dz);
  doors.advance(dt);
}
// One tick for a player who is alone aboard, in the order the game uses. Input
// is relative to the outside camera, like the keys: right and down the screen.
const controls = new WeakMap();
export function stepAlone(walker, right, down, dt, ...rest) {
  if (!controls.has(walker)) controls.set(walker, new WalkControls());
  const { x, z, held } = controls.get(walker).follow(right, down, walker.side);
  walker.held = held;
  walker.approach(x, z);
  walker.doors.advance(dt);
  return walker.step(x, z, dt, ...rest);
}
