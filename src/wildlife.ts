import { elevation } from "./atmosphere.ts";

const unit = (x: number) => Math.min(1, Math.max(0, x));

export function wildlife(hour: number, hours: number, temperature: number, precipitation: number, breeze: number) {
  const sun = elevation(hour, hours);
  const day = unit((sun + 0.16) / 0.36);
  const twilight = unit(1 - Math.abs(sun) / 0.32);
  const calm = unit(1 - precipitation * 1.6) * unit(1.25 - breeze * 1.6);
  return {
    birds: calm * day * (0.45 + 0.55 * unit(1 + temperature / 15)),
    chorus: twilight * (hour < 12 ? 1 : 0.45),
    crickets: calm * (1 - day) * unit((temperature - 9) / 10),
    owls: calm * (1 - day),
  };
}
