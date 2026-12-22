import { enemyDefaults, enemyKinds, largestGroup, type EnemyKind, type EnemySettings } from "./enemySettings.ts";

const names: Record<EnemyKind, string> = { zombies: "Zombies", skitters: "Skitters", eagles: "Eagles" };

export function enemyLab(settings: EnemySettings, game: {
  enabled: () => boolean; // The master switch in the game menu.
  count: (kind: EnemyKind) => number;
  spawn: (kind: EnemyKind) => number;
  spawnSkitter: () => number;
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
      <label class="size">Average group <input type="range" min="1" max="${largestGroup[kind]}" step="1"><output></output></label>
      <div><button class="spawn">Spawn group</button>${kind === "skitters" ? ` <button class="single">Spawn one</button>` : ""}
        <span class="count"></span></div>
    </fieldset>`).join("")}
    <p class="result" role="status"></p>
    <button class="reset">Reset defaults</button>
    <p>Groups vary by up to half around the average. A new size affects the next group. Turning a type off removes it from the world. Saved in this browser.</p>`;
  document.body.append(panel);
  const result = panel.querySelector(".result")!;
  const rows = enemyKinds.map((kind) => {
    const row = panel.querySelector<HTMLElement>(`[data-kind=${kind}]`)!;
    const toggle = row.querySelector<HTMLInputElement>("[type=checkbox]")!;
    const slider = row.querySelector<HTMLInputElement>("[type=range]")!;
    const single = row.querySelector<HTMLButtonElement>(".single");
    const spawn = row.querySelector<HTMLButtonElement>(".spawn")!;
    toggle.onchange = () => {
      settings[kind].enabled = toggle.checked;
      game.changed();
    };
    slider.oninput = () => {
      settings[kind].size = slider.valueAsNumber;
      game.changed();
    };
    function report(count: number) {
      result.textContent = count ? `${names[kind]} spawned nearby: ${count}` : "Enemy limit reached";
      refresh();
    }
    spawn.onclick = () => report(game.spawn(kind));
    if (single) single.onclick = () => report(game.spawnSkitter());
    return () => {
      const { enabled, size } = settings[kind];
      toggle.checked = enabled;
      slider.value = String(size);
      row.querySelector("output")!.textContent = String(size);
      row.querySelector(".count")!.textContent = game.count(kind) + " active";
      for (const button of [spawn, single]) if (button) button.disabled = !enabled || !game.enabled();
    };
  });
  function refresh() {
    panel.querySelector(".master")!.textContent = game.enabled()
      ? "Enemies are on." : "Enemies are off. Turn them on in the game menu.";
    rows.forEach((row) => row());
  }
  panel.querySelector<HTMLButtonElement>(".reset")!.onclick = () => {
    const defaults = enemyDefaults();
    for (const kind of enemyKinds) Object.assign(settings[kind], defaults[kind]);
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
