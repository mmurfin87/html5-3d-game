import { definitionOf } from "./definitions.ts";
import { elevation } from "./model.ts";
import { levelCount, type Layout } from "./ship.ts";
import { horizontalScale, mapMetres, verticalScale } from "./worldScale.ts";

// The space a vehicle takes up on the road, in road units: a capsule along the
// body, and another along the trailer if it tows one.
export type Extent = {
  readonly scale: number; // Vehicle units in one road unit.
  readonly height: number;
  readonly radius: number;
  // From the middle of a capsule to the center of either end.
  readonly reach: number;
  readonly keepsLane: boolean;
  readonly trailer?: {
    readonly offset: number; // The middle of the body, aft of the origin.
    readonly pin: number;
    readonly middle: number; // The middle of the trailer, aft of the pin.
    readonly reach: number;
  };
};

export function extent(plan: Layout, mapped: boolean): Extent {
  const { width, length, height, center, metres, keepsLane, trailer } = definitionOf(plan).body;
  const scale = !mapped ? 1 : metres ? mapMetres / metres.cell : horizontalScale, radius = width / (2 * scale);
  return {
    scale, radius, keepsLane,
    height: (height ?? 4.47 + elevation(levelCount(plan))) / (!mapped ? 1 : metres ? mapMetres / metres.tall : verticalScale),
    reach: length / (2 * scale) - radius,
    trailer: trailer && {
      offset: center / scale,
      pin: trailer.pin / scale,
      middle: (trailer.front + trailer.length / 2 - trailer.pin) / scale,
      reach: trailer.length / (2 * scale) - radius,
    },
  };
}
