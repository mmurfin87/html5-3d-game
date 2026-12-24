import { chance } from "./chance.ts";

export const enemyKinds = ["zombies", "skitters", "eagles"] as const;
export type EnemyKind = typeof enemyKinds[number];
export type GroupSetting = { enabled: boolean; size: number }; // Size is the average group.
export type EnemySettings = Record<EnemyKind, GroupSetting>;

export const largestGroup: Record<EnemyKind, number> = { zombies: 60, skitters: 20, eagles: 10 };
export const enemyDefaults = (): EnemySettings => ({
  zombies: { enabled: true, size: 15 },
  skitters: { enabled: true, size: 7 },
  eagles: { enabled: true, size: 3 },
});

// Vary each group evenly, by up to half, around the average.
export function groupSize(average: number) {
  const spread = Math.floor(average / 2);
  return average - spread + Math.floor(chance() * (2 * spread + 1));
}

// Browser storage can hold anything, so take only what makes sense.
export function readEnemySettings(text: string | null): EnemySettings {
  const settings = enemyDefaults();
  let saved: Partial<Record<EnemyKind, Partial<GroupSetting> | null>> | null = null;
  try { saved = JSON.parse(text ?? "null"); } catch {}
  for (const kind of enemyKinds) {
    const { enabled, size } = saved?.[kind] ?? {};
    if (typeof enabled === "boolean") settings[kind].enabled = enabled;
    if (Number.isInteger(size) && size! >= 1 && size! <= largestGroup[kind]) settings[kind].size = size!;
  }
  return settings;
}
