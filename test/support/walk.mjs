// One tick of the doors with a single player aboard.
export function stepDoors(doors, p, dx, dz, dt) {
  doors.approach(p, dx, dz);
  doors.advance(dt);
}
// One tick for a player who is alone aboard, in the order the game uses.
export function stepAlone(walker, x, z, dt, ...rest) {
  walker.approach(x, z);
  walker.doors.advance(dt);
  return walker.step(x, z, dt, ...rest);
}
