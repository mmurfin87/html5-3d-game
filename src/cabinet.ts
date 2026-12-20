import { systems, wings } from "./electrical.ts";
import type { Journey } from "./power.ts";

export function cabinet(journey: Journey) {
  const panel = document.querySelector<HTMLDialogElement>("#cabinet")!;
  const meter = panel.querySelector("output")!;
  const switches = new Map<string, HTMLButtonElement>();
  function update() {
    const text = "Battery " + journey.batteryLabel + "% · Solar +" + journey.solar.toFixed(2)
      + "%/s · Drive −" + journey.draw.toFixed(2) + "%/s";
    if (meter.textContent !== text) meter.textContent = text;
    for (const [id, button] of switches) {
      const state = String(journey.circuits[id]);
      if (button.getAttribute("aria-pressed") !== state) button.setAttribute("aria-pressed", state);
    }
  }
  function breaker(parent: HTMLElement, id: string, label: string) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => {
      journey.circuits[id] = !journey.circuits[id];
      if (id === "traction" && !journey.circuits.traction) journey.command("stop");
      update();
    };
    switches.set(id, button);
    parent.append(button);
  }
  for (const system of systems) {
    const rack = document.createElement("fieldset");
    const title = document.createElement("legend");
    title.textContent = system.origin + " · " + system.location;
    const info = document.createElement("p");
    info.textContent = Object.values(system.equipment).join(" · ");
    rack.append(title, info);
    for (const [id, label] of Object.entries(system.circuits)) breaker(rack, id, label);
    panel.append(rack);
  }
  const details = document.createElement("details");
  details.innerHTML = "<summary>Solar sections</summary><p>Charging requires the main solar feed. Wing actuators operate independently.</p>";
  for (const wing of wings) {
    const row = document.createElement("div");
    wing.sections.forEach((id, i) => breaker(row, id, wing.name + " " + (i + 1)));
    details.append(row);
  }
  panel.append(details);
  return { panel, update };
}
