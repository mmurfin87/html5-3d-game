import { patience, type Ask } from "./developer.ts";
import { enemyDefaults, enemyKinds, largest, type EnemyKind, type EnemySettings } from "./enemySettings.ts";

const names: Record<EnemyKind, string> = { zombies: "Zombies", skitters: "Skitters", eagles: "Eagles" };

// The settings belong to the world. On a server's, `send` only asks, and the
// answer shows here a moment later.
export function enemyLab(settings: EnemySettings, game: {
  enabled: () => boolean; // The master switch in the game menu.
  count: (kind: EnemyKind) => number;
  send: Ask;
  remote: boolean;
  changed: () => void;
}) {
  const panel = document.createElement("dialog");
  panel.id = "enemy-lab";
  panel.setAttribute("aria-label", "Enemies console");
  panel.innerHTML = `
    <button class="close">Close</button>
    <h2>Enemies</h2>
    <p class="master"></p>
    ${enemyKinds.map((kind) => `<fieldset data-kind="${kind}">
      <legend><label><input type="checkbox"> ${names[kind]}</label></legend>
      <label class="size">Average group <input type="range" min="1" max="${largest(kind, !game.remote)}" step="1"><output></output></label>
      <div><button class="spawn">Spawn group</button>${kind === "skitters" ? ` <button class="single">Spawn one</button>` : ""}
        <span class="count"></span></div>
    </fieldset>`).join("")}
    <p class="result" role="status"></p>
    <button class="reset">Reset defaults</button>
    <p>Groups vary by up to half around the average. A new size affects the next group. Turning a type off removes it from the world. ${
      game.remote ? "The server keeps these for everyone." : "Saved in this browser."}</p>`;
  document.body.append(panel);
  const result = panel.querySelector(".result")!;
  const { touch, settled, clear } = patience();
  const rows = enemyKinds.map((kind) => {
    const row = panel.querySelector<HTMLElement>(`[data-kind=${kind}]`)!;
    const toggle = row.querySelector<HTMLInputElement>("[type=checkbox]")!;
    const slider = row.querySelector<HTMLInputElement>("[type=range]")!;
    const single = row.querySelector<HTMLButtonElement>(".single");
    const spawn = row.querySelector<HTMLButtonElement>(".spawn")!;
    toggle.onchange = () => {
      touch(toggle, game.send({ do: "enemyKind", kind, enabled: toggle.checked }));
      game.changed();
    };
    slider.oninput = () => {
      touch(slider, game.send({ do: "enemyKind", kind, size: slider.valueAsNumber }));
      game.changed();
    };
    function ask(one: boolean) {
      const before = game.count(kind);
      game.send({ do: "spawn", kind, one });
      const count = game.count(kind) - before;
      result.textContent = game.remote ? `Asked the server for ${one ? "a Skitter" : names[kind].toLowerCase()}`
        : count > 0 ? `${names[kind]} spawned nearby: ${count}` : "Enemy limit reached";
      refresh();
    }
    spawn.onclick = () => ask(false);
    if (single) single.onclick = () => ask(true);
    return () => {
      const { enabled, size } = settings[kind];
      if (settled(toggle)) toggle.checked = enabled;
      if (settled(slider)) slider.value = String(size);
      row.querySelector("output")!.textContent = slider.value;
      row.querySelector(".count")!.textContent = game.count(kind) + " active";
      for (const button of [spawn, single]) if (button) button.disabled = !toggle.checked || !game.enabled();
    };
  });
  function refresh() {
    panel.querySelector(".master")!.textContent = game.enabled()
      ? "Enemies are on." : "Enemies are off. Turn them on in the game menu.";
    rows.forEach((row) => row());
  }
  panel.querySelector<HTMLButtonElement>(".reset")!.onclick = () => {
    const defaults = enemyDefaults();
    clear();
    for (const kind of enemyKinds) game.send({ do: "enemyKind", kind, ...defaults[kind] });
    game.changed();
  };
  panel.querySelector<HTMLButtonElement>(".close")!.onclick = () => panel.close();
  let timer = 0;
  panel.onclose = () => clearInterval(timer);
  return {
    panel,
    refresh,
    open() {
      result.textContent = "";
      refresh();
      panel.showModal();
      timer = window.setInterval(refresh, 250);
    },
  };
}
