import * as T from "three";
import { Parts } from "./model.ts";
import { roofDeck, type Walker } from "./ship.ts";
import { Weapon, capacity, reloadSeconds } from "./weapons.ts";

const dark = 0x172934,
  steel = 0x48616a,
  brass = 0xffb535;
function mount(twin: boolean) {
  const weapon = new Weapon(twin);
  const root = new T.Group(),
    aim = new T.Group(),
    gun = new T.Group();
  root.position.set(twin ? 0 : 0.46, 0, twin ? -8 : 2);
  root.rotation.y = twin ? 0 : -Math.PI / 2;
  const base = new Parts();
  if (twin) {
    base.box(0, 0, 0, 1, 0.14, 1, steel);
    const drum = new T.CylinderGeometry(0.5, 0.5, 1, 32);
    base.box(0, 0.22, 0, 1, 0.4, 1, dark, 0, drum);
    base.box(0, 0.42, 0, 1, 0.05, 1, brass, 0, drum);
    const glass = new T.Mesh(
      new T.SphereGeometry(0.5, 40, 32),
      new T.MeshPhongMaterial({
        color: 0x79dfff,
        transparent: true,
        opacity: 0.21,
        shininess: 80,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    glass.scale.y = 1.37;
    glass.position.y = 0.91;
    root.add(glass);
    for (const angle of [-0.96, 0.96]) {
      const rib = new T.Mesh(
        new T.TorusGeometry(0.501, 0.016, 8, 64),
        new T.MeshLambertMaterial({ color: steel }),
      );
      rib.rotation.y = angle;
      rib.position.y = 0.91;
      rib.scale.y = 1.37;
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
  return { root, aim, gun, feed, flashes, weapon };
}

export function mounts(
  roof: T.Group,
  walker: Walker,
  canvas: HTMLCanvasElement,
  keys: Set<string>,
) {
  const stations = [mount(false), mount(true)];
  for (const station of stations) roof.add(station.root);
  let active: (typeof stations)[number] | undefined;
  const element = (id: string) => document.getElementById(id)!;
  const enter = element("mount"),
    panel = element("gunnery"),
    reload = element("reload");
  const fire = element("fire"),
    meter = element("supply") as HTMLProgressElement;
  const shots = Array.from({ length: 16 }, () => {
    const tracer = new T.Mesh(
      new T.BoxGeometry(0.019, 0.019, 2),
      new T.MeshBasicMaterial({ color: 0xffdf73 }),
    );
    tracer.visible = false;
    roof.add(tracer);
    return tracer;
  });
  let next = 0,
    trigger = false,
    drag: number | undefined;
  function nearby() {
    const p = walker.p;
    if (p.deck !== roofDeck || walker.route) return;
    return stations.find((s) => Math.abs(p.z - s.root.position.z) < 1.35);
  }
  function release() {
    trigger = false;
    drag = undefined;
  }
  function leave() {
    release();
    keys.clear();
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
    panel.hidden = false;
    document.body.classList.add("mounted");
    reload.hidden = active.weapon.twin;
    return true;
  }
  enter.onclick = use;
  element("dismount").onclick = leave;
  reload.onclick = () => active?.weapon.replaceCan();
  fire.onpointerdown = (e) => {
    fire.setPointerCapture(e.pointerId);
    trigger = true;
  };
  fire.onlostpointercapture = () => (trigger = false);
  let lastX = 0, lastY = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (!active || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    if (e.pointerType === "mouse") trigger = true;
  });
  canvas.addEventListener("lostpointercapture", (e) => {
    if (drag === e.pointerId) {
      drag = undefined;
      if (e.pointerType === "mouse") trigger = false;
    }
  });
  function aim(dx: number, dy: number) {
    if (!active) return;
    const r = active.aim.rotation;
    r.order = "YXZ";
    const arc = active.weapon.twin ? 2.25 : 1.4;
    r.y = T.MathUtils.clamp(r.y - dx, -arc, arc);
    r.x = T.MathUtils.clamp(r.x - dy, -0.6, 0.75);
  }
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") {
      aim(e.movementX * 0.004, e.movementY * 0.004);
    } else if (drag === e.pointerId) {
      aim((e.clientX - lastX) * 0.006, (e.clientY - lastY) * 0.006);
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  window.addEventListener("blur", release);
  function step(dt: number, dx: number, dy: number) {
    aim(dx * dt * 1.6, dy * dt * 1.6);
    for (const shot of shots)
      if (shot.visible) {
        shot.translateZ(-dt * 95);
        if (shot.position.length() > 110 || shot.position.y < -11.5)
          shot.visible = false;
      }
    for (const s of stations) {
      const w = s.weapon;
      if (w.step(dt, s === active && (trigger || keys.has(" ")))) {
        const shot = shots[next++ % shots.length];
        shot.quaternion.copy(s.root.quaternion).multiply(s.aim.quaternion);
        const muzzle = s.flashes[w.barrel].position;
        shot.position
          .copy(muzzle)
          .applyQuaternion(shot.quaternion)
          .add(s.aim.position)
          .add(s.root.position);
        const target = new T.Vector3(0, 0, -45)
          .applyQuaternion(shot.quaternion)
          .add(s.root.position)
          .add(s.aim.position);
        shot.lookAt(shot.position.clone().multiplyScalar(2).sub(target));
        shot.translateZ(-1);
        shot.visible = true;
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
    use,
    leave,
    step,
    render,
    get active() {
      return active;
    },
  };
}
