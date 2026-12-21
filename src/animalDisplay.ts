export const fightSeconds = 8;
export const warningSeconds = 3;
export const rubSeconds = 4;

// Alternate one animal's leap with its rival's recoil. Both settle at the end.
export function spar(remaining: number, challenger: boolean) {
  const phase = (fightSeconds - remaining) * Math.PI * 2;
  const beat = Math.sin(phase) * (challenger ? 1 : -1);
  return {
    leap: Math.max(0, beat),
    recoil: Math.max(0, -beat),
    twist: Math.sin(phase * 2),
  };
}

// Trigger one sound per exchange even when a frame straddles the cue.
export function exchange(remaining: number, dt: number) {
  return (
    remaining > 0 &&
    remaining + dt < fightSeconds &&
    Math.floor(remaining + dt) !== Math.floor(remaining)
  );
}
