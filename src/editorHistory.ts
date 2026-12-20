import type { Layout } from "./ship.ts";
import type { Landing } from "./staircase.ts";

export type Edit = { draft: Layout; start?: Landing; path: string };

export function sameLayout(a: Layout, b: Layout) {
  return Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(key => a[key] === b[key]);
}

// Each preview step and each committed layout are immutable snapshots.
export class EditorHistory {
  undo: Edit[] = [];
  redo: Edit[] = [];

  record(before: Edit, after: Edit) {
    if (before.start === after.start && before.path === after.path &&
        sameLayout(before.draft, after.draft)) return false;
    this.undo.push(before);
    this.redo.length = 0;
    return true;
  }

  move(current: Edit, direction: "undo" | "redo") {
    const next = this[direction].pop();
    if (next) this[direction === "undo" ? "redo" : "undo"].push(current);
    return next;
  }
}
