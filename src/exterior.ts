import { staircase } from "./staircase.ts";
export const rearStairs = staircase({ x: -2, z: 8, deck: 2 }, [
  ["S", 1],
  ["E", 1],
  ["N", 1],
]);
export const switchback = rearStairs.landings;
export const roadDeck = -2;
export const frontStairs = staircase({ deck: roadDeck, x: -2, z: -11 }, [
  ["E", 3],
  ["E", 3],
]);
export const frontSteps = frontStairs.landings;
export const [ladderFoot, midpoint, ladderTop] = frontSteps;
export const roadHeight = -4.39;
export const highwayTileLength=160;
export const wheelStops = [-3, 3];
