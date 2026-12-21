// All needs and energy levels are fractions. Species supply their own site
// preferences and can raise sleep pressure independently of fatigue at dusk.
export type RestNeeds = {
  energy: number;
  drainPerSecond: number;
  sleepPressure?: number;
};

export function restUrgency({energy, sleepPressure = 0}: RestNeeds) {
  return Math.max(1 - energy, sleepPressure);
}

// Suitability includes species-specific preferences (pillows, perches, company).
// The same destination becomes less attractive as the trip eats into reserves.
export function restScore(needs: RestNeeds, suitability: number, seconds: number) {
  const urgency = restUrgency(needs);
  const travelEnergy = seconds * needs.drainPerSecond;
  const reserve = Math.max(.15, needs.energy);
  const exhaustion = Math.max(0, .25 - needs.energy);
  return 1.4 * urgency + 2 * exhaustion + suitability - .018 * seconds - .5 * travelEnergy / reserve;
}

// Callers handle external interruptions (danger, calls, loss of the site).
export function keepSleeping(needs: RestNeeds, slept: number, minimum: number, wakeEnergy: number) {
  return slept < minimum || restUrgency(needs) > 1 - wakeEnergy;
}
