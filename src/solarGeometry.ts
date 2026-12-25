// Vehicle coordinates. Keep the rail outboard of the outer wall trim at |x| = 4.60
// and attach it along the greenhouse floor, aft of the Habitat turrets.
export const solarRail = { x: 4.72, y: 4.02, z: 0.65 };
// Fore and aft extent of each wing.
export const solarWidth = 11.6;
export const sectionCount = 4;
// Each frame travels a little farther than the width of its cells.
const travel = 2.21, face = 2.16;
const smooth = (t: number) => t * t * (3 - 2 * t);

export function solarPose(extension: number) {
  // Separate the 2.18-wide frames before bringing their faces level.
  const slide = smooth(Math.min(1, extension / 0.8));
  const gap = 0.16 * smooth(Math.min(1, (1 - extension) / 0.2));
  return { slide, gap, tilt: smooth(extension) * 0.085 };
}

export function sectionPosition(pose: ReturnType<typeof solarPose>, side: number, index: number) {
  return {
    x: side * (1.2 + index * travel * pose.slide),
    y: (sectionCount - 1 - index) * pose.gap,
  };
}

// Share of a section's cells clear of the frame stacked above it. The innermost
// section rides on top of the stack, so it sees the sky even when stowed.
export function unshaded(slide: number, index: number) {
  return index ? Math.min(1, slide * travel / face) : 1;
}

// Keep the first-floor camera below the descending port wing as it unfolds.
export function gangwayPitch(extension: number) {
  return 0.31 - 0.17 * solarPose(extension).slide;
}
