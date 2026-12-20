import { sectionCount } from "./solarGeometry.ts";
import { devices, type Device } from "./devices.ts";

export const wings = [-1, 1].map(side => {
  const name = side < 0 ? "Port" : "Starboard";
  const id = "solar." + name.toLowerCase();
  return {
    id, side, name,
    sections: Array.from({length: sectionCount}, (_, i) => id + ".pv." + (i + 1)),
    frame: id + ".frame", hinge: id + ".hinge", actuator: id + ".actuator",
    board: id + ".board", connector: id + ".connector",
  };
});

export const systems = [
  { origin: "Factory", location: "Port rack", circuits: {
    traction: "Traction motors",
  }, equipment: { battery: "Battery management", dash: "Dashboard", nav: "Navigation", steps: "Front steps" } },
  { origin: "Survivor", location: "Starboard rack", circuits: {
    solar: "Solar charging", radar: "Weather radar", weather: "Weather instruments", radio: "Radio mast",
  }, equipment: { wings: "Solar wing controls", habitat: "Habitat", greenhouse: "Greenhouse" } },
] as const;

export function connectedCircuits(): Record<string, boolean> {
  const ids = systems.flatMap(system => Object.keys(system.circuits));
  return Object.fromEntries([...ids, ...wings.flatMap(w => w.sections)].map(id => [id, true]));
}

export function solarFraction(power: Record<string, boolean>) {
  if (!power.solar) return 0;
  let count = 0;
  for (const wing of wings)
    for (const id of wing.sections) if (power[id]) count++;
  return count / (wings.length * sectionCount);
}

// A restored feed must never clear a local instrument fault.
export function supply(power: Record<string, boolean>, healthy: Record<Device, boolean>, online: Record<Device, boolean>) {
  for (const id of devices) {
    const circuit = id === "radio" ? "radio" : id === "scanner" ? "radar" : "weather";
    online[id] = healthy[id] && power[circuit];
  }
}
