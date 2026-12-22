// One tick for a world with a single vehicle.
export function stepJourney(journey, dt, ...rest) {
  journey.clock.advance(dt);
  return journey.step(dt, ...rest);
}
