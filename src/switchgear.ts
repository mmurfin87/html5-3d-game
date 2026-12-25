import type { Command } from "./commands.ts";
import type { Ground } from "./ground.ts";
import type { Walker } from "./ship.ts";
import type { PowerPlan, Supplies, Supply } from "./supply.ts";

const setText = (node: Element, text: string) => { if (node.textContent !== text) node.textContent = text; };
const hours = (h: number) => h >= 1 ? Math.floor(h) + " h " + String(Math.round(h % 1 * 60)).padStart(2, "0") + " min" : Math.round(h * 60) + " min";

// What someone on foot does with a building's electricity: a prompt at the generator's
// switch and at the panel of breakers, and the panel itself.
export function switchgear(walker: Walker, ground: Ground, supplies: Supplies, send: (command: Command) => void, prompt: HTMLButtonElement, panel: HTMLDialogElement) {
  const status = panel.querySelector("p")!, meter = panel.querySelector("progress")!, list = panel.querySelector("div")!;
  const at = () => walker.afoot ? ground.control(walker.p, walker.footing.storey) : undefined;
  let shown: PowerPlan | undefined, rows: HTMLButtonElement[] = [];
  function build(plan: PowerPlan) {
    shown = plan;
    list.replaceChildren();
    rows = ["main" as const, ...plan.breakers.keys()].map((flip) => {
      const row = document.createElement("button");
      row.onclick = () => send({ do: "power", flip });
      list.append(row);
      return row;
    });
  }
  function draw(plan: PowerPlan, supply: Supply | undefined) {
    if (shown !== plan) build(plan);
    const running = !!supply?.running, load = supply?.load ?? 0, demand = supply?.demand ?? plan.standby;
    setText(status, !running ? supply && !supply.fuel ? "The generator is out of fuel." : "The generator is not running. Nothing here is live."
      : `Generator running · carrying ${load} of ${plan.capacity} kW\nFuel for ${hours(supply!.fuel * plan.capacity / load)} at this load`);
    meter.max = plan.capacity;
    meter.value = Math.min(plan.capacity, running && supply!.main ? demand : 0);
    const main = supply?.main ?? true;
    setText(rows[0], "Main breaker · " + (main ? "Closed" : "Open") + (running && !main ? " · tripped or thrown, emergency lights only" : ""));
    rows[0].ariaPressed = String(main);
    plan.breakers.forEach(({ name, load }, n) => {
      const closed = !!supply?.closed[n];
      setText(rows[n + 1], `${name} · ${load} kW · ${!closed ? "Off" : supply!.lit(n) ? "On" : "Closed, not live"}`);
      rows[n + 1].ariaPressed = String(closed);
    });
  }
  function use() {
    const here = at();
    if (!here?.site.power) return false;
    if (!here.panel) send({ do: "power", flip: "generator" });
    else if (panel.open) panel.close();
    else {
      draw(here.site.power, supplies.of(here.site.id));
      panel.showModal();
    }
    return true;
  }
  prompt.onclick = use;
  // The key that opened it puts it away, and goes no further, or it would open again.
  panel.addEventListener("keydown", (e) => {
    if (e.code !== "KeyE") return;
    e.stopPropagation();
    panel.close();
  });
  return {
    use,
    step() {
      const here = at(), plan = here?.site.power, supply = here && supplies.of(here.site.id);
      prompt.hidden = !plan || panel.open;
      if (plan) setText(prompt, "E · " + (here!.panel ? "Open breaker panel" : supply?.running ? "Stop generator" : supply && !supply.fuel ? "Generator is out of fuel" : "Start generator"));
      if (!panel.open) return;
      // Walking off, or being dragged off, puts it away.
      if (!plan || !here!.panel) panel.close();
      else draw(plan, supply);
    },
  };
}
