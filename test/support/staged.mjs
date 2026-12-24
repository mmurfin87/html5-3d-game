import * as T from "three";
import { Arsenal } from "../../src/arsenal.ts";
import { Battery } from "../../src/battery.ts";
import { Flock } from "../../src/birds.ts";
import { birds as birdsView } from "../../src/birdsView.ts";
import { combat as combatView } from "../../src/combat.ts";
import { horde as enemies } from "../../src/horde.ts";
import { hordeView } from "../../src/hordeView.ts";
import { mounts as mountsView } from "../../src/mounts.ts";
import { definitionOf } from "../../src/definitions.ts";

// The rules together with the view that draws them, for tests of what is on screen.
// Copy accessors such as `voices` and `status` as they are.
const join = (...parts) => Object.defineProperties({}, Object.assign({}, ...parts.map(Object.getOwnPropertyDescriptors)));

export function horde(scene, structure, initial, onShot, eagles, settings) {
  const events = [], h = enemies(structure, initial, onShot, eagles, settings, (e) => events.push(e));
  const view = hordeView(scene, structure, h), eye = {};
  function step(dt, scroll, ...rest) {
    h.step(dt, scroll, ...rest);
    draw(dt, scroll, rest[8]);
  }
  function draw(dt = 0, scroll = 0, motion) {
    for (const e of events.splice(0)) {
      if (e.is === "burst") view.burst(e);
      if (e.is === "erupt") view.erupt(e.x, e.z);
    }
    view.step(dt, scroll, definitionOf(structure.plan).tires, motion, eye);
  }
  return join(h, { step, draw, eye, mesh: view.mesh, strikeTarget: view.strikeTarget });
}

export function birds(scene, setting) {
  const flock = new Flock(setting), view = birdsView(scene, flock);
  return { eagles: flock.eagles, pecked: flock.pecked, viewer: undefined, step(dt, ...rest) {
    const event = flock.step(dt, ...rest);
    view.step(dt, this?.viewer);
    return event;
  } };
}

const silent = { gunshot() {}, hit: () => false };
export function mounts(vehicle, levels, walker, me, send, canvas, keys, range = silent) {
  const events = [], battery = new Battery(walker.vehicle, [{ player: me, walker }], range, (e) => events.push(e));
  const view = mountsView(vehicle, levels, walker, me, send, canvas, keys, battery, () => range.status ?? "");
  return join(view, { battery, step(dt, dx, dy) {
    view.control(dt, dx, dy);
    battery.step(dt);
    for (const e of events.splice(0)) {
      if (e.is === "fired") view.fired(e);
      if (e.is === "blast") view.detonate(e.at);
    }
    view.step(dt);
  } });
}

export function combat(scene, me, walker, send, camera, canvas, guns, targets, walking, mouseReady, view) {
  const holder = { player: me, walker };
  const arsenal = new Arsenal(walker.vehicle, [holder], guns.battery, { voices: [], raiders: [], shove() {}, ...targets });
  const drawn = combatView(scene, me, walker, send, camera, canvas, guns, arsenal, () => targets.status ?? "", walking, mouseReady, view);
  return join(drawn, { arms: arsenal.arms(holder), get ammo() { return me.loadout.ammo; },
    // As loading a save does.
    restore(ammo) {
      arsenal.restore(me, ammo);
      drawn.lower();
    }, step(dt, scroll) {
    drawn.control();
    arsenal.step(dt, scroll);
  } });
}
