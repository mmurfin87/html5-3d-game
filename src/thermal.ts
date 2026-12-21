import type { CabDoors } from "./doors.ts";
import { secondsPerHour } from "./electrical.ts";
import { exposed } from "./exposure.ts";
import { getLayout, interiorStairs, type Position } from "./ship.ts";
import { faces, slots } from "./walls.ts";

export const rooms = ["Cab", "Engineering", "Storage", "Habitat", "Greenhouse"] as const;
export type Room = typeof rooms[number];
export type Readings = Record<Room, number>;
export const temperatures = (): Readings => ({ Cab:18, Engineering:16, Storage:15, Habitat:21, Greenhouse:19 });
export const zeros = (): Readings => ({ Cab:0, Engineering:0, Storage:0, Habitat:0, Greenhouse:0 });
export function deckRoom(deck: number): Room {
  return deck < 0 ? "Engineering" : deck === 0 ? "Storage" : deck === 1 ? "Habitat" : "Greenhouse";
}
export function roomAt(p: Position): Room | undefined {
  if (exposed(p) || (p.deck === -1 && p.z > -7.5)) return;
  if (p.deck === 0 && p.z < -7.5) return "Cab";
  return deckRoom(Math.round(p.deck));
}

// Effective heat capacity (kWh/K), insulated shell loss (kW/K), fixed
// glazing (m²) and effective solar transmission including shade and angle.
const shell = {
  Cab:         {capacity:.52, loss:.085, glass:24, sun:.13},
  Engineering: {capacity:1.3, loss:.18, glass:2, sun:.02},
  Storage:     {capacity:3.6, loss:.42, glass:15, sun:.06},
  Habitat:     {capacity:3.8, loss:.14, glass:0, sun:.09},
  Greenhouse:  {capacity:3.1, loss:.16, glass:455, sun:.065},
};
export function envelope(plan = getLayout()) {
  const glass = zeros();
  for (const room of rooms) glass[room] = shell[room].glass;
  for (const face of faces)
    for (const band of slots(face,plan)) if (band === "window") glass[deckRoom(face.deck)] += 1.65;
  const links: [Room,Room][] = [];
  for (const {landings} of interiorStairs(plan)) {
    const floors = landings.filter(p => Number.isInteger(p.deck));
    for (let i=1;i<floors.length;i++) links.push([deckRoom(floors[i-1].deck),deckRoom(floors[i].deck)]);
  }
  return {glass,links};
}

export function exchange(flow: Readings, t: Readings, a: Room, b: Room, conductance: number) {
  const kw = (t[a]-t[b])*conductance;
  flow[a] -= kw;
  flow[b] += kw;
}

export function advanceRooms(t: Readings, frost: Readings, hull: ReturnType<typeof envelope>,
  doors: CabDoors, seconds: number, outside: number, irradiance: number, wind: number, driveKW: number, conditioning = zeros()) {
  const flow = zeros();
  const sun = Math.max(0,irradiance)/1000;
  const draft = 1 + Math.min(2,wind/65);
  for (const room of rooms) {
    const spec = shell[room], glass = hull.glass[room];
    flow[room] = (outside-t[room])*(spec.loss + glass*.0036) + glass*sun*spec.sun;
  }
  flow.Engineering += driveKW*.09;
  exchange(flow,t,"Engineering","Cab",.055);
  exchange(flow,t,"Cab","Storage",.036);
  exchange(flow,t,"Storage","Habitat",.085);
  exchange(flow,t,"Habitat","Greenhouse",.07);
  for (const [a,b] of hull.links) exchange(flow,t,a,b,.048);
  for (const door of doors.leaves) {
    if (!door.open) continue;
    if (door.name === "Cockpit") exchange(flow,t,"Cab","Storage",door.open*.65);
    else {
      const room = door.name === "Port" || door.name === "Patio" ? "Cab" : deckRoom(door.deck);
      flow[room] += door.open*draft*.82*(outside-t[room]);
    }
  }
  for (const open of doors.windows) if (open) flow.Cab += draft*.32*(outside-t.Cab);
  for (const room of rooms) {
    t[room] += (flow[room]+conditioning[room])*seconds/secondsPerHour/shell[room].capacity;
    // Edge seals are colder than the centre. Sun warms the pane before the room.
    const edge = outside*.72 + t[room]*.28 + sun*9;
    const target = Math.min(1, Math.max(0,-edge/12));
    frost[room] += (target-frost[room]) * -Math.expm1(-seconds/(target>frost[room]?6:3));
  }
}
export function breathDensity(celsius: number) {
  return Math.min(1, Math.max(0,(7-celsius)/12));
}
