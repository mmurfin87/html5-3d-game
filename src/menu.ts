import {
  decks,
  flightAt,
  stairsFor,
  upperZ,
  passage,
  getLayout,
  original,
  tile,
  type Layout,
  type Walker,
} from "./ship.ts";
import {
  editable,
  tools,
  validateLayout,
  proposed,
  changeFlight,
  type StairMode,
} from "./layout.ts";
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
  brush.add(new Option("Stairs", "stairs"), 1);
  const mode = el("stairMode") as HTMLSelectElement;
  const help = el("stairHelp");
  function describe() {
    const d = Number(deck.value);
    mode.hidden = help.hidden = brush.value !== "stairs";
    mode.options[0].disabled = d === 2;
    mode.options[1].disabled = d === 0;
    mode.options[2].disabled = d !== 1;
    if (mode.selectedOptions[0].disabled) mode.value = d === 2 ? "down" : "up";
    const l = proposed(d, 0, 0, mode.value as StairMode);
    help.textContent =
      decks[l.from] +
      " → " +
      decks[l.to] +
      ". " +
      (mode.value === "through"
        ? "Tap the aft tread. Two tread rows cross Habitat without a stop."
        : "Tap a tread. Platforms appear one row aft below and one row forward above.");
  }
  function validateDraft() {
    validateLayout(draft, walker.route ? undefined : walker.p);
    const r = walker.route;
    if (
      r &&
      !r.direction &&
      r.start.deck >= 0 &&
      r.end.deck >= 0 &&
      passage(r.start, draft)?.end.deck !== r.end.deck
    )
      throw Error("Finish climbing before replacing this staircase.");
  }
  function change(next: Layout) {
    undo.push(draft);
    redo = [];
    draft = next;
    draw();
  }
  function draw() {
    describe();
    grid.replaceChildren();
    const flights = stairsFor(draft);
    const d = Number(deck.value);
    for (let z = -7; z <= 7; z++)
      for (let x = -5; x <= 5; x++) {
        const key = [d, x, z].join(),
          kind = tile(d, x, z, draft);
        const flight = flightAt(d, x, z, flights);
        const cell = button("", () => {
          if (flight) {
            if (brush.value === "floor")
              change(changeFlight(draft, flight, false));
            else
              message.textContent =
                "Select Clear to remove this whole staircase.";
            return;
          }
          if (brush.value === "stairs") {
            const l = proposed(d, x, z, mode.value as StairMode);
            try {
              change(changeFlight(draft, l, true));
              validateDraft();
              message.textContent =
                "Platforms · " +
                decks[l.from] +
                " row " +
                (l.z + 8) +
                " and " +
                decks[l.to] +
                " row " +
                (upperZ(l) + 8) +
                ".";
            } catch (e) {
              fail(e);
            }
            return;
          }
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
          platform: "◇",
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
        const arrow = flight
          ? d === flight.from
            ? "↑"
            : d === flight.to
              ? "↓"
              : "↕"
          : "";
        cell.textContent = flight
          ? (kind === "landing" ? "◆" : "") + arrow
          : (legend[kind] ?? kind);
        if (brush.value === "stairs" && !fixed && !flight) {
          try {
            changeFlight(
              draft,
              proposed(d, x, z, mode.value as StairMode),
              true,
            );
            cell.dataset.available = "yes";
          } catch {
            /* Tap an unavailable cell to see the obstruction. */
          }
        }
        const here =
          walker.p.deck === d &&
          Math.round(walker.p.x) === x &&
          Math.round(walker.p.z) === z;
        if (here) cell.className = "here";
        cell.title =
          kind +
          (flight
            ? " " + arrow + " " + decks[flight.from] + " – " + decks[flight.to]
            : "") +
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
      brush.value === "stairs"
        ? "Teal cells have clearance. Tap another cell to check the obstruction."
        : "Bow ↑ · Clear a tread or landing to remove its flight.";
    try {
      validateDraft();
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
  deck.onchange = brush.onchange = mode.onchange = draw;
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
      validateDraft();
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
