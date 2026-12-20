import { capacityKWh, systems, wings } from "./electrical.ts";
import type { Journey } from "./power.ts";

export function cabinet(journey: Journey) {
  const panel = document.querySelector<HTMLDialogElement>("#cabinet")!;
  const meter = panel.querySelector("output")!;
  const switches = new Map<string, HTMLButtonElement>();
  function update() {
    const bus = journey.bus;
    const rate = Math.abs(bus.battery).toFixed(2) + " kW";
    const status = !bus.powered ? "Bus offline · Manual wing drive"
      : bus.battery < 0 ? "Discharging " + rate + " · " + bus.runtime.toFixed(1) + " game h left"
      : bus.battery > 0 ? "Charging " + rate : "Battery idle";
    const text = "Battery " + journey.storedKWh.toFixed(1) + " / " + capacityKWh + " kWh · " + journey.batteryLabel + "%"
      + "\nSolar " + bus.solar.toFixed(2) + " kW · Load " + bus.load.toFixed(2) + " kW"
      + "\n" + status + (!bus.auxiliary ? "\nReserve · Instruments and radio resume at 2 kWh" : "")
      + "\nWing drive " + bus.delivered.actuator + " kW";
    if (meter.textContent !== text) meter.textContent = text;
    for (const [id, button] of switches) {
      if (id === "traction" || id === "radar" || id === "weather" || id === "radio") {
        const blocked = bus.requested[id] > bus.delivered[id];
        const label = button.dataset.label + " · " + bus.delivered[id].toFixed(2)
          + (blocked ? " / " + bus.requested[id].toFixed(2) : "") + " kW";
        if (button.textContent !== label) button.textContent = label;
      }
      const state = String(journey.circuits[id]);
      if (button.getAttribute("aria-pressed") !== state) button.setAttribute("aria-pressed", state);
    }
  }
  function breaker(parent: HTMLElement, id: string, label: string) {
    const button = document.createElement("button");
    button.dataset.label = label;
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
