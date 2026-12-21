// Multipliers relative to the current game balance.
export const stormDefaults = Object.freeze({
  size: 1, duration: 1, lightning: 1, snow: 1, rain: 1,
});
export type StormSettings = Record<keyof typeof stormDefaults, number>;
export const stormKeys = Object.keys(stormDefaults) as (keyof StormSettings)[];
export const minScale = .5, maxScale = 2;

// Radii in metres, lifetimes in climate seconds, bolt delay in real seconds.
export const stormBase = {
  radius: [1140,2400], life: [81,225],
  seeded: {radius:840, life:150},
  blizzard: {radius:1050, life:180},
  snow:3, rain:1.5, boltDelay:1.25,
} as const;
