// A small building drawn by hand, with everything a large one has: two sets of
// stairs that reach different heights, an upper floor that stands out over open
// ground on columns, a hall open to the floor above, a lift shaft, and a roof to walk on.
export const id = "annex";
export const at = [0, 0];
// Each unit of the drawing is two metres, and so two cells.
export const survey = [111195 / 2, 111195 / 2];
export const size = [20, 16];
export const pitch = 3.6;
export const label = "Annex";
const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const levels = [
  { floor: [square(0, 0, 20, 10)], rooms: [
    ["Stair A", 1, 1, 7, 5, "", "stair"],
    ["Stair B", 13, 1, 19, 5, "", "stair"],
    ["Lift", 9, 2, 11, 4, "", "lift"],
    ["Office", 8, 6, 12, 10, ""],
  ], doors: [[9.5, 0, 10.5, 0], [0, 6, 0, 7]] },
  { floor: [square(0, 0, 20, 16)], rooms: [
    ["Stair A", 1, 1, 7, 5, "", "stair"],
    ["Stair B", 13, 1, 19, 5, "", "stair"],
    ["Lift", 9, 2, 11, 4, "", "lift"],
    ["Ward", 0, 11, 8, 16, ""],
    ["Open to the hall", 14, 6, 19, 9, "", "void"],
  ] },
  { floor: [square(0, 0, 8, 10)], deck: [square(0, 0, 20, 16)], rooms: [
    ["Stair A", 1, 1, 7, 5, "", "stair"],
    ["Loft", 0, 6, 8, 10, ""],
  ], doors: [[8, 7, 8, 8]] },
];
export const stairs = [{ room: "Stair A", low: 0, high: 2 }, { room: "Stair B", low: 0, high: 1 }];
export const posts = [[2, 14], [18, 14]];
// Mounted guns: at the parapet of the roof, at a port in the wall between the ward
// and the corridor, and at the ward's north side over the open ground.
export const guns = [[14, .3, 2, "S"], [2, 11.3, 1, "S"], [3.5, 15.7, 1, "N"]];
// Its own electricity: a generator that carries either floor's breaker but not both,
// with its switch and its panel on the office's outside walls.
export const power = {
  capacity: 50, standby: 5, hours: 2,
  breakers: [["Ground", 30, { 0: [[0, 0, 20, 10]] }], ["Upstairs", 30, { 1: [[0, 0, 20, 16]], 2: [[0, 0, 8, 10]] }]],
  generator: [7.5, 9, 0, "E"],
  panel: [12.5, 9, 0, "W"],
};
