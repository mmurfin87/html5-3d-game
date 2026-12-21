// Snapshot the animal's disposition before the interaction changes its bond.
export function response(
  social: number,
  confidence: number,
  trust: number,
  fear = 0,
) {
  return (
    (0.12 + 0.38 * social + 0.15 * confidence + 0.35 * trust) * (1 - 0.7 * fear)
  );
}
export function fade(age: number, duration: number) {
  if (age < 0 || age >= duration) return 0;
  return Math.min(1, age / 0.15, (duration - age) / 0.36);
}
export function clucks(strength: number) {
  return strength > 0.72 ? 3 : strength > 0.44 ? 2 : 1;
}
