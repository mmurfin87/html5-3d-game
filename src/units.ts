// Preferences affect display only. Weather speeds are km/h and temperatures are Celsius.
export const units = { temperature: "°C", speed: "m/s" };

export function bindUnitMenu() {
  for (const key of ["temperature", "speed"] as const) {
    const select = document.getElementById(key + "Unit") as HTMLSelectElement;
    const storageKey = "homeship-" + key + "-unit";
    try {
      const saved = localStorage.getItem(storageKey);
      if (Array.from(select.options).some(option => option.value === saved)) {
        select.value = saved!;
      }
    } catch { /* Storage may be disabled. */ }
    units[key] = select.value;
    select.onchange = () => {
      units[key] = select.value;
      try { localStorage.setItem(storageKey, select.value); } catch { /* Session only. */ }
    };
  }
}

export function formatTemp(celsius: number, digits = 1) {
  const value = units.temperature === "°F" ? celsius * 9 / 5 + 32 : celsius;
  return value.toFixed(digits) + units.temperature;
}

export function formatSpeed(kmh: number) {
  return (kmh / (units.speed === "mi/hr" ? 1.609344 : 3.6)).toFixed(1) + " " + units.speed;
}

// One road unit is 1.8 metres.
export function roadSpeed(speed: number) {
  return formatSpeed(speed * 6.48);
}
