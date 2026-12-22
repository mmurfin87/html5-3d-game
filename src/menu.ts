import { bindUnitMenu } from "./units.ts";
import { EditorHistory, sameLayout, type Edit } from "./editorHistory.ts";
import { straight, directions, occupies, turn, turns, type Landing, type Heading } from "./staircase.ts";
import { turretEntry, faces, fittings, slots as wallSlots, wallKey } from "./walls.ts";
import {

  decks, interiorStairs, bareChassis, semiLayout, isSemi, camperVan, isVan, levelCount, fitsFloor,
  flightAt,
  stairsFor,
  passage,
  destinations,
  original,
  tile,
  type Layout,
  type Walker,
} from "./ship.ts";
import {
  addTurn, turnOptions,
  editable,
  CellError,
  levelName,
  tools,
  validateLayout,
  clockwise, rotateStair, cycleStair,
  changeFlight,
} from "./layout.ts";
import { definitionOf } from "./definitions.ts";
import { decode, type capture, type SaveStore } from "./saves.ts";

type Save = ReturnType<typeof capture>;
export function menu(
  store: SaveStore,
  walker: Walker,
  snapshot: () => Save,
  load: (s: Save) => void,
  apply: (plan: Layout) => void,
  pause: () => void,
  openWeather: () => void,
  openEnemies: () => void,
  previewWorld: (plan?: Layout, d?: number) => void,
) {
  const el = (id: string) => document.getElementById(id)!;
  bindUnitMenu();
  const modal = el("manage") as HTMLDialogElement;
  const message = el("notice");
  const deck = el("editDeck") as HTMLSelectElement;
  let brush = "floor";
  const palette = el("palette");
  const slots = el("slots"),
    grid = el("plan");
  let draft: Layout = {};
  let history = new EditorHistory();
  let busy = false;
  function fail(e: unknown) {
    grid.querySelector(".problem")?.classList.remove("problem");
    message.textContent =
      e instanceof Error ? e.message : "Could not complete that action.";
    if (e instanceof CellError && !el("editor").hidden) {
      const { deck: d, x, z } = e.cell;
      if (Math.abs(x) > 5 || Math.abs(z) > 7) return;
      if (Number(deck.value) !== d) {
        message.append(
          button("Show cell", () => {
            switchDeck(d);
            fail(e);
          }),
        );
        return;
      }
      const target = grid.querySelector<HTMLElement>(
        '[data-cell="' + x + "," + z + '"]',
      );
      target?.classList.add("problem");

    }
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
  for (const [id, show] of [["openWeather", openWeather], ["openEnemies", openEnemies]] as const)
    el(id).onclick = () => {
      if (busy) return;
      modal.close();
      show();
    };
  el("resume").onclick = () => {
    if (!busy) modal.close();
  };
  function canDiscard() {
    return (!start && sameLayout(draft,walker.structure.plan)) ||
      confirm("Discard unapplied layout changes and any unfinished switchback?");
  }
  modal.oncancel = (e) => {
    if (busy || (!el("editor").hidden && !canDiscard())) e.preventDefault();
  };
  window.addEventListener("keydown", (e) => {
    if (!e.repeat && e.code === "KeyM" && !e.ctrlKey && !e.metaKey) open();
  });
  const legend: Record<string, string> = {
    floor: "·",
    mounts: "▤",
    void: "×",
    room: "▣",
    walk: "–",
    door: "↕",
    platform: "◇",
    landing: "◆",
    stairs: "↕",
    rotate: "↻",
    turn: "↱",
    wall: "▰",
    crop: "Cr",
    pen: "CP",
    counter: "Co",
    plant: "P",
    pillow: "Db",
    tree: "Ct",
    engine: "M",
    locker: "L",
    bed: "B",
    sofa: "Sf",
    table: "T",
  };

  let start: Landing | undefined;
  let path = "";
  const up = el("levelUp") as HTMLButtonElement;
  const down = el("levelDown") as HTMLButtonElement;
  for (let d = -1; d < 3; d++) deck.add(new Option(d === -1 ? "Level 0 · Chassis" : levelName(d), String(d)));
  function switchDeck(d: number) {
    if (d < -1 || d >= levelCount(draft)) return;
    deck.value = String(d);
    draw();
  }
  const add = el("addLevel") as HTMLButtonElement;
  add.onclick = () => {
    const n = levelCount(draft);
    if (n >= 3 || isVan(draft)) return;
    deck.value = String(n);
    brush = "floor";
    change({...draft, levels: String(n+1)});
  };
  up.onclick = () => switchDeck(Number(deck.value) + 1);
  down.onclick = () => switchDeck(Number(deck.value) - 1);
  window.addEventListener("keydown", (e) => {
    if (
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLInputElement ||
      !modal.open ||
      el("editor").hidden ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    switchDeck(Number(deck.value) + (e.key === "ArrowUp" ? 1 : -1));
  });
  const panel = el("wallPanel");
  let selected = faces.find(f => f.deck === 1 && f.x === 4 && f.z === -4)!;
  function wallPanel() {
    panel.replaceChildren();
    panel.hidden = brush !== "mounts";
    if (panel.hidden) return;
    const { x, z } = selected;
    if (tile(selected.deck,x,z,draft) === "void") {
      panel.textContent = "Paint a floor on the outer perimeter to add fittings.";
      return;
    }
    const edges = faces.filter(f => f.deck === selected.deck && f.x === x && f.z === z);
    function field(label: string, options: string[], current: number, update: (i: number) => void) {
      const row = document.createElement("label");
      row.textContent = label;
      const choice = document.createElement("select");
      for (const value of options) choice.add(new Option(value[0].toUpperCase() + value.slice(1)));
      choice.selectedIndex = current;
      choice.onchange = () => update(choice.selectedIndex);
      row.append(choice);
      panel.append(row);
    }
    field("Col " + (x + 6) + " · Row " + (z + (selected.deck === -1 ? 10 : 8)), edges.map(f =>
      f.axis === "x" ? (x < 0 ? "Port" : "Starboard") : (z < 0 ? "Bow" : "Stern")),
      edges.indexOf(selected), i => { selected = edges[i]; draw(); });
    const values = wallSlots(selected, draft);
    for (const i of [2, 1, 0]) {
      const options = Object.keys(fittings).filter(v => !i || v !== "desk");
      field(["Bottom", "Middle", "Top"][i], options, options.indexOf(values[i]), j => {
        const next = [...values];
        next[i] = options[j] as typeof values[number];
        const updated = { ...draft };
        const key = wallKey(selected);
        if (next.join() === wallSlots(selected, draft.levels === undefined ? {} : {levels:draft.levels}).join()) delete updated[key];
        else updated[key] = next.join();
        change(updated);
      });
    }
  }
  const choices = Object.entries(tools);
  choices.splice(1, 0, ["mounts", "Wall fittings"]);
  choices.splice(1, 0, ["stairs", "Stairs"], ["rotate", "Rotate stairs"], ["turn","Switchback"]);
  for (const [id, name] of choices) {
    const item = button(name, () => {
      if (start) commit({ draft, path: "" });
      brush = id;
      draw();
    });
    item.dataset.tool = id;
    const icon = document.createElement("b");
    icon.dataset.kind = id;
    icon.textContent = legend[id];
    icon.setAttribute("aria-hidden", "true");
    item.prepend(icon);
    palette.append(item);
  }
  let facing: Heading = "N";
  const arrows = { N:"↑", E:"→", S:"↓", W:"←" };
  const help = el("stairHelp");
  function describe() {
    help.hidden = brush !== "stairs" && brush !== "turn" && brush !== "rotate";
    if (start && start.deck !== Number(deck.value)) {
      help.hidden = false;
      help.textContent = "Switchback preview · ";
      help.append(button("Continue on " + levelName(start.deck), () => switchDeck(start!.deck)));
      return;
    }
    if (brush === "turn") {
      help.textContent = deck.value === "2" ? "Start on Cockpit or Habitat to climb one level."
        : !start ? "Tap a clear starting platform. Each flight climbs ⅓ level over one tread."
        : "Tap a teal arrow for landing " + (path.length+1) + " of 3. Tap the current platform to go back.";
      return;
    }
    if (brush === "rotate") {
      help.textContent = "Tap a tread or landing to rotate the connected stairs 90° clockwise around it.";
      return;
    }
    help.textContent =
      "Tap to place. Tap the same cell again to cycle " +
      (deck.value === "1"
        ? "↑ Up → ↓ Down → ↕ Through → ◆↕ All levels."
        : "one floor → express → all levels.") +
      " Blocked choices are skipped.";
    if (brush === "stairs") help.prepend(button("↻ Climb " + arrows[facing] + " " + facing, () => {
      facing = clockwise[facing];
      draw();
    }));
  }
  function validateDraft() {
    validateLayout(draft, walker.route || isVan(walker.structure.plan) || draft.levels !== undefined ? undefined : walker.p);
    const r = walker.route;
    if (r && isVan(draft)) throw Error("Finish climbing before switching to the camper.");
    if (r && draft.levels !== undefined && (Math.max(r.start.deck,r.end.deck) > 2 ||
        (Math.min(r.start.deck,r.end.deck) === -1 && Math.abs(r.start.x) >= 5)))
      throw Error("Finish climbing before replacing the exterior.");
    if (r && Math.min(r.start.deck,r.end.deck) >= 0 && Math.max(r.start.deck,r.end.deck) <= 2) {
      const route = passage(r.start, draft, r.sign);
      if (!route || route.end.deck !== r.end.deck || route.end.x !== r.end.x || route.end.z !== r.end.z)
        throw Error("Finish climbing before replacing this staircase.");
    }
  }
  const editorState = (): Edit => ({ draft, start, path });
  function commit(next: Edit) {
    if (history.record(editorState(),next)) ({draft,start,path} = next);
  }
  function change(next: Layout) {
    commit({draft:next,path:""});
    draw();
  }
  function draw() {
    const active = document.activeElement;
    const field = Array.from(panel.querySelectorAll("select")).findIndex(s => s === active);
    const focusedCell = active instanceof HTMLElement ? active.dataset.cell : undefined;

    grid.replaceChildren();
    const flights = stairsFor(draft);
    const built = turns(draft);
    const paths = interiorStairs(draft);
    const count = levelCount(draft);
    for (const option of deck.options) {
      const i = Number(option.value);
      option.disabled = i >= count;
      if (i >= 0) option.text = draft.levels === undefined ? levelName(i) : "Level " + (i+1);
    }
    if (Number(deck.value) >= count) deck.value = String(count-1);
    const d = Number(deck.value);
    const van = isVan(draft);
    const unavailable = ["void","room","mounts","stairs","turn","rotate"];
    if (van && unavailable.includes(brush)) brush = "floor";
    if (van) {
      deck.options[1].text = isSemi(draft) ? "Sleeper cab" : "Camper van";
      deck.options[0].text = isSemi(draft) ? "Semi exterior" : "Van exterior";
    } else deck.options[0].text = "Level 0 · Chassis";
    add.hidden = van;
    add.disabled = van || count === 3;
    add.title = count === 3 ? "All three levels are present" : "Build level " + (count+1);
    previewWorld(draft,d);
    const inspecting = start && start.deck !== d;
    const preview = start && (d === start.deck || d === start.deck+1) ? turn(start,path) : undefined;
    const current = preview?.landings.at(-1);
    const available = start ? turnOptions(draft,start,path) : [];
    palette.style.visibility = d === -1 ? "hidden" : "";
    if (d === -1) brush = "floor";
    describe();
    if (selected.deck !== d || tile(d,selected.x,selected.z,draft,paths) === "void")
      selected = faces.find(f => f.deck === d && tile(d,f.x,f.z,draft,paths) !== "void")
        ?? faces.find(f => f.deck === d)!;
    wallPanel();
    if (field >= 0) panel.querySelectorAll("select")[field]?.focus({preventScroll:true});
    up.disabled = d === count-1;
    down.disabled = d === -1;
    for (const item of palette.querySelectorAll("button")) {
      item.hidden = van && unavailable.includes(item.dataset.tool!);
      item.disabled = d === -1 && item.dataset.tool !== "mounts";
      item.setAttribute("aria-pressed", String(item.dataset.tool === brush));
    }
    const firstRow = -7;
    for (let z = firstRow; d >= 0 && z <= 7; z++) {
      for (let x = -5; x <= 5; x++) {
        const key = [d, x, z].join(),
          kind = tile(d, x, z, draft, paths);
        const existing = built.find(s => occupies(s,d,x,z));
        const selectedStep = current && current.x === x && current.z === z;
        const heading = current && (Object.keys(directions) as Heading[]).find(h =>
          current.x + 2*directions[h].x === x && current.z + 2*directions[h].z === z);
        const flight = flightAt(d, x, z, flights);
        const shared =
          kind === "landing" &&
          destinations({ deck: d, x, z }, flights).length === 2;
        const edge = faces.find(f => f.deck === d && f.x === x && f.z === z);
        const cell = button("", () => {
          if (inspecting) return;
          if (brush === "mounts" && edge) {
            selected = edge;
            draw();
            return;
          }
          if (existing && !(brush === "turn" && heading && path.length === 2)) {
            if (brush === "floor") {
              const next = { ...draft };
              delete next[existing.key];
              change(next);
            } else message.textContent = "Select Floor to remove the whole switchback.";
            return;
          }
          if (brush === "turn") {
            if (d === 2) return;
            if (!start) {
              if (kind !== "floor" && kind !== "platform") {
                message.textContent = "Choose a clear floor or platform.";
                return;
              }
              commit({draft,start:{deck:d,x,z},path:""});
            } else if (selectedStep) {
              navigate("undo");
              return;
            } else if (heading) {
              try {
                const next = path + heading;
                if (next.length === 3) {
                  change(addTurn(draft, start, next));
                  return;
                }
                if (!available.includes(heading)) {
                  message.textContent =
                    "No room to finish in that direction. Clear the path on both decks.";
                  return;
                }
                commit({draft,start,path:next});
              } catch (e) {
                fail(e);
                return;
              }
            } else return;
            draw();
            return;
          }
          if (shared && brush === "floor") {
            const pair = flights.filter(l => destinations({deck:d,x,z}, [l]).length);
            change(
              pair.reduce((plan, l) => changeFlight(plan, l, false), draft),
            );
            return;
          }
          if (brush === "rotate") {
            try {
              change(rotateStair(draft, d, x, z));
              validateDraft();
              message.textContent = "Stairs and platforms rotated clockwise.";
            } catch (e) {
              fail(e);
            }
            return;
          }
          if (flight && brush !== "stairs") {
            if (brush === "floor") change(changeFlight(draft, flight, false));
            else
              message.textContent =
                "Select Floor to remove this whole staircase.";
            return;
          }
          if (brush === "stairs") {
            try {
              const { flight: l, plan, mode } = cycleStair(draft, d, x, z, facing);
              change(plan);
              validateDraft();
              const platforms = straight(l).landings;
              if (mode === "all") {
                const middle = platforms[1];
                const upper = stairsFor(plan).find(f => f.from === 1 && f.x === middle.x && f.z === middle.z)!;
                platforms.push(straight(upper).landings[1]);
              }
              message.textContent = platforms.map(p =>
                decks[p.deck] + " · column " + (p.x + 6) + ", row " + (p.z + 8)).join(" → ");
            } catch (e) {
              fail(e);
            }
            return;
          }
          const next = { ...draft };
          if (brush === (van ? "floor" : draft.levels === undefined ? original(d, x, z) : "void")) delete next[key];
          else next[key] = brush;
          change(next);
        });
        const spawnLanding =
          d === 1 &&
          x === 0 &&
          z === 0 &&
          (brush === "stairs" || brush === "rotate" || (brush === "floor" && kind === "landing"));
        const fixed = !editable(d, x, z, draft) && !spawnLanding;
        cell.disabled = !!inspecting || (brush === "mounts" ? !edge || kind === "void" : fixed);
        cell.dataset.kind = kind;
        const arrow = shared
          ? "↕"
          : flight
            ? d === flight.from
              ? "↑"
              : d === flight.to
                ? "↓"
                : "↕"
            : "";
        cell.textContent = flight
          ? (kind === "landing" ? "◆" : "") +
            arrow +
            (flight.to - flight.from === 2 && d !== 1 ? "2" : "")
          : (legend[kind] ?? kind);
        if (flight && kind === "stairs") cell.textContent = arrows[flight.heading ?? "N"] +
          (flight.to - flight.from === 2 ? "2" : "");
        if (brush === "rotate" && flight) cell.dataset.available = "yes";
        if (brush === "stairs" && !fixed && !flight) {
          try {
            cycleStair(draft, d, x, z, facing);
            cell.dataset.available = "yes";
          } catch {
            /* Tap an unavailable cell to see the obstruction. */
          }
        }
        if (existing) {
          const n = existing.landings.findIndex((p) => p.x === x && p.z === z);
          cell.textContent = n < 0 ? "↱" : ["◆↑", "⅓", "⅔", "◆↓"][n];
        }
        if (preview) {
          const n = preview.landings.findIndex((p) => p.x === x && p.z === z);
          if (n >= 0 || preview.shaft.some((p) => p.x === x && p.z === z)) {
            cell.classList.add("preview");
            cell.textContent = n < 0 ? "↱" : ["◆", "⅓", "⅔"][n];
          } else if (heading && available.includes(heading) && (!inspecting || path.length === 2)) {
            cell.dataset.available = "yes";
            cell.textContent = { N: "↑", E: "→", S: "↓", W: "←" }[heading];
          }
        }
        const here =
          walker.p.deck === d &&
          Math.round(walker.p.x) === x &&
          Math.round(walker.p.z) === z;
        if (here) cell.classList.add("here");
        if (edge && brush === "mounts") {
          const active = selected.x === x && selected.z === z;
          cell.classList.toggle("selectedWall", active);
          const values = wallSlots(active ? selected : edge, draft);
          cell.textContent = values.some(v => fittings[v]) ? "▤" : values.includes("window") ? "□" : "·";
        }
        const hatch = draft.levels === undefined && turretEntry(d, x, z);
        if (hatch) cell.textContent = x < 0 ? "◀" : "▶";
        cell.title =
          (existing ? "Switchback " + cell.textContent : heading ? "Next landing " + heading : hatch ? "Turret hatch" : kind === "pen" ? "Chicken pen" : kind) +
          (shared
            ? " · All levels · exit sideways"
            : flight
              ? " " +
                "climbs " + (flight.heading ?? "N") +
                " " +
                levelName(flight.from) +
                " – " +
                levelName(flight.to)
              : "") +
          " · column " +
          (x + 6) +
          ", row " +
          (z - firstRow + 1) +
          (fixed ? " · fixed" : "") +
          (here ? " · you" : "");
        cell.setAttribute("aria-label", cell.title);
        cell.dataset.cell = x + "," + z;
        if (kind === "void") cell.textContent = "";
        if (!flight && !existing && !preview && !hatch && brush !== "mounts") cell.textContent = "";
        if (d === 0 && x === 0 && z === -7) {
          cell.textContent = "↕";
          cell.title = "Cab doorway · Fixed";
          cell.setAttribute("aria-label",cell.title);
        }
        grid.append(cell);
      }
    }

    if (focusedCell) grid.querySelector<HTMLElement>('[data-cell="'+focusedCell+'"]')?.focus({preventScroll:true});
    (el("undo") as HTMLButtonElement).disabled = !history.undo.length;
    (el("redo") as HTMLButtonElement).disabled = !history.redo.length;
    message.textContent =
      van ? definitionOf(draft).name+" · One level · Use Floor to clear furniture. Keep the cab aisle open." :
      d === -1 ? "Fixed chassis · Cab and engineering are built in. " + (count ? "Select a level to edit." : "Add Level to start building.") :
      brush === "pen" ? "Paint adjoining tiles to expand the pen. The flock lives in the largest connected pen."
        : brush === "mounts" ? "Choose a perimeter cell. ▤ Furniture · □ Window · Solid clears a fitting."
        : brush === "turn" ? "Clear the treads and turns on both levels. Select Switchback again to restart."
        : brush === "stairs"
          ? "Teal cells have clearance. Tap another cell to check the obstruction."
          : "Drag to paint · Cyan marks your position · Connect floors to the cab with paths and stairs.";
    if (inspecting) message.textContent = preview
      ? "Gold marks the planned route. Return to the starting deck to continue."
      : "Switchback paused. Return to the starting deck to continue.";
    else if (start && !available.length) message.textContent = "No clear path from here. Tap the start to cancel or clear space on both decks.";
    try {
      validateDraft();
    } catch (e) {
      fail(e);
    }
  }
  function enterEditor(scratch: boolean, preset?: Layout) {
    if (busy) return;
    start = undefined;
    draft = preset ?? (scratch ? bareChassis() : { ...walker.structure.plan });
    facing = draft.levels === undefined ? "N" : "S";
    brush = "floor";
    history = new EditorHistory();
    path = "";

    deck.value = String(scratch ? -1 : [0,1,2].includes(walker.p.deck) ? walker.p.deck : 0);
    el("saves").hidden = true;
    modal.close();
    el("editor").hidden = false;
    modal.show();
    draw();
  };
  el("semi").onclick = () => enterEditor(false,semiLayout());
  el("van").onclick = () => enterEditor(false,camperVan());
  el("factoryTruck").onclick = () => enterEditor(false,{});
  el("edit").onclick = () => enterEditor(false);
  el("scratch").onclick = () => enterEditor(true);
  let painting = false;
  function paint(e:PointerEvent) {
    const cell = document.elementFromPoint(e.clientX,e.clientY);
    if (cell instanceof HTMLButtonElement && grid.contains(cell) && !cell.disabled &&
        cell.dataset.kind !== brush && !["stairs","landing"].includes(cell.dataset.kind!)) cell.click();
  }
  grid.onpointerdown = e => {
    if (!e.isPrimary || e.button || !Object.hasOwn(tools,brush)) return;
    const cell = e.target as HTMLElement;
    if (!cell.dataset.cell || ["stairs","landing"].includes(cell.dataset.kind!)) return;
    painting = true;
    grid.setPointerCapture(e.pointerId);
    paint(e);
  };
  grid.onpointermove = e => { if (painting && grid.hasPointerCapture(e.pointerId)) paint(e); };
  grid.onlostpointercapture = () => { painting = false; };
  window.addEventListener("keydown",e => {
    if (e.key === "Escape" && !el("editor").hidden) {
      e.preventDefault();
      el("back").click();
    }
  });
  deck.onchange = () => switchDeck(Number(deck.value));
  function navigate(direction: "undo" | "redo") {
    const next = history.move(editorState(),direction);
    if (!next) return;
    if (levelCount(next.draft) > levelCount(draft)) deck.value = String(levelCount(next.draft)-1);
    ({draft,start,path} = next);
    if (start) {
      brush = "turn";
      deck.value = String(start.deck);
    }
    draw();
  }
  el("undo").onclick = () => navigate("undo");
  el("redo").onclick = () => navigate("redo");
  window.addEventListener("keydown", e => {
    if (el("editor").hidden || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.code === "KeyZ" || e.code === "KeyY") {
      e.preventDefault();
      navigate(e.shiftKey || e.code === "KeyY" ? "redo" : "undo");
    }
  });
  el("resetPlan").onclick = () => change(isSemi(draft) ? semiLayout() : isVan(draft) ? camperVan() : draft.levels === undefined ? {} : bareChassis());
  function leaveEditor() {
    previewWorld();
    modal.close();
    el("editor").hidden = true;
    el("saves").hidden = false;
    message.textContent = "";
    modal.showModal();
  }
  el("back").onclick = () => { if (canDiscard()) leaveEditor(); };
  el("apply").onclick = () => {
    try {
      if (start) throw Error("Finish the switchback or select another tool to cancel it.");
      validateDraft();
      if ((draft.levels !== undefined || isVan(walker.structure.plan)) && !walker.route && !fitsFloor(walker.p,draft,walker.trailerAngle)) {
        Object.assign(walker.p,{deck:0,x:0,z:-7});
        walker.resetInput();
        walker.doors.settle([walker.doorPosition]);
      }
      apply(draft);
      leaveEditor();
      message.textContent = "Layout applied. Save to a slot to keep it.";
    } catch (e) {
      fail(e);
    }
  };
  el("export").onclick = () => {
    try {
      if (start) throw Error("Finish the switchback or select another tool to cancel it.");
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
