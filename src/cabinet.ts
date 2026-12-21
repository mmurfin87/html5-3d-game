import { rooms } from "./thermal.ts";
import { capacityKWh, systems, wings } from "./electrical.ts";
import { mainRating, priorities, type Priority } from "./protection.ts";
import type { Journey } from "./power.ts";

export function cabinet(journey: Journey) {
  const panel = document.querySelector<HTMLDialogElement>("#cabinet")!;
  const meter = panel.querySelector("output")!;
  const rows: Array<(bus: Journey["bus"]) => void> = [];
  const choice = document.createElement("label");
  choice.textContent = "Shed first below 5 kWh ";
  const priority = document.createElement("select");
  for (const id of priorities) priority.add(new Option(systems[1].circuits[id], id));
  priority.onchange = () => { journey.firstShed = priority.value as Priority; update(); };
  choice.append(priority);
  panel.append(choice);

  function update() {
    const bus = journey.bus;
    priority.value = journey.firstShed;
    const rate = Math.abs(bus.battery).toFixed(2) + " kW";
    const status = !journey.mainOnline ? "Downstream feeds offline"
      : !bus.powered ? "Battery empty · Manual wing drive"
      : bus.battery < 0 ? "Discharging " + rate + " · " + bus.runtime.toFixed(1) + " game h left"
      : bus.battery > 0 ? "Charging " + rate : "Battery idle";
    const text = "Battery " + journey.storedKWh.toFixed(1) + " / " + capacityKWh + " kWh · " + journey.batteryLabel + "%"
      + "\nSolar " + bus.solar.toFixed(2) + " kW · Load " + bus.load.toFixed(2) + " kW"
      + "\n" + status + (journey.mainOnline && !bus.auxiliary ? "\nReserve · Auxiliary restart at 2 kWh" : "")
      + (journey.shedding ? "\nFirst shed returns at 7 kWh" : "");
    const readings = rooms.map(room => room + " " + journey.rooms[room].toFixed(1) + "°").join(" · ");
    const report = text + "\n" + readings;
    if (meter.textContent !== report) meter.textContent = report;
    for (const refresh of rows) refresh(bus);
  }

  function breaker(parent: HTMLElement, id: string, label: string) {
    const row = document.createElement("div");
    row.className = "feed";
    const info = document.createElement("span");
    const toggle = document.createElement("button");
    const reset = document.createElement("button");
    reset.textContent = "Reset";
    reset.setAttribute("aria-label", "Reset " + label);
    reset.onclick = () => { journey.resetBreaker(id); update(); };
    toggle.onclick = () => {
      journey.toggleBreaker(id);
      update();
    };
    row.append(info, toggle, reset);
    parent.append(row);
    rows.push(bus => {
      const closed = journey.circuits[id];
      const trip = journey.trips[id];
      const aux = id === "radar" || id === "weather" || id === "radio";
      const state = journey.breakerState(id, bus.auxiliary);
      let text = label + " · " + state;
      if (id === "main") {
        text += "\n" + bus.load.toFixed(2) + " / " + mainRating + " kW";
        if (journey.peakFaultKW) text += "\n" + (trip ? "F01" : "Last F01") + " · Overload at "
          + journey.peakFaultKW.toFixed(2) + " kW" + (trip ? "\nReduce load before restarting drive." : "");
      } else if (aux || id === "traction" || id === "actuator") {
        text += "\n" + bus.delivered[id].toFixed(2) + " kW";
        if (bus.requested[id] > bus.delivered[id]) text += " of " + bus.requested[id].toFixed(2) + " requested";
        if (id === "traction" && !journey.mainOnline) text += "\nF02 · Supply lost at main breaker";
      }
      if (trip === "motor") {
        text += "\nOvercurrent · Check snow and wind";
        if (journey.motorBlocked)
          text += "\nStill overloaded · Reset blocked";
      }
      if (trip === "surge") text += "\nSurge · Check exposed equipment";
      if (info.textContent !== text) info.textContent = text;
      if (row.dataset.status !== state) row.dataset.status = state;
      reset.hidden = !trip;
      reset.disabled = id === "actuator" && journey.motorBlocked;
      const action = closed ? "Isolate" : "Connect";
      if (toggle.textContent !== action) {
        toggle.textContent = action;
        toggle.setAttribute("aria-label", action + " " + label);
        toggle.setAttribute("aria-pressed", String(closed));
      }
    });
  }
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  details.append(summary);
  rows.push(() => {
    const count = wings.flatMap(w => w.sections).filter(id => journey.trips[id]).length;
    const title = "Solar sections" + (count ? " · " + count + " tripped" : "");
    if (summary.textContent !== title) summary.textContent = title;
  });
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
  for (const wing of wings)
    wing.sections.forEach((id, i) => breaker(details, id, wing.name + " " + (i + 1)));
  panel.append(details);
  return { panel, update };
}
