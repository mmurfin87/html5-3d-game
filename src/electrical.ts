import { sectionCount, unshaded } from "./solarGeometry.ts";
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
    main: "Main bus", traction: "Traction motors", dome:"Cab lamp",
  }, equipment: { battery: "Battery management", dash: "Dashboard", nav: "Navigation", steps: "Front steps" } },
  { origin: "Survivor", location: "Starboard rack", circuits: {
    solar: "Solar charging", actuator: "Wing motors", radar: "Weather radar", weather: "Weather instruments", radio: "Radio", cameras: "Camera system", hvac: "Climate plant", lamps:"Habitat lighting",
  }, equipment: { wings: "Solar wing controls", habitat: "Habitat", greenhouse: "Greenhouse" } },
] as const;

export function connectedCircuits(): Record<string, boolean> {
  const ids = systems.flatMap(system => Object.keys(system.circuits));
  return Object.fromEntries([...ids, ...wings.flatMap(w => w.sections)].map(id => [id, true]));
}

export function solarFraction(power: Record<string, boolean>, cover: readonly number[], slide = 1, section?: string) {
  if (!power.solar) return 0;
  let count = 0, index = 0;
  for (const wing of wings)
    for (const id of wing.sections) {
      // A retracting frame scrapes its snow onto the strip still in the open,
      // so the snow takes its whole share from the lit cells.
      if (power[id] && (!section || id === section))
        count += Math.max(0, unshaded(slide, index % sectionCount) - cover[index]);
      index++;
    }
  return count / (wings.length * sectionCount);
}

// A restored feed must never clear a local instrument fault.
export function supply(power: Record<string, boolean>, healthy: Record<Device, boolean>, online: Record<Device, boolean>, powered = true) {
  for (const id of devices) {
    online[id] = powered && healthy[id] && power[feed(id)];
  }
}

// Prototype ratings. Ten real seconds advance the world clock one hour.
export const capacityKWh = 500;
export const secondsPerHour = 10;
export const kwPerPercentPerSecond = capacityKWh * secondsPerHour / 100;
export const deviceKW: Record<Device, number> = {
  scanner: 1.5, speed: .01, vane: .01, pressure: .01, probe: .01, humidity: .01,
  receiver: .1, display: .1, radio: .25, cameraLeft:.02, cameraRight:.02,
};

export function feed(id: Device) {
  return id === "radio" ? "radio" : id === "cameraLeft" || id === "cameraRight" ? "cameras" : id === "scanner" ? "radar" : "weather";
}

export function auxiliaryAvailable(main:boolean,stored:number,reserve:boolean){
  return main && stored >= (reserve ? 2 : .5);
}

export function balance(circuits: Record<string, boolean>, healthy: Record<Device, boolean>,
  stored: number, solar: number, traction: number, motorKW: number, reserve: boolean, hvac=0, dome=0, lamps=0) {
  const requested = { traction, hvac, dome, lamps, radar: 0, weather: 0, radio: 0, cameras: 0, actuator: motorKW };
  for (const id of devices) if (healthy[id]) requested[feed(id)] += deviceKW[id];
  const delivered = { ...requested };
  for (const id of ["traction", "radar", "weather", "radio", "cameras", "hvac", "dome", "lamps", "actuator"] as const)
    if (!circuits[id]) delivered[id] = 0;
  // Reserve the last 0.5 kWh for propulsion and wing travel.
  const demand = delivered.traction + delivered.radar + delivered.weather + delivered.radio + delivered.cameras + delivered.actuator + delivered.hvac + delivered.dome + delivered.lamps;
  const auxiliary = auxiliaryAvailable(circuits.main,stored,reserve);
  const powered = circuits.main && (stored > 0 || solar >= (auxiliary ? demand : delivered.traction + delivered.actuator));
  if (!auxiliary) delivered.dome = delivered.lamps = delivered.hvac = delivered.radar = delivered.weather = delivered.radio = delivered.cameras = 0;
  if (!powered) {
    delivered.traction = delivered.dome = delivered.lamps = delivered.hvac = delivered.radar = delivered.weather = delivered.radio = delivered.cameras = delivered.actuator = 0;
  }
  const load = delivered.traction + delivered.radar + delivered.weather + delivered.radio + delivered.cameras + delivered.actuator + delivered.hvac + delivered.dome + delivered.lamps;
  const net = solar - load;
  const battery = stored >= capacityKWh && net > 0 ? 0 : net;
  return { requested, delivered, load, solar, powered, auxiliary, battery,
    runtime: battery < 0 ? stored / -battery : Infinity };
}
