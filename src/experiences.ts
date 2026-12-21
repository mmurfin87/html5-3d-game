// Time uses the owning simulation's clock, which survives save/load.
export type Experience = {
  time: number;
  actor: string;
  kind: string;
  reason?: string;
  other: string;
  at: string;
  changes: Record<string, [number, number]>;
};
export function journal() {
  return { counts: {} as Record<string, number>, recent: [] as Experience[] };
}
export type Journal = ReturnType<typeof journal>;
export function record(log: Journal, event: Experience, limit = 24) {
  const key = [event.actor, event.kind, event.other].join(" / ");
  log.counts[key] = (log.counts[key] ?? 0) + 1;
  log.recent.push(event);
  if (log.recent.length > limit) log.recent.shift();
}
export function validJournal(log: Journal, limit = 24) {
  const obj = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);
  return (
    obj(log?.counts) &&
    Object.values(log.counts).every((n) => Number.isSafeInteger(n) && n >= 0) &&
    Array.isArray(log.recent) &&
    log.recent.length <= limit &&
    log.recent.every(
      (e) =>
        Number.isFinite(e?.time) &&
        (e.reason === undefined || typeof e.reason === "string") &&
        [e.actor, e.kind, e.other, e.at].every((s) => typeof s === "string") &&
        obj(e.changes) &&
        Object.values(e.changes).every(
          (pair) =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            pair.every(Number.isFinite),
        ),
    )
  );
}
// Evidence accumulates more slowly near either extreme, and can reverse.
export function adjust(value: number, quality: number, low = 0, high = 1) {
  return (
    value +
    Math.min(1, Math.abs(quality)) * ((quality > 0 ? high : low) - value)
  );
}
