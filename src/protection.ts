import { connectedCircuits, wings } from "./electrical.ts";

export const mainRating = 55;
export const motorRating = 6;
export const priorities = ["radar", "radio", "cameras", "weather"] as const;
export type Priority = typeof priorities[number];
export type Trip = "" | "surge" | "motor" | "overload";

export function newTrips(): Record<string, Trip> {
  return Object.fromEntries(Object.keys(connectedCircuits()).map(id => [id, ""]));
}

export function validTrip(id: string, trip: Trip) {
  if (!trip) return true;
  if (id === "main") return trip === "overload";
  if (id === "actuator") return trip === "motor";
  return trip === "surge" && (priorities.some(key => key === id) ||
    wings.some(wing => wing.sections.includes(id)));
}

// Scene parts on the top gangway, by the equipment a bolt damages.
const exposed: Record<string, string> = {
  "Roof PTZ": "PTZ camera", "radio.mast": "Radio mast",
  "weather.scanner": "Radar mast", "weather.scanner.mast": "Radar mast", "weather.scanner.powerBoard": "Radar mast",
  "weather.sensors.mast": "Weather mast", "weather.sensors.powerBoard": "Weather mast",
  "weather.vane": "Weather mast", "weather.anemometer": "Weather mast", "weather.probe": "Weather mast",
};
export function struckPart(name: string, sections?: readonly string[], instance = 0, instances = 1): string | undefined {
  if (!sections) return exposed[name];
  // Each wing draws its sections in order within one instanced mesh.
  const id = sections[Math.floor(instance * sections.length / instances)];
  const wing = wings.find(w => w.sections.includes(id));
  return wing && wing.name + " solar " + (wing.sections.indexOf(id) + 1);
}

export function strikeCircuit(target: string) {
  if (target === "Radar mast") return "radar";
  if (target === "Weather mast") return "weather";
  if (target === "Radio mast") return "radio";
  if (target === "PTZ camera") return "cameras";
  for (const wing of wings) {
    const index = wing.sections.findIndex((_, i) => target === wing.name + " solar " + (i + 1));
    if (index >= 0) return wing.sections[index];
  }
}

// Equivalent motor demand. Wind pressure scales with speed squared.
// Even the folded stack exposes its leading edge during initial travel.
export function motorDemand(snowKgM2: number, gustKmh: number, extension: number) {
  const wind = (gustKmh / 100) ** 2 * (.35 + .65 * extension);
  return 2 + 4 * (snowKgM2 / 20 + wind);
}
