function ramp(value: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t*t*(3-2*t);
}

// Meteorological range in metres. A dense core pulses on the climate
// clock, so the map and driver see the same openings even after a reload.
export function visibility(mm: number, snow: boolean, wind: number, fog: number, time: number, rotation=0) {
  const blowing = snow ? ramp(wind, 18, 50) * ramp(mm, 0, 6) : 0;
  const rainRange = 1200 / (1 + mm * (snow ? 3 : .95));
  const fogRange = 1200 / (1 + 90 * fog ** 3);
  // Preserve close-range storm behaviour, opening up to 30 km in dry air.
  const limit = Math.min(fogRange, rainRange, 1200 / (1 + 145 * blowing),1200/(1+95*rotation));
  const base = limit + 28800*ramp(limit,650,1200)**3;
  const severe = snow ? ramp(mm, 4, 12) * ramp(wind, 16, 32) : ramp(mm, 20, 36);
  const pulse = ramp(Math.sin(time * .29), -.65, .35);
  const metres = Math.max(1, base + (2.5 - base) * severe * pulse);
  const veil = 1 - ramp(metres, 3, 90);
  return { metres, blowing, veil };
}

// One scene unit spans 1.8 m. Third-person views need room for the
// camera boom, and the cab needs a clear foreground through the windshield.
export function fogBounds(metres: number, focusDistance: number, mapped=false) {
  // Fade before the nearest edge of the mapped valley or the end of
  // the much shorter procedural highway tiles.
  const range = Math.min(mapped ? 6100 : 112,metres/1.8);
  const near = focusDistance + Math.min(10, range * .16);
  return { near, far: focusDistance + range };
}
