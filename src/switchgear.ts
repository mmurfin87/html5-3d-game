import type { Command } from "./commands.ts";
import type { Ground } from "./ground.ts";
import type { Walker } from "./ship.ts";
import type { Site } from "./site.ts";
import type { PowerPlan, Supplies, Supply } from "./supply.ts";

const setText = (node: Element, text: string) => { if (node.textContent !== text) node.textContent = text; };
const hours = (h: number) => h >= 1 ? Math.floor(h) + " h " + String(Math.round(h % 1 * 60)).padStart(2, "0") + " min" : Math.round(h * 60) + " min";

// What someone on foot does with a building's electricity: a prompt at the generator's
// switch, at the panel of breakers and at a door in lockdown, and the panel itself.
export function switchgear(walker: Walker, ground: Ground, supplies: Supplies, send: (command: Command) => void, prompt: HTMLButtonElement, panel: HTMLDialogElement) {
  const status = panel.querySelector("p")!, meter = panel.querySelector("progress")!, [list, doors] = panel.querySelectorAll("div"), modes = doors.querySelector("fieldset")!, note = doors.querySelector("small")!;
  const at = () => walker.afoot ? ground.control(walker.p, walker.footing.storey) : undefined;
  const doorway = () => walker.afoot ? ground.doorway(walker.p, walker.footing.storey) : undefined;
  let shown: PowerPlan | undefined, rows: HTMLButtonElement[] = [];
  // Auto doors and Lockdown, as on the vehicle's own security panel.
  const [auto, lockdown] = (["auto", "lockdown"] as const).map((flip) => {
    const button = document.createElement("button");
    button.textContent = flip === "auto" ? "Auto doors" : "Lockdown";
    button.onclick = () => send({ do: "power", flip });
    modes.append(button);
    return button;
  });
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
  function draw(site: Site, plan: PowerPlan, supply: Supply | undefined) {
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
    doors.hidden = !site.locks.length;
    auto.ariaPressed = String(supply?.auto ?? true);
    lockdown.ariaPressed = String(!(supply?.auto ?? true));
    const live = site.locks.filter(({ breaker }) => breaker !== undefined && supply?.lit(breaker)).length;
    setText(note, (supply?.auto ?? true ? "Each opens for anything that comes up to it." : "Each stays shut until someone presses it.") +
      (live < site.locks.length ? ` ${live} of ${site.locks.length} have power. The rest stay shut.` : ""));
  }
  function push() {
    if (!doorway()) return false;
    send({ do: "push" });
    return true;
  }
  function use() {
    const here = at();
    if (!here?.site.power) return !!doorway()?.waits && push();
    if (!here.panel) send({ do: "power", flip: "generator" });
    else if (panel.open) panel.close();
    else {
      draw(here.site, here.site.power, supplies.of(here.site.id));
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
    push,
    step() {
      const here = at(), plan = here?.site.power, supply = here && supplies.of(here.site.id);
      const door = !plan && doorway();
      prompt.hidden = !plan && !(door && door.waits) || panel.open;
      if (door) setText(prompt, "E · Open door");
      if (plan) setText(prompt, "E · " + (here!.panel ? "Open breaker panel" : supply?.running ? "Stop generator" : supply && !supply.fuel ? "Generator is out of fuel" : "Start generator"));
      if (!panel.open) return;
      // Walking off, or being dragged off, puts it away.
      if (!plan || !here!.panel) panel.close();
      else draw(here.site, plan, supply);
    },
  };
}
