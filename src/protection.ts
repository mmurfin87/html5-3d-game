import { connectedCircuits, wings } from "./electrical.ts";

export const mainRating = 55;
export const motorRating = 6;
export const priorities = ["radar", "radio", "weather"] as const;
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

export function strikeCircuit(target: string) {
  if (target === "Radar mast") return "radar";
  if (target === "Weather mast") return "weather";
  if (target === "Radio mast") return "radio";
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
