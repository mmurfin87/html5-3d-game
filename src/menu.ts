import {
  decks,
  getLayout,
  original,
  tile,
  type Layout,
  type Walker,
} from "./ship.ts";
import { editable, tools, validateLayout } from "./layout.ts";
import { decode, type capture, type SaveStore } from "./saves.ts";

type Save = ReturnType<typeof capture>;
export function menu(
  store: SaveStore,
  walker: Walker,
  snapshot: () => Save,
  load: (s: Save) => void,
  apply: (plan: Layout) => void,
  pause: () => void,
) {
  const el = (id: string) => document.getElementById(id)!;
  const modal = el("manage") as HTMLDialogElement;
  const message = el("notice");
  const deck = el("editDeck") as HTMLSelectElement;
  const brush = el("brush") as HTMLSelectElement;
  const slots = el("slots"),
    grid = el("plan");
  let draft: Layout = {},
    undo: Layout[] = [],
    redo: Layout[] = [];
  let busy = false;
  function fail(e: unknown) {
    message.textContent =
      e instanceof Error ? e.message : "Could not complete that action.";
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      busy = false;
    }
  }
  function button(name: string, click: () => void) {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = click;
    return b;
  }
  async function refresh() {
    slots.replaceChildren();
    for (const slot of ["1", "2", "3"]) {
      const raw = await store.read(slot);
      let saved: Save | undefined;
      const row = document.createElement("div");
      const info = document.createElement("span");
      info.textContent = "Slot " + slot + " · Empty";
      if (raw !== null) {
        try {
          saved = decode(raw);
          info.textContent =
            "Slot " +
            slot +
            " · Day " +
            saved.journey.day +
            " · " +
            Math.round(saved.journey.charge) +
            "%\n" +
            new Date(saved.savedAt).toLocaleString();
        } catch {
          info.textContent = "Slot " + slot + " · Unreadable save";
        }
      }
      const save = button("Save", () =>
        run(async () => {
          if (
            raw !== null &&
            !confirm("Replace the save in slot " + slot + "?")
          )
            return;
          const data = JSON.stringify(snapshot());
          decode(data);
          await store.write(slot, data);
          message.textContent = "Saved to slot " + slot + ".";
          await refresh();
        }),
      );
      const restore = button("Load", () =>
        run(async () => {
          if (
            !confirm(
              "Load slot " + slot + " and replace the current unsaved game?",
            )
          )
            return;
          const data = await store.read(slot);
          if (!data) throw Error("Save missing.");
          load(decode(data));
          modal.close();
        }),
      );
      restore.disabled = !saved;
      row.append(info, save, restore);
      slots.append(row);
    }
  }
  function open() {
    if (modal.open || document.querySelector("dialog[open]")) return;
    pause();
    el("editor").hidden = true;
    el("saves").hidden = false;
    message.textContent = "";
    modal.showModal();
    run(refresh);
  }
  el("menu").onclick = el("driverMenu").onclick = open;
  el("resume").onclick = () => {
    if (!busy) modal.close();
  };
  modal.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  window.addEventListener("keydown", (e) => {
    if (!e.repeat && e.code === "KeyM" && !e.ctrlKey && !e.metaKey) open();
  });
  for (const [i, name] of decks.slice(0, 3).entries())
    deck.add(new Option(name, String(i)));
  for (const [id, name] of Object.entries(tools))
    brush.add(new Option(name, id));
  function change(next: Layout) {
    undo.push(draft);
    redo = [];
    draft = next;
    draw();
  }
  function draw() {
    grid.replaceChildren();
    const d = Number(deck.value);
    for (let z = -7; z <= 7; z++)
      for (let x = -5; x <= 5; x++) {
        const key = [d, x, z].join(),
          kind = tile(d, x, z, draft);
        const cell = button("", () => {
          const next = { ...draft };
          if (brush.value === original(d, x, z)) delete next[key];
          else next[key] = brush.value;
          change(next);
        });
        const fixed = !editable(d, x, z);
        cell.disabled = fixed;
        cell.dataset.kind = kind;
        const legend: Record<string, string> = {
          floor: "·",
          void: "",
          walk: "–",
          door: "↕",
          landing: "◆",
          stairs: "≋",
          wall: "▰",
          crop: "Cr",
          counter: "Co",
          plant: "P",
          engine: "M",
          locker: "L",
          bed: "B",
          table: "T",
        };
        cell.textContent = legend[kind] ?? kind;
        const here =
          walker.p.deck === d &&
          Math.round(walker.p.x) === x &&
          Math.round(walker.p.z) === z;
        if (here) cell.className = "here";
        cell.title =
          kind +
          " · column " +
          (x + 6) +
          ", row " +
          (z + 8) +
          (fixed ? " · fixed" : "") +
          (here ? " · you" : "");
        cell.setAttribute("aria-label", cell.title);
        grid.append(cell);
      }
    (el("undo") as HTMLButtonElement).disabled = !undo.length;
    (el("redo") as HTMLButtonElement).disabled = !redo.length;
    message.textContent =
      "Bow ↑ · Dim cells are fixed. Ring marks your position.";
    try {
      validateLayout(draft, walker.route ? undefined : walker.p);
    } catch (e) {
      fail(e);
    }
  }
  el("edit").onclick = () => {
    if (busy) return;
    draft = getLayout();
    undo = [];
    redo = [];
    deck.value = String([0, 1, 2].includes(walker.p.deck) ? walker.p.deck : 1);
    el("saves").hidden = true;
    el("editor").hidden = false;
    draw();
  };
  deck.onchange = draw;
  el("undo").onclick = () => {
    if (undo.length) {
      redo.push(draft);
      draft = undo.pop()!;
      draw();
    }
  };
  el("redo").onclick = () => {
    if (redo.length) {
      undo.push(draft);
      draft = redo.pop()!;
      draw();
    }
  };
  el("resetPlan").onclick = () => change({});
  el("back").onclick = () => {
    el("editor").hidden = true;
    el("saves").hidden = false;
    message.textContent = "";
  };
  el("apply").onclick = () => {
    try {
      validateLayout(draft, walker.route ? undefined : walker.p);
      apply(draft);
      el("back").click();
      message.textContent = "Layout applied. Save to a slot to keep it.";
    } catch (e) {
      fail(e);
    }
  };
  el("export").onclick = () => {
    try {
      validateLayout(draft);
      const file = new Blob(
        [JSON.stringify({ version: 1, layout: draft }, null, 2)],
        { type: "application/json" },
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = "sanctuary-layout.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      fail(e);
    }
  };
  const input = el("importPlan") as HTMLInputElement;
  el("import").onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      if (file.size > 64000) throw Error("Layout file too large.");
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || data.journey)
        throw Error("Choose a version 1 layout file.");
      validateLayout(data.layout);
      change(data.layout);
    } catch (e) {
      fail(e);
    }
  };
  return modal;
}
