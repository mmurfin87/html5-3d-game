// The hospital at 700 West Oak Street, Kissimmee, drawn by hand. `blueprint.mjs` turns
// this into the cells, walls and stairs that the game is sent with the map.
//
// Everything is in metres, x east and y north, from the south-west extremes of the
// outline that the map has for the building. A room is name, x0, y0, x1, y1,
// department and, if it is not an ordinary room, kind. A desk or an atrium has no
// walls of its own. A stair room has a flight down its middle. A lift is a solid
// shaft, and a block is anything else solid, such as plant on a roof. A void has no
// floor, and is open to the storey below.
import { trial } from "../../src/worldScale.ts";
export const id = "191638568";
// Its south-west extremes.
export const at = [-81.4101601, 28.2989598];
// These were measured at a little under 98,014 m to a degree east and 110,574 north.
export const survey = [98014, 110574];
export const size = [151, 121];
export const pitch = trial ? 3 : 4.3; // From one storey to the next.
export const label = "Hospital";

const outline = [[27.4,119.3],[55.5,119.2],[55.6,113],[56.2,106.6],[60.4,101.9],[71.2,98.8],[112.2,99.3],[119.5,100.8],[124.5,104],[126.9,108.8],[126.9,119.5],[150.2,119.5],[150.3,57.1],[150.3,49.2],[118.8,49.1],[118.8,18.3],[125.6,18.3],[125.6,.1],[95.5,0],[95.5,13.9],[.2,13.7],[0,95.1],[27.5,95.1]];
// Four storeys: a spine running east and west with two wings to the north.
const northBlock = [[34,70],[146,70],[146,87],[116.5,87],[116.5,119.7],[100.2,119.7],[100.2,87],[79.5,87],[79.5,119.7],[63.2,119.7],[63.2,87],[34,87]];
const tower = [[0,13.8],[51,13.8],[51,38],[0,38]];

function row(prefix, first, x0, y0, x1, y1, n, dept) {
  const out = [], across = x1 - x0 > y1 - y0, wide = (x1 - x0) / n, tall = (y1 - y0) / n;
  for (let k = 0; k < n; k++)
    out.push(across ? [prefix + " " + (first + k), x0 + k * wide, y0, x0 + (k + 1) * wide, y1, dept, "bed"]
                    : [prefix + " " + (first + k), x0, y0 + k * tall, x1, y0 + (k + 1) * tall, dept, "bed"]);
  return out;
}

const ground = [
  // Emergency department, under and north of the west tower.
  ...row("Exam", 1, 0, 18.6, 4.8, 54.6, 10, "ed"),
  ...row("Exam", 11, 4.8, 13.8, 33.6, 18.6, 8, "ed"),
  ["Store", 0, 13.8, 4.8, 18.6, "ed"],
  ["Security", 33.6, 13.8, 37, 18.6, "ed"],
  ["Ambulance entry", 37, 13.8, 45, 19, "ed"],
  ["Decontamination", 45, 13.8, 55, 19, "ed"],
  ["Resus 1", 38.5, 21.5, 46.75, 29, "ed"],
  ["Resus 2", 46.75, 21.5, 55, 29, "ed"],
  ["X-ray", 38.5, 29, 47, 36, "ed"],
  ["CT", 47, 29, 55, 36, "ed"],
  ["Staff room", 38.5, 38.5, 55, 46, "ed"],
  ["Isolation 1", 38.5, 48.5, 46.75, 57.3, "ed"],
  ["Isolation 2", 46.75, 48.5, 55, 57.3, "ed"],
  ["Stair TW", 7.3, 23.8, 13.3, 28, "ed", "stair"],
  ["Clean supply", 13.3, 21.5, 18, 28, "ed"],
  ["Lifts T", 18, 23.8, 25, 28, "ed", "lift"],
  ["Soiled", 25, 21.5, 30, 28, "ed"],
  ["Stair TE", 30, 23.8, 36, 28, "ed", "stair"],
  ["Medicines", 7.3, 28, 14, 33.5, "ed"],
  ["Work room", 14, 28, 28, 33.5, "ed"],
  ["Equipment", 28, 28, 36, 33.5, "ed"],
  ["Nurse station", 11, 37, 32, 49.5, "ed", "desk"],
  ...row("Exam", 19, 4.8, 52.5, 33.6, 57.3, 8, "ed"),
  ["Registration", 0, 61, 4, 70, "ed"],
  ["Emergency waiting", 4, 61, 22, 70, "ed"],
  ["Triage 1", 22, 61, 25.5, 70, "ed"],
  ["Triage 2", 25.5, 61, 29, 70, "ed"],
  ...row("Fast track", 1, 29, 65.2, 47, 70, 5, "ed"),
  ["Fast-track desk", 47, 62, 55, 70, "ed", "desk"],
  // Children's emergency.
  ...row("Child", 1, 0, 76.5, 4.8, 94.5, 5, "peds"),
  ...row("Child", 6, 4.8, 90.3, 23, 95.1, 5, "peds"),
  ["Children's waiting", 14, 74, 27.4, 79, "peds"],
  ["Nurse station", 8.5, 80.5, 19, 86.5, "peds", "desk"],
  ["Triage", 21.4, 80.5, 27.4, 87, "peds"],
  // Behavioural intake, locked.
  ...row("Secure", 1, 27.4, 114.5, 55.5, 119.3, 6, "bh"),
  ["Sally port", 27.4, 86, 33, 95.1, "bh"],
  ["Seclusion", 27.4, 97.5, 32.5, 104, "bh"],
  ["Day room", 36, 100, 50, 110, "bh"],
  ["Staff base", 50, 100, 55.5, 110, "bh"],
  // Public rooms around the lobby.
  ["Medical records", 27.4, 74, 40, 80.5, "public"],
  ["Chapel", 40, 74, 52, 80.5, "public"],
  ["Prayer room", 52, 74, 58, 80.5, "public"],
  ["Discharge lounge", 58, 74, 63.2, 80.5, "public"],
  ["Stair NW", 63.2, 74, 69.2, 78.2, "public", "stair"],
  ["Lifts NW", 69.2, 74, 76, 78.2, "public", "lift"],
  ["Pre-admission waiting", 36, 83, 55, 88, "public"],
  ...row("Test", 1, 40, 90.3, 61.6, 95.1, 6, "public"),
  ["Admitting", 63.2, 84, 79.4, 99.6, "public"],
  ["Lobby", 79.4, 74, 100.2, 99.3, "public", "atrium"],
  ["Desk", 86.8, 82, 92.8, 85, "public", "desk"],
  ["Lifts NE", 103.7, 74, 110.5, 78.2, "public", "lift"],
  ["Stair NE", 110.5, 74, 116.5, 78.2, "public", "stair"],
  ["Gift shop", 100.2, 79.5, 116.5, 87.5, "public"],
  ["Café", 100.2, 88.5, 116.5, 99.6, "public"],
  // Laboratory and pharmacy.
  ["Blood draw", 119, 74, 129, 84, "lab"],
  ["Blood bank", 119, 86, 129, 97, "lab"],
  ["Laboratory", 129, 74, 150.3, 97, "lab"],
  ["Pharmacy", 126.9, 99, 150.3, 119.5, "lab"],
  // Imaging.
  ["Imaging reception", 58, 37, 67, 44, "imaging"],
  ["X-ray 1", 67, 37, 74, 44, "imaging"],
  ["X-ray 2", 74, 37, 81, 44, "imaging"],
  ["Ultrasound", 81, 37, 88, 44, "imaging"],
  ["Mammography", 88, 37, 95.5, 44, "imaging"],
  ["CT 1", 58, 25, 67, 34.5, "imaging"],
  ["CT 2", 67, 25, 76, 34.5, "imaging"],
  ["Control", 76, 25, 80, 34.5, "imaging"],
  ["Fluoroscopy", 80, 25, 88, 34.5, "imaging"],
  ["Reading room", 88, 25, 95.5, 34.5, "imaging"],
  ["MRI", 58, 13.8, 70, 22.5, "imaging"],
  ["MRI plant", 70, 13.8, 76, 22.5, "imaging"],
  ["Nuclear medicine", 76, 13.8, 86, 22.5, "imaging"],
  ["Store", 86, 13.8, 95.5, 22.5, "imaging"],
  // Surgery.
  ...row("Theatre", 1, 58, 46.5, 92, 55, 4, "surgery"),
  ["Sterile processing", 92, 46.5, 108, 58, "surgery"],
  ["Cath lab", 108, 46.5, 118.8, 58, "surgery"],
  ["Endoscopy", 108, 58, 118.8, 70, "surgery"],
  ["Pre-op and recovery", 58, 58, 84, 70, "surgery"],
  ["Family waiting", 84, 63, 97, 70, "surgery"],
  ["Staff lockers", 97, 60.5, 108, 70, "surgery"],
  // Kitchen, stores and the works.
  ["Dining room", 121.8, 60, 150.3, 70, "service"],
  ["Kitchen", 121.8, 49.1, 138, 60, "service"],
  ["Receiving and dock", 138, 49.1, 150.3, 60, "service"],
  ["Housekeeping", 106, 35.5, 116, 44, "service"],
  ["Biomedical workshop", 95.5, 27, 106, 35.5, "service"],
  ["Morgue", 106, 27, 116, 35.5, "service"],
  ["Engineering", 95.5, 18.3, 116, 27, "service"],
  ["Chillers and boilers", 106, 0, 125.6, 18.3, "service", "plant"],
  ["Stair P", 119.6, 14, 125.6, 18.3, "service", "stair"],
  ["Breaker room", 95.5, 35.5, 106, 44, "power"],
  ["Generator", 95.5, 0, 106, 9, "power"],
  ["Fuel tank", 95.5, 9, 106, 18.3, "power"],
];

// One nursing floor of a wing, mirrored for the other.
const wing = (x0, dept, base, flip) => {
  const w = [x0, x0 + 6.7], e = [x0 + 9.5, x0 + 16.3], side = flip ? [e, w] : [w, e];
  return [
    ...row("Bed", base, w[0], 88, w[1], 112, 6, dept),
    ...row("Bed", base + 6, e[0], 88, e[1], 112, 6, dept),
    ["Sun room", x0, 112, x0 + 16.3, 119.7, dept],
    ["Supplies", side[0][0], 80.8, side[0][1], 88, dept],
    ["Nurse station", side[1][0], 80.8, side[1][1], 88, dept, "desk"],
  ];
};
// The spine: rooms either side of one long corridor, with the stairs and lifts on its south side.
const spine = (middle) => [
  ...row("Bed", 25, 34, 70, 63.2, 78.2, 7, "west"),
  ["Store", 63.2, 70, 76, 74, "west"],
  ["Stair NW", 63.2, 74, 69.2, 78.2, "west", "stair"],
  ["Lifts NW", 69.2, 74, 76, 78.2, "west", "lift"],
  ...row("Bed", 32, 76, 70, 89.85, 78.2, 3, "west"),
  ...row("Bed", 35, 89.85, 70, 103.7, 78.2, 3, "east"),
  ["Store", 103.7, 70, 116.5, 74, "east"],
  ["Lifts NE", 103.7, 74, 110.5, 78.2, "east", "lift"],
  ["Stair NE", 110.5, 74, 116.5, 78.2, "east", "stair"],
  ...row("Bed", 38, 116.5, 70, 146, 78.2, 7, "east"),
  ...row("Bed", 45, 34, 80.8, 63.2, 87, 7, "west"),
  ...row("Bed", 52, 116.5, 80.8, 146, 87, 7, "east"),
  middle,
];
const towerFloor = (dept) => [
  ...row("Bed", 1, 0, 13.8, 51, 21.3, 12, dept),
  ...row("Bed", 13, 0, 30.5, 51, 38, 12, dept),
  ["Lounge", 2.5, 23.8, 7.3, 28, dept],
  ["Stair TW", 7.3, 23.8, 13.3, 28, dept, "stair"],
  ["Clean supply", 13.3, 23.8, 18, 28, dept],
  ["Lifts T", 18, 23.8, 25, 28, dept, "lift"],
  ["Nurse station", 25, 23.8, 30, 28, dept, "desk"],
  ["Stair TE", 30, 23.8, 36, 28, dept, "stair"],
  ["Medicines", 36, 23.8, 40, 28, dept],
  ["Soiled", 40, 23.8, 44, 28, dept],
  ["Equipment", 44, 23.8, 48.5, 28, dept],
];
const level2 = [
  ...wing(63.2, "west", 1), ...wing(100.2, "east", 13, true), ...towerFloor("tower"),
  ...spine(["Gallery", 79.5, 80.8, 100.2, 87, "west", "desk"]),
  ["Open to the lobby", 79.5, 87, 100.2, 99.3, "west", "void"],
  ["Cooling towers", 100, 3, 122, 13, "deck", "block"],
  ["Air handlers", 62, 26, 78, 36, "deck", "block"],
  ["Air handlers", 100, 50, 114, 60, "deck", "block"],
  ["Air handler", 10, 76, 20, 88, "deck", "block"],
  ["Stair P", 119.6, 14, 125.6, 18.3, "deck", "stair"],
];
const upper = [...wing(63.2, "west", 1), ...wing(100.2, "east", 13, true), ...towerFloor("tower"),
  ...spine(["Window lounge", 79.5, 80.8, 100.2, 87, "west"])];
const topFloor = towerFloor("tower");

// Each storey: where there is floor indoors, where the roof of the storey below can
// be walked on, its rooms, and its outside doors as x0, y0, x1, y1 along a wall.
export const levels = [
  { floor: [outline], rooms: ground, doors: [
    [87, 99.1, 93, 99.1], // The main entrance, under the canopy between the wings.
    [0, 70.5, 0, 73.5], // West.
    [39.5, 13.8, 42.5, 13.8], // Ambulances.
    [48, 13.8, 49.5, 13.8], // Decontamination.
    [27.4, 104, 27.4, 105.5], // Staff, into the secure unit.
    [140, 49.1, 146, 49.1], // The loading dock.
    [118.8, 30, 118.8, 31.5], // The yard.
    [99, 0, 100.5, 0], // The generator.
    [125.6, 4, 125.6, 8], // The plant's shutter.
  ] },
  // Out onto the roof from the end of the tower's corridor, and from the store behind the north-east stairs.
  { floor: [northBlock, tower], deck: [outline], rooms: level2, doors: [[51, 28.2, 51, 30.2], [105, 70, 107, 70]] },
  { floor: [northBlock, tower], rooms: upper },
  { floor: [northBlock, tower], rooms: upper },
  { floor: [tower], rooms: topFloor },
];
// Stairs by the name of their room, and the storeys they join.
export const stairs = [
  { room: "Stair TW", low: 0, high: 4 },
  { room: "Stair TE", low: 0, high: 4 },
  { room: "Stair NW", low: 0, high: 3 },
  { room: "Stair NE", low: 0, high: 3 },
  { room: "Stair P", low: 0, high: 1 },
];
// Columns under the wings, a metre square, clear of the drive.
export const posts = [];
for (const x0 of [63.2, 100.2]) for (const dx of [1.2, 8.15, 15.1]) for (const y of [112.6, 118.6]) posts.push([x0 + dx, y]);

// Mounted guns: where the gunner stands, the level, and the way the gun faces. These are
// the places suggested with the floor plan, until the scene they are for is worked out.
export const guns = [
  [89.8, 86, 0, "N"], // The lobby desk, covering the main doors.
  [41, 18.4, 0, "S"], // The ambulance entry.
  [5, 72, 0, "W"], // The west entrance.
  [143, 50.5, 0, "S"], // The loading dock.
  [56.5, 40, 0, "N"], // The cross corridor.
  [89.8, 86.6, 1, "N"], [83, 86.6, 1, "N"], [96.6, 86.6, 1, "N"], // The gallery rail, down into the lobby.
  [71.3, 118.5, 1, "N"], [108.3, 118.5, 1, "N"], // Sun room windows over the drive.
  [78.5, 116, 1, "E"], [101.2, 116, 1, "W"], // And over the court between the wings.
  [.6, 55, 1, "W"], // The roof's edge over the west entrance.
  [75, 14.6, 1, "S"], // Over the service road.
  [118, 36, 1, "E"], // Over the yard.
  [149.5, 50, 1, "S"], // Over the dock.
  [25, 14.6, 1, "S"], // A tower window over the helipad.
  [35, 79.5, 1, "W"], [145, 79.5, 1, "E"], // The windows at the ends of the corridor.
  [89.8, 86, 2, "N"], // A tall window over the lobby roof and the main entrance.
  [71.3, 118.5, 2, "N"], [108.3, 118.5, 2, "N"],
  [78.5, 116, 2, "E"], [101.2, 116, 2, "W"],
  [35, 79.5, 2, "W"], [145, 79.5, 2, "E"],
  [1, 26, 2, "W"], [50, 26, 2, "E"], // The windows at the ends of the tower.
  [25, 14.6, 2, "S"],
  [1, 26, 4, "W"], [50, 26, 4, "E"],
  [25, 14.6, 4, "S"], [25, 37.2, 4, "N"], // The top of the tower, over the helipad and over the roofs.
];

// Its own electricity. One generator in the plant, which carries about half of what
// the seven breakers ask for between them. Each breaker feeds the rectangles listed
// under each level. Stairs, corridors and anything else outside them have only the
// emergency lights, which come on with the generator. The doors of the locked rooms
// are held shut until their breaker is live.
const blockWest = [[34, 70, 89.85, 119.7]], blockEast = [[89.85, 70, 146, 119.7]], towerFloors = [[0, 13.8, 51, 38]];
export const power = {
  capacity: 400, standby: 20, hours: 6,
  breakers: [
    ["Emergency", 120, { 0: [[0, 13.8, 55, 70], [0, 70, 27.4, 95.1], [27.4, 86, 33, 95.1], [27.4, 95.1, 55.6, 119.3]] }],
    ["Imaging and surgery", 180, { 0: [[55, 13.8, 95.5, 46.5], [55, 46.5, 118.8, 70]] }],
    ["Lobby and public", 80, { 0: [[27.4, 70, 150.3, 86], [33, 86, 150.3, 95.1], [55.6, 95.1, 150.3, 119.6]] }],
    ["Kitchen and plant", 100, { 0: [[95.5, 0, 125.6, 46.5], [118.8, 49.1, 150.3, 70]] }],
    ["Bed floors west", 70, { 1: blockWest, 2: blockWest, 3: blockWest }],
    ["Bed floors east", 70, { 1: blockEast, 2: blockEast, 3: blockEast }],
    ["South-west tower", 90, { 1: towerFloors, 2: towerFloors, 3: towerFloors, 4: towerFloors }],
  ],
  generator: [97, 4, 0, "W"],
  panel: [97, 40, 0, "W"],
  locks: ["Pharmacy", "Sally port", "Secure"],
};

// Fitted out room by room, with a third of what could be knocked over lying where it fell.
export const furnish = { seed: 700, mess: .33 };
