import { chance } from "./chance.ts";

export const enemyKinds = ["zombies", "skitters", "eagles"] as const;
export type EnemyKind = typeof enemyKinds[number];
export type GroupSetting = { enabled: boolean; size: number }; // Size is the average group.
export type EnemySettings = Record<EnemyKind, GroupSetting>;

export const largestGroup: Record<EnemyKind, number> = { zombies: 60, skitters: 20, eagles: 10 };
// Where zombies far from everyone walk as herds, a group of them can be a great many.
export const largestHerd = 2000;
export const largest = (kind: EnemyKind, herds = false) => kind === "zombies" && herds ? largestHerd : largestGroup[kind];
// Every kind, for whatever is not told which to have.
export const everyEnemy = (): EnemySettings => ({
  zombies: { enabled: true, size: 15 },
  skitters: { enabled: true, size: 7 },
  eagles: { enabled: true, size: 3 },
});
// What a new game or world starts with: only zombies, until someone asks for the others.
export const enemyDefaults = (): EnemySettings => ({
  zombies: { enabled: true, size: 7 },
  skitters: { enabled: false, size: 7 },
  eagles: { enabled: false, size: 3 },
});

// Vary each group evenly, by up to half, around the average.
export function groupSize(average: number) {
  const spread = Math.floor(average / 2);
  return average - spread + Math.floor(chance() * (2 * spread + 1));
}

// Browser storage can hold anything, so take only what makes sense.
export function readEnemySettings(text: string | null, herds = false): EnemySettings {
  const settings = enemyDefaults();
  let saved: Partial<Record<EnemyKind, Partial<GroupSetting> | null>> | null = null;
  try { saved = JSON.parse(text ?? "null"); } catch {}
  for (const kind of enemyKinds) {
    const { enabled, size } = saved?.[kind] ?? {};
    if (typeof enabled === "boolean") settings[kind].enabled = enabled;
    if (Number.isInteger(size) && size! >= 1 && size! <= largest(kind, herds)) settings[kind].size = size!;
  }
  return settings;
}
