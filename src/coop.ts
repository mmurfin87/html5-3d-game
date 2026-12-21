import * as T from "three";
import { Parts, elevation } from "./model.ts";
import {
  names,
  nest,
  newFlock,
  penIntact,
  stepFlock,
  type Flock,
} from "./chickens.ts";

function yard() {
  const p = new Parts(),
    wood = 0x915134;
  p.box(2.5, 0.065, 3, 1.98, 0.13, 2.98, wood);
  p.box(2.5, 0.14, 3, 1.9, 0.05, 2.9, 0xdcb264);
  for (let i = 0; i < 56; i++)
    p.box(
      1.63 + ((i * 31) % 89) / 50,
      0.169,
      1.64 + ((i * 23) % 89) / 33,
      0.09,
      0.01,
      0.025,
      i % 2 ? 0xffdf87 : 0xb98244,
    );
  for (const s of [-1, 1]) {
    for (const z of [1.56, 3, 4.44]) {
      p.box(2.5 + s * 0.94, 0.35, z, 0.1, 0.7, 0.1, wood);
      p.box(2.5 + s * 0.94, 0.71, z, 0.12, 0.05, 0.12, 0xffd080);
    }
    for (const y of [0.3, 0.56]) {
      p.box(2.5 + s * 0.94, y, 3, 0.05, 0.07, 2.9, 0xd28850);
      p.box(2.5, y, 3 + s * 1.44, 1.9, 0.07, 0.05, 0xd28850);
    }
    p.box(nest.x + s * 0.29, 0.235, nest.z, 0.06, 0.14, 0.64, wood);
    p.box(nest.x, 0.23, nest.z + s * 0.29, 0.56, 0.13, 0.05, wood);
  }
  p.box(nest.x, 0.202, nest.z, 0.54, 0.08, 0.54, 0xffdc69);
  p.box(2.5, 0.225, 4.15, 1.78, 0.12, 0.14, wood);
  return p.finish();
}
function chicken(color: number) {
  const p = new Parts(),
    gold = 0xffac26;
  for (const s of [-1, 1]) {
    p.box(0.02, 0.06, s * 0.06, 0.03, 0.12, 0.03, gold);
    p.box(0.05, 0.017, s * 0.06, 0.09, 0.026, 0.04, gold);
    p.box(-0.035, 0.2, s * 0.124, 0.21, 0.12, 0.035, color);
  }
  p.box(0, 0.2, 0, 0.32, 0.22, 0.24, color);
  p.box(-0.17, 0.29, 0, 0.1, 0.17, 0.17, color, 0.52);
  p.box(-0.21, 0.33, 0, 0.06, 0.13, 0.12, 0x42323a, 0.65);
  const body = p.finish(),
    h = new Parts();
  h.box(0, 0, 0, 0.18, 0.19, 0.18, color);
  h.box(0.125, -0.02, 0, 0.09, 0.055, 0.069, gold);
  h.box(0, 0.11, 0, 0.105, 0.056, 0.045, 0xe64330);
  h.box(0.08, -0.078, 0, 0.05, 0.073, 0.04, 0xd23030);
  for (const s of [-1, 1])
    h.box(0.045, 0.02, s * 0.092, 0.032, 0.038, 0.016, 0x261e26);
  const head = h.finish();
  body.add(head);
  return { body, head };
}
export function coop(vehicle: T.Group) {
  const root = yard(),
    egg = new T.Mesh(
      new T.SphereGeometry(0.075, 12, 8),
      new T.MeshLambertMaterial({ color: 0xfff1ca }),
    );
  egg.position.set(nest.x + 0.2, 0.32, nest.z + 0.12);
  egg.scale.y = 1.25;
  root.add(egg);
  root.position.y = elevation(2);
  vehicle.add(root);
  const models = [
    0xfff1d0, 0x635d74, 0xc86133, 0xffdc58, 0xffcc75, 0xffe891, 0xe99b45,
    0xffda71,
  ].map(chicken);
  for (const { body } of models) root.add(body);
  const list = document.getElementById("flock")!;
  let flock = newFlock(),
    active = penIntact(),
    next = 0;
  function label(b: Flock["birds"][number]) {
    const trait =
      b.age < 120
        ? "Chick"
        : b.bold > 0.7
          ? "Feisty"
          : b.social > 0.7
            ? "Friendly"
            : b.social < 0.25
              ? "Solitary"
              : "Curious";
    const best = Math.max(...b.affinity);
    const bond =
      best >= 0.35 ? " · Likes " + names[b.affinity.indexOf(best)] : "";
    return names[b.id] + " · " + trait + " · " + b.action + bond;
  }
  function describe() {
    list.textContent = active
      ? [
          "Greenhouse · " +
            flock.birds.length +
            " / " +
            names.length +
            (flock.brood
              ? " · Egg " + Math.floor((flock.brood / 36) * 100) + "%"
              : ""),
          ...flock.birds.map(label),
        ].join("\n")
      : "Restore the six Greenhouse crop tiles to reopen the pen.";
  }
  return {
    save: () => structuredClone(flock),
    restore(save?: Flock) {
      flock = save ? structuredClone(save) : newFlock();
      next = 0;
      describe();
    },
    rebuild() {
      active = penIntact();
      describe();
    },
    step(dt: number, night: boolean) {
      if (!active) return;
      stepFlock(flock, dt, night);
      if (flock.elapsed >= next && list.closest("details")?.open) {
        describe();
        next = flock.elapsed + 0.5;
      }
    },
    render(visible: boolean) {
      root.visible = active && visible;
      if (!root.visible) return;
      egg.visible = flock.brood > 0;
      models.forEach(({ body, head }, i) => {
        const b = flock.birds[i];
        body.visible = !!b;
        if (!b) return;
        const dx = b.goal.x - b.x,
          dz = b.goal.z - b.z,
          walking = Math.hypot(dx, dz) > 0.001;
        const sleep = b.action === "Sleeping" && !walking;
        const scale = 0.48 + 0.52 * Math.min(1, b.age / 120);
        const t = flock.elapsed * 11 + i;
        const peck = b.action === "Pecking" ? 0.5 + 0.5 * Math.sin(t) : 0;
        if (walking) body.rotation.y = Math.atan2(-dz, dx);
        const onNest =
          Math.abs(b.x - nest.x) < 0.29 && Math.abs(b.z - nest.z) < 0.29;
        body.position.set(
          b.x,
          Math.abs(b.z - 4.15) < 0.09 ? 0.29 : onNest ? 0.25 : 0.17,
          b.z,
        );
        body.scale.setScalar(scale);
        body.rotation.x = walking ? 0.12 * Math.sin(t) : 0;
        body.rotation.z = sleep ? 0 : -0.25 * peck;
        head.rotation.z = -peck * 0.8;
        head.position.set(
          sleep ? 0.07 : 0.13 + 0.09 * peck,
          sleep ? 0.27 : 0.35 - 0.19 * peck + 0.01 * Math.sin(t * 0.3),
          0,
        );
      });
    },
  };
}
