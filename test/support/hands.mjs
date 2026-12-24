import { World } from "../../src/world.ts";
import { perform } from "../../src/commands.ts";
import { Journey } from "../../src/power.ts";

// Nobody else aboard.
const strangers = { call() {}, pet() {}, talk() {}, pull() {}, order() {}, vacant: () => true };

// A player whose commands take effect at once, as they do in a game alone.
// Put whatever holds the guns into `arms`.
export function hands(walker, world = new World(), name = "Ann", company = strangers,
  journey = new Journey(walker.structure, world.clock), {
    navigator = { go() {}, clear() {} },
    ship = { id: "v1", muster: () => true },
    yard = { aboard: [walker], rebuild(plan) { walker.structure.install(plan); } },
  } = {}) {
  const me = world.join(name);
  const arms = { train() {}, trigger(held) { me.controls.trigger = held; }, launch() {}, reload() {} };
  return { me, arms, journey, send: (command) => perform({ player: me, walker, arms, company, journey, ship, navigator, yard, world }, command) };
}
