import { mixer } from "./audio.ts";
import { turretEntries } from "./walls.ts";
import * as T from "three";
import { Parts, rise, ridgeRise } from "./model.ts";
import { roofDeck, switchback, type Position, type Walker } from "./ship.ts";
import { Weapon, capacity, reloadSeconds } from "./weapons.ts";

const dark = 0x172934,
  steel = 0x48616a,
  brass = 0xffb535;
const aft = switchback[1];
const roofHeight = 2 * rise + ridgeRise;
export const placements = [
  { deck: 0, x: 4, y: 0, z: -10.46, yaw: 0 },
  ...[-1, 1].flatMap((side) => [
    ...[-5, 5].map((z) => ({
      deck: 0,
      x: side * 5.46,
      y: 0,
      z,
      yaw: (-side * Math.PI) / 2,
    })),
  ]),
  ...turretEntries.map(({ x, z }) => ({
    deck: 1,
    x: x + Math.sign(x),
    y: rise,
    z,
    yaw: (-Math.sign(x) * Math.PI) / 2,
  })),
  {
    deck: aft.deck,
    x: aft.x,
    y: 2 * rise + ridgeRise / 3,
    z: aft.z + 0.46,
    yaw: Math.PI,
  },
  { deck: roofDeck, x: 0.46, y: roofHeight, z: 2, yaw: -Math.PI / 2 },
  { deck: roofDeck, x: 0, y: roofHeight, z: -7.46, yaw: 0 },
];

export function withinReach(p: Position, site: (typeof placements)[number]) {
  if (p.deck !== site.deck) return false;
  if (site.deck === 1)
    return Math.abs(p.x - site.x) <= 1.35 && Math.abs(p.z - site.z) <= 0.45;
  return Math.hypot(p.x - site.x, p.z - site.z) <= 1.05;
}

// Sample the tracer in the sight frame frozen at the instant of firing.
// Remove the barrel offset over the first 12 units, then follow the sight ray.
export function tracerPoint(out: T.Vector3, muzzle: T.Vector3, travel: number) {
  const offset = Math.max(0, 1 - travel / 12);
  return out.set(muzzle.x * offset, muzzle.y * offset, muzzle.z - travel);
}

function mount(site: (typeof placements)[number]) {
  const twin = site.deck === 1;
  const weapon = new Weapon(twin);
  const root = new T.Group(),
    aim = new T.Group(),
    gun = new T.Group();
  root.position.set(site.x, site.y, site.z);
  root.rotation.y = site.yaw;
  const base = new Parts();
  if (twin) {
    base.box(0, 0, 0, 1, 0.14, 1, steel);
    const drum = new T.CylinderGeometry(0.5, 0.5, 1, 32);
    base.box(0, 0.22, 0, 1, 0.4, 1, dark, 0, drum);
    base.box(0, 0.42, 0, 1, 0.05, 1, brass, 0, drum);
    // Local +Z points into Habitat on both sides. Cut the rear polar cap
    // and join its elliptical edge to the wall with a short metal sleeve.
    const radius = 0.355,
      stretch = 1.37,
      center = 0.91;
    const cut = Math.asin(radius / 0.5);
    const seam = 0.5 * Math.cos(cut);
    const frame = new T.Shape();
    frame.moveTo(-0.5, 0);
    frame.lineTo(0.5, 0);
    frame.lineTo(0.5, rise - 0.22);
    frame.lineTo(-0.5, rise - 0.22);
    frame.closePath();
    const hole = new T.Path();
    hole.absellipse(
      0,
      center,
      radius,
      radius * stretch,
      0,
      Math.PI * 2,
      true,
      0,
    );
    frame.holes.push(hole);
    const hatch = new T.Mesh(
      new T.ExtrudeGeometry(frame, {
        depth: 0.5 - seam,
        bevelEnabled: false,
        curveSegments: 20,
      }),
      new T.MeshLambertMaterial({ color: steel }),
    );
    hatch.position.z = seam;
    root.add(hatch);
    const lip = new T.Mesh(
      new T.TorusGeometry(radius, 0.027, 8, 40),
      new T.MeshLambertMaterial({ color: brass }),
    );
    lip.scale.y = stretch;
    lip.position.set(0, center, 0.5);
    root.add(lip);
    const glass = new T.Mesh(
      new T.SphereGeometry(
        0.5,
        40,
        32,
        0,
        Math.PI * 2,
        cut,
        Math.PI - cut,
      ).rotateX(Math.PI / 2),
      new T.MeshPhongMaterial({
        color: 0x79dfff,
        transparent: true,
        opacity: 0.21,
        shininess: 80,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    glass.scale.y = stretch;
    glass.position.y = center;
    root.add(glass);
    for (const angle of [-0.68, 0.68]) {
      const rib = new T.Mesh(
        new T.TorusGeometry(0.501, 0.016, 8, 64),
        new T.MeshLambertMaterial({ color: steel }),
      );
      rib.rotation.y = angle;
      rib.position.y = center;
      rib.scale.y = stretch;
      root.add(rib);
    }
    base.box(0, 1.58, 0, 0.24, 0.05, 0.24, brass, 0, drum);
  } else {
    base.box(0, 0.65, 0, 0.21, 0.12, 0.14, steel);
    base.box(0, 0.78, 0, 0.08, 0.25, 0.08, dark);
    base.box(0, 0.86, 0, 0.17, 0.045, 0.14, brass);
  }
  root.add(base.finish(), aim);
  aim.position.y = 1.08;
  aim.add(gun);
  const body = new Parts(),
    can = new Parts();
  const flashes = [];
  for (const x of twin ? [-0.135, 0.135] : [0]) {
    body.box(x, -0.185, -0.28, 0.134, 0.14, 0.4, steel);
    body.box(x, -0.108, -0.31, 0.1, 0.02, 0.29, dark);
    body.box(x, -0.185, -0.73, 0.055, 0.055, 0.62, dark);
    for (let i = 0; i < 6; i++)
      body.box(x, -0.185, -0.5 - i * 0.041, 0.074, 0.074, 0.022, steel);
    body.box(x, -0.185, -1, 0.072, 0.072, 0.06, brass);
    body.box(x, -0.185, -1.055, 0.078, 0.078, 0.06, dark);
    const flash = new T.Mesh(
      new T.OctahedronGeometry(0.09),
      new T.MeshBasicMaterial({ color: 0xffdc72 }),
    );
    flash.position.set(x, -0.185, -1.17);
    flash.scale.z = 1.9;
    flash.visible = false;
    gun.add(flash);
    flashes.push(flash);
    const side = Math.sign(x) || -1;
    for (let i = 0; i < (twin ? 12 : 5); i++)
      can.box(
        x + side * (0.07 + i * 0.019),
        -0.16 - (twin ? i * i * 0.0015 : 0),
        -0.32,
        0.015,
        0.025,
        0.09,
        brass,
      );
  }
  if (!twin) {
    can.box(-0.21, -0.24, -0.32, 0.16, 0.21, 0.23, 0x597449);
    can.box(-0.21, -0.13, -0.32, 0.18, 0.03, 0.25, 0x344a38);
    can.box(-0.21, -0.112, -0.32, 0.04, 0.01, 0.22, brass);
  }
  const feed = can.finish();
  gun.add(body.finish(), feed);
  return { site, root, aim, gun, feed, flashes, weapon };
}

export function mounts(
  vehicle: T.Group,
  levels: T.Group[],
  walker: Walker,
  canvas: HTMLCanvasElement,
  keys: Set<string>,
  targets?: {
    gunshot(source: {x:number,z:number}): void;
    hit(start: T.Vector3, end: T.Vector3): boolean;
    readonly status: string;
  },
) {
  const stations = placements.map(mount);
  for (const station of stations) vehicle.add(station.root);
  let active: (typeof stations)[number] | undefined;
  const element = (id: string) => document.getElementById(id)!;
  const enter = element("mount"),
    panel = element("gunnery"),
    reload = element("reload");
  const fire = element("fire"),
    meter = element("supply") as HTMLProgressElement;
  const forward = new T.Vector3(0, 0, -1);
  const shots = Array.from({ length: 16 }, () => {
    const tracer = new T.Mesh(
      new T.BoxGeometry(0.032, 0.032, 1),
      new T.MeshBasicMaterial({ color: 0xffdf73 }),
    );
    const frame = new T.Group();
    frame.visible = false;
    frame.add(tracer);
    vehicle.add(frame);
    const muzzle = new T.Vector3(),
      head = new T.Vector3();
    const previous = new T.Vector3(),
      tip = new T.Vector3();
    let travel = 0;
    return {
      launch(s: (typeof stations)[number]) {
        frame.position.copy(s.root.position).add(s.aim.position);
        frame.quaternion.copy(s.root.quaternion).multiply(s.aim.quaternion);
        muzzle.copy(s.flashes[s.weapon.barrel].position).add(s.gun.position);
        frame.visible = true;
        previous
          .copy(muzzle)
          .applyQuaternion(frame.quaternion)
          .add(frame.position);
        travel = 0;
        this.advance(0);
      },
      advance(dt: number) {
        if (!frame.visible) return;
        travel += dt * 95;
        if (travel > 100) {
          frame.visible = false;
          return;
        }
        const tail = tracerPoint(tracer.position, muzzle, travel);
        tracerPoint(head, muzzle, travel + 2);
        tip.copy(head).applyQuaternion(frame.quaternion).add(frame.position);
        if (targets?.hit(previous, tip)) {
          frame.visible = false;
          return;
        }
        previous.copy(tip);
        tracer.scale.z = head.distanceTo(tail);
        head.sub(tail);
        tail.addScaledVector(head, 0.5);
        tracer.quaternion.setFromUnitVectors(forward, head.normalize());
      },
    };
  });
  let next = 0,
    trigger = false,
    drag: number | undefined;
  function nearby() {
    const p = walker.p;
    if (walker.route) return;
    return stations.find((s) => withinReach(p, s.site));
  }
  function release() {
    trigger = false;
    drag = undefined;
  }
  function leave() {
    if (active) mixer?.hit(132, 0.12, 0.24);
    release();
    keys.clear();
    wasFiring = false;
    active = undefined;
    panel.hidden = true;
    document.body.classList.remove("mounted");
  }
  function use() {
    if (active) {
      leave();
      return true;
    }
    active = nearby();
    if (!active) return false;
    keys.clear();
    mixer?.hit(176, 0.14, 0.19);
    mixer?.hit(825, 0.21, 0.17, true, 0.07);
    panel.hidden = false;
    document.body.classList.add("mounted");
    reload.textContent = active.weapon.twin ? "R · Load grenades" : "R · Reload";
    return true;
  }
  enter.onclick = use;
  element("dismount").onclick = leave;
  reload.onclick = () => active?.weapon.replaceCan();
  let alternate = false;
  fire.onpointerdown = (e) => {
    if (alternate) return;
    fire.setPointerCapture(e.pointerId);
    trigger = true;
  };
  fire.onlostpointercapture = () => (trigger = false);
  let lastX = 0,
    lastY = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (!active || e.button !== 0) return;
    if (document.pointerLockElement !== canvas)
      canvas.setPointerCapture(e.pointerId);
    drag = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    if (e.pointerType === "mouse") trigger = true;
  });
  // Pointer lock disables pointer capture, so button-up must stop fire directly.
  for (const event of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(event, (e) => {
      if (drag === e.pointerId) release();
    });
  document.addEventListener("pointerlockchange", release);
  function aim(dx: number, dy: number) {
    if (!active) return;
    const r = active.aim.rotation;
    r.order = "YXZ";
    const oldX = r.x, oldY = r.y;
    const arc = Math.PI / 2;
    r.y = T.MathUtils.clamp(r.y - dx, -arc, arc);
    r.x = T.MathUtils.clamp(r.x - dy, -0.75, 0.9);
    if (r.x !== oldX || r.y !== oldY) mixer?.turn();
  }
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" && drag === e.pointerId) {
      aim((e.clientX - lastX) * 0.006, (e.clientY - lastY) * 0.006);
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  window.addEventListener("blur", release);
  let wasFiring = false;
  function step(dt: number, dx: number, dy: number) {
    aim(dx * dt * 1.6, dy * dt * 1.6);
    for (const shot of shots) shot.advance(dt);
    for (const s of stations) {
      const w = s.weapon;
      const firing = s === active && (trigger || keys.has(" "));
      const hot = w.overheated, reload = w.reload;
      if (w.step(dt, firing)) {
        mixer?.shot(w.twin, w.barrel);
        targets?.gunshot(s.site);
        shots[next++ % shots.length].launch(s);
      }
      if (s === active) {
        if (reload === reloadSeconds) mixer?.hit(245, 0.14, 0.25);
        if (reload > 0.45 && w.reload <= 0.45) mixer?.hit(680, 0.34, 0.34, true);
        if (reload && !w.reload) mixer?.hit(174, 0.16, 0.19);
        if (!hot && w.overheated) mixer?.hit(3200, 0.23, 1.9, true);
        if (hot && !w.overheated) mixer?.hit(780, 0.06, 0.15);
        if (firing && !wasFiring && !w.rounds && !reload) mixer?.hit(960, 0.085, 0.09);
        wasFiring = firing;
      }
      s.flashes.forEach(
        (f, i) =>
          (f.visible = i === w.barrel && w.cooldown > (w.twin ? 0.04 : 0.07)),
      );
      s.gun.position.z = w.cooldown * 0.34;
      s.feed.position.y =
        -0.45 * Math.sin((Math.PI * w.reload) / reloadSeconds);
    }
  }
  function render(camera: T.Camera, overview: boolean) {
    for (const s of stations)
      s.root.visible = levels[Math.floor(s.site.deck)].visible;
    const station = nearby();
    enter.hidden = !!active || overview || !station;
    if (station)
      enter.textContent = station.weapon.twin
        ? "E · Enter twin turret"
        : "E · Use rail MG";
    if (!active) return;
    active.aim.getWorldPosition(camera.position);
    active.aim.getWorldQuaternion(camera.quaternion);
    const w = active.weapon;
    if (targets) element("kills").textContent = targets.status;
    meter.value = w.twin
      ? w.heat
      : w.reload
        ? 100 * (1 - w.reload / reloadSeconds)
        : (100 * w.rounds) / capacity;
    meter.style.accentColor =
      w.heat > 75 || w.overheated || (!w.twin && !w.rounds)
        ? "#ff704e"
        : "#ffc557";
    element("readout").textContent = w.twin
      ? (w.overheated ? "OVERHEATED" : "TWIN MG · HEAT") +
        " " +
        Math.ceil(w.heat) +
        "%"
      : w.reload
        ? "Changing can · " + w.reload.toFixed(1) + "s"
        : w.rounds
          ? "RAIL MG · " + w.rounds + " / " + capacity
          : "EMPTY · Reload";
  }
  return {
    setAlternate(value: boolean) {
      alternate = value;
      if (value) trigger = false;
    },
    use,
    leave,
    aim,
    step,
    render,
    get active() {
      return active;
    },
  };
}
