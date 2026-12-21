import { exposed } from "./exposure.ts";
import { footing, type Deposit } from "./snow.ts";
import type { Position } from "./ship.ts";

export type Sky = { type: string; mm: number };
type Condition = "rain" | "falling snow" | "snow underfoot";
type Encounter = { kind: Condition; intensity: number };
export type Reaction = {
  kind: Condition;
  mood: "Play" | "Inspect" | "Dislike";
  label: string;
  start: number;
  reward: number;
};
export const reactionSeconds = 6;
export function weatherState() {
  return {
    last: {} as Partial<Record<Condition, number>>,
    reaction: undefined as Reaction | undefined,
  };
}

// Deposits can persist on a clear day and even drift through an open door.
export function conditionsAt(p: Position, snow?: Deposit[], sky?: Sky) {
  const result: Encounter[] = [];
  const depth = footing(snow, p);
  if (depth >= 0.01)
    result.push({
      kind: "snow underfoot",
      intensity: Math.min(1, depth / 0.4),
    });
  if (sky && sky.mm > 0 && exposed(p)) {
    const intensity = Math.min(1, Math.sqrt(sky.mm / 40));
    if (sky.type === "Snow") result.push({ kind: "falling snow", intensity });
    if (["Rain", "Drizzle", "Sleet"].includes(sky.type))
      result.push({ kind: "rain", intensity });
  }
  return result;
}

type Profile = {
  activity: number;
  curiosity: number;
  confidence: number;
  sensitivity: number;
};
export function encounter(
  state: ReturnType<typeof weatherState>,
  time: number,
  conditions: Encounter[],
  p: Profile,
  preference: (kind: Condition) => number,
) {
  if (state.reaction && time - state.reaction.start < reactionSeconds) return;
  const next = conditions.find(
    (c) => time - (state.last[c.kind] ?? -Infinity) >= 60,
  );
  if (!next) return;
  const { kind, intensity } = next;
  const interest =
    0.38 * p.activity +
    0.32 * p.curiosity +
    0.3 * p.confidence -
    0.36 * p.sensitivity +
    (kind === "rain" ? -0.12 : 0.06) -
    0.32 * intensity +
    0.35 * (preference(kind) - 0.5);
  const mood =
    interest > 0.45 ? "Play" : interest > 0.14 ? "Inspect" : "Dislike";
  const label =
    mood === "Play"
      ? "Loves the " + kind
      : mood === "Inspect"
        ? "Curious about the " + kind
        : "Dislikes the " + kind;
  state.last[kind] = time;
  return (state.reaction = {
    kind,
    mood,
    label,
    start: time,
    reward: mood === "Play" ? 0.95 : mood === "Inspect" ? 0.62 : 0.05,
  });
}
