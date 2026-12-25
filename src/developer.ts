import { year } from "./atmosphere.ts";
import { devices, type Device } from "./devices.ts";
import { enemyKinds, largest, type EnemyKind } from "./enemySettings.ts";
import { scenarios, type Scenario } from "./severe.ts";
import { maxScale, minScale, stormKeys, type StormSettings } from "./stormSettings.ts";
import type { Voyage } from "./voyage.ts";
import type { World } from "./world.ts";

// What the weather and enemies consoles do, and unlimited power. Anyone may in a
// game alone. On a server, only someone who has given its developer password.
export type DeveloperCommand =
  // Which enemies come, and how many in a group on average.
  | { do: "enemyKind"; kind: EnemyKind; enabled?: boolean; size?: number }
  // A group nearby, or `one` Skitter.
  | { do: "spawn"; kind: EnemyKind; one: boolean }
  // `x` is metres to the right of the vehicle, and `y` metres along its road.
  | { do: "storm"; kind: Scenario; x: number; y: number }
  | { do: "stormSetting"; key: keyof StormSettings; value: number }
  // A bolt onto this spot beside the vehicle, onto `target`, or onto the enemy with
  // this number.
  | { do: "lightning"; x: number; y: number; z: number; target: string; victim?: number }
  // Break one of the weather instruments, or mend it.
  | { do: "instrument"; id: Device; on: boolean }
  | { do: "snowfall" }
  // Go to this second of the year.
  | { do: "season"; time: number }
  | { do: "climateRate"; rate: number }
  | { do: "freePower"; on: boolean };

export const climateRates = [0, 1, 10, 60];
// How a console gives one of these. In a server's world the answer takes a moment:
// what comes back says whether the world here shows it yet.
export type Ask = (command: DeveloperCommand) => () => boolean;
// A control that someone has just set keeps what it shows until the world shows it
// too, or does not seem about to.
export function patience() {
  const waiting = new Map<object, { shown: () => boolean; until: number }>();
  return {
    touch(control: object, shown: () => boolean) { waiting.set(control, { shown, until: performance.now() + 5000 }); },
    settled(control: object) {
      const wait = waiting.get(control);
      if (wait && !wait.shown() && performance.now() < wait.until) return false;
      waiting.delete(control);
      return true;
    },
    clear() { waiting.clear(); },
  };
}
const names: readonly DeveloperCommand["do"][] = ["enemyKind", "spawn", "storm", "stormSetting", "lightning", "instrument", "snowfall", "season", "climateRate", "freePower"];
export const forDevelopers = (command: { do: string }): command is DeveloperCommand => (names as readonly string[]).includes(command.do);

// The world and the vehicle that one developer is aboard.
export type Lab = { readonly world: World; readonly voyage: Voyage };

export function develop({ world, voyage }: Lab, command: DeveloperCommand) {
  const { weather, clock } = world, { journey, outdoors, outdoors: { horde } } = voyage;
  const flowing = () => { if (!world.climateRate) world.climateRate = 1; };
  switch (command.do) {
    case "enemyKind": {
      const { kind, enabled, size } = command;
      if (!enemyKinds.includes(kind)) return;
      const setting = outdoors.settings[kind];
      if (enabled !== undefined) setting.enabled = enabled === true;
      if (Number.isInteger(size) && size! >= 1 && size! <= largest(kind, horde.herding)) setting.size = size!;
      // Whatever was turned off leaves at once.
      outdoors.enable(outdoors.on);
      return;
    }
    case "spawn":
      if (!enemyKinds.includes(command.kind)) return;
      if (command.one && command.kind === "skitters") horde.spawnSkitter();
      else horde.spawnKind(command.kind);
      return;
    case "storm": {
      const { kind, x, y } = command;
      if (!scenarios.includes(kind) || ![x, y].every(Number.isFinite)) return;
      if (weather.trigger(kind, x, y)) flowing();
      return;
    }
    case "stormSetting": {
      const { key, value } = command;
      if (!stormKeys.includes(key) || !Number.isFinite(value)) return;
      weather.tuning[key] = Math.max(minScale, Math.min(maxScale, value));
      weather.refresh(clock.hour, voyage.road);
      return;
    }
    case "lightning": {
      const { x, y, z, target } = command;
      if (![x, y, z].every(Number.isFinite) || Math.hypot(x, z) > 240 / 1.8) return;
      const victim = command.victim === undefined ? undefined : horde.voices.find((a) => a.id === command.victim && !a.delay);
      if (command.victim !== undefined && !victim) return;
      const strike = weather.strikeAt(x, z, journey.distance, y, String(target));
      if (victim) horde.strikeVictim(victim);
      else if (strike.target === "Ground") horde.groundStrike(strike, journey.distance);
      else journey.lightning(strike.target);
      return;
    }
    case "instrument":
      if (devices.includes(command.id)) journey.healthy[command.id] = command.on === true;
      return;
    case "snowfall":
      weather.queueSnow(clock.hour, voyage.road);
      flowing();
      return;
    case "season": {
      const { time } = command;
      if (!(time >= 0 && time < year)) return;
      for (const { craft } of world.voyages) craft.snow.flush();
      weather.seek(Math.floor(weather.climateTime / year) * year + time, clock.hour, voyage.road);
      return;
    }
    case "climateRate":
      if (climateRates.includes(command.rate)) world.climateRate = command.rate;
      return;
    case "freePower":
      journey.infinitePower = command.on === true;
  }
}
