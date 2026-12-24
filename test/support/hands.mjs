import { World } from "../../src/world.ts";
import { perform } from "../../src/commands.ts";

// Nobody else aboard.
const strangers = { call() {}, pet() {}, talk() {}, pull() {}, order() {} };

// A player whose commands take effect at once, as they do in a game alone.
// Put whatever holds the guns into `arms`.
export function hands(walker, world = new World(), name = "Ann", company = strangers) {
  const me = world.join(name);
  const arms = { train() {}, trigger(held) { me.controls.trigger = held; }, launch() {}, reload() {} };
  return { me, arms, send: (command) => perform({ player: me, walker, arms, company }, command) };
}
