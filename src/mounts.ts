import { dragFrom, touchLayout, withoutKey } from "./touch.ts";
import { mixer } from "./audio.ts";
import * as T from "three";
import { Parts, rise } from "./model.ts";
import type { Walker } from "./ship.ts";
import type { WorldEvent } from "./events.ts";
import type { Player } from "./player.ts";
import type { Send } from "./commands.ts";
import { pivot, tracerPoint, type Battery, type Station } from "./battery.ts";
import type { Ground } from "./ground.ts";
import { Weapon, capacity, reloadSeconds } from "./weapons.ts";

const dark = 0x172934,
  steel = 0x48616a,
  brass = 0xffb535;
function mount(station: Station) {
  const { site, weapon } = station, { twin, aa, paired } = weapon;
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
  if (aa) {
    const drum=new T.CylinderGeometry(.5,.5,1,24);
    base.box(0,.14,0,.94,.28,.94,dark,0,drum);
    base.box(0,.31,0,.88,.07,.88,brass,0,drum);
    base.box(0,.58,0,.53,.5,.53,steel,0,drum);
  }
  root.add(base.finish(), aim);
  aim.position.y = pivot;
  aim.add(gun);
  const body = new Parts(),
    cans = weapon.cans.map(() => new Parts());
  const flashes = [];
  for (const [index, { x, y, z }] of station.barrels.entries()) {
    const can = cans[paired ? index : 0];
    body.box(x, -0.185, -0.28, 0.134, 0.14, 0.4, steel);
    body.box(x, -0.108, -0.31, 0.1, 0.02, 0.29, dark);
    body.box(x, -0.185, -0.73, 0.055, 0.055, 0.62, dark);
    for (let i = 0; i < 6; i++)
      body.box(x, -0.185, -0.5 - i * 0.041, 0.074, 0.074, 0.022, steel);
    body.box(x, -0.185, -1, 0.072, 0.072, 0.06, brass);
    body.box(x, -0.185, -1.055, 0.078, 0.078, 0.06, dark);
    if (aa) {
      const width=aa==="flak" ? .135 : .068;
      body.box(x,-.185,-1.08,width,width,.85,steel);
      body.box(x,-.185,-1.48,width*1.32,width*1.32,.18,dark);
      body.box(x,-.185,-1.41,width*1.36,width*1.36,.034,brass);
      body.box(x,-.25,-.31,.18,.2,.46,dark);
      can.box(x,-.37,-.32,.17,.15,.32,0x597449);
    }
    const flash = new T.Mesh(
      new T.OctahedronGeometry(0.09),
      new T.MeshBasicMaterial({ color: 0xffdc72 }),
    );
    flash.position.set(x, y, z);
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
  if (!twin && !aa) cans.forEach((can, i) => {
    const across = station.barrels[i].x, x = across + 0.21 * (Math.sign(across) || -1);
    can.box(x, -0.24, -0.32, 0.16, 0.21, 0.23, 0x597449);
    can.box(x, -0.13, -0.32, 0.18, 0.03, 0.25, 0x344a38);
    can.box(x, -0.112, -0.32, 0.04, 0.01, 0.22, brass);
  });
  if (paired) {
    // One open cradle holds both guns to the post.
    body.box(0, -0.25, -0.26, 0.36, 0.045, 0.2, steel);
    body.box(0, -0.185, -0.62, 0.3, 0.03, 0.045, brass);
  }
  const feeds = cans.map((can) => can.finish());
  gun.add(body.finish(), ...feeds);
  aim.rotation.order = "YXZ";
  return { station, site, weapon, root, aim, gun, feeds, flashes };
}

export function mounts(
  vehicle: T.Group,
  levels: T.Group[],
  walker: Walker,
  me: Player,
  send: Send,
  canvas: HTMLCanvasElement,
  keys: Set<string>,
  battery: Battery,
  status = () => "",
  // The ground outside, and the way this player faces on foot, for standing a gun somewhere.
  ground?: Ground,
  facing = () => 0,
) {
  const stations = battery.stations.map(mount);
  for (const station of stations) vehicle.add(station.root);
  // The gun this player is using.
  const mine = () => stations[battery.held(me)?.index ?? -1];
  const element = (id: string) => document.getElementById(id)!;
  const enter = element("mount"),
    panel = element("gunnery"),
    reload = element("reload");
  const fire = element("fire"),
    meter = element("supply") as HTMLProgressElement;
  const forward = new T.Vector3(0, 0, -1);
  const bursts = Array.from({length:4},()=>{
    const cloud=new T.Group();
    const smoke=new T.MeshBasicMaterial({color:0xffc957,transparent:true,depthWrite:false});
    const puff=new T.IcosahedronGeometry(1,0);
    for (let i=0;i<9;i++) {
      const piece=new T.Mesh(puff,smoke);
      piece.position.set(Math.sin(i*2.4),Math.sin(i*5),Math.cos(i*2.4)).multiplyScalar(.55);
      piece.scale.setScalar(.55+i%3*.08);
      cloud.add(piece);
    }
    vehicle.add(cloud);
    cloud.visible=false;
    return {cloud,smoke,age:0};
  });
  let burstIndex=0;
  function detonate(at:{x:number;y:number;z:number}) {
    const b=bursts[burstIndex++%bursts.length];
    b.cloud.visible=true;
    b.cloud.position.set(at.x,at.y,at.z);
    b.cloud.scale.setScalar(.65);
    b.smoke.color.setHex(0xffdd74);
    b.smoke.opacity=1;
    b.age=0;
    mixer?.hit(86,.33,.58);
    mixer?.hit(850,.46,.61,true);
  }
  const tracers = battery.shots.map((shot) => {
    const tracer = new T.Mesh(
      new T.BoxGeometry(0.032, 0.032, 1),
      new T.MeshBasicMaterial({ color: 0xffdf73 }),
    );
    const frame = new T.Group();
    frame.visible = false;
    frame.add(tracer);
    vehicle.add(frame);
    const head = new T.Vector3();
    return () => {
      const { flak } = shot;
      frame.visible = shot.live;
      if (!shot.live) return;
      frame.position.copy(shot.origin);
      frame.quaternion.copy(shot.turn);
      const tail = tracerPoint(tracer.position, shot.muzzle, shot.travel);
      tracerPoint(head, shot.muzzle, shot.travel + 2);
      tracer.material.color.setHex(flak ? 0xff823e : 0xffdf73);
      tracer.scale.set(flak ? 3.5 : 1, flak ? 3.5 : 1, head.distanceTo(tail));
      head.sub(tail);
      tail.addScaledVector(head, 0.5);
      tracer.quaternion.setFromUnitVectors(forward, head.normalize());
    };
  });
  let trigger = false,
    drag: number | undefined;
  const nearby = () => stations[battery.near(walker, me)?.index ?? -1];
  function release() {
    trigger = false;
    drag = undefined;
  }
  function leave() {
    if (mine()) send({ do: "stand" });
    release();
    keys.clear();
    sync();
  }
  // Show the controls of whichever gun this player is really on. They can be
  // refused one, or dragged off it.
  let shown: ReturnType<typeof mine>;
  function sync() {
    const active = mine();
    if (active === shown) return;
    shown = active;
    release();
    keys.clear();
    remember(active?.weapon);
    panel.hidden = !active;
    document.body.classList.toggle("mounted", !!active);
    if (!active) {
      mixer?.hit(132, 0.12, 0.24);
      return;
    }
    mixer?.hit(176, 0.14, 0.19);
    mixer?.hit(825, 0.21, 0.17, true, 0.07);
    const aa=!!active.weapon.aa;
    reload.hidden=element("mode").hidden=element("grenades").hidden=aa;
    element("dismount").textContent=touchLayout() ? "Exit" : "E · Exit";
    element("gunHint").textContent=touchLayout() ? "Drag anywhere to aim · Hold Fire" : aa ? "360° · Mouse, drag or WASD to aim · Hold to fire" :
      "Mouse, drag or WASD to aim · Fire · Right click for grenade";
    labelReload(active.weapon);
  }
  function use() {
    if (mine()) {
      leave();
      return true;
    }
    const near = nearby();
    if (!near) return false;
    send({ do: "sit", seat: near.station.seat });
    sync();
    return true;
  }
  function labelReload(w: Weapon) {
    const label = w.twin ? "R · Load grenades" : "R · Reload" + (w.paired && w.spent >= 0 ? w.spent ? " right" : " left" : "");
    const text = touchLayout() ? withoutKey(label) : label;
    if (reload.textContent !== text) reload.textContent = text;
  }
  enter.onclick = use;
  // A gun from a building can be picked up and stood somewhere else, turned the way its bearer looks.
  const haul = element("haul");
  function shift() {
    if (mine() || !walker.afoot) return false;
    if (battery.carried(me)) send({ do: "emplace", yaw: facing() });
    else if (battery.loose(walker)) send({ do: "carry" });
    else return false;
    return true;
  }
  haul.onclick = shift;
  element("dismount").onclick = leave;
  reload.onclick = () => { if (mine()) send({ do: "reload" }); };
  let alternate = false;
  fire.onpointerdown = (e) => {
    if (alternate) return;
    fire.setPointerCapture(e.pointerId);
    trigger = true;
  };
  fire.onlostpointercapture = () => (trigger = false);
  for (const button of [fire, reload, element("mode"), element("dismount")])
    dragFrom(button, (dx, dy) => aim(dx * 0.006, dy * 0.006), button === fire);
  let lastX = 0,
    lastY = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (!mine() || e.button !== 0) return;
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
    const active = mine();
    if (!active || (!dx && !dy)) return;
    const { x, y } = active.station.aim;
    send({ do: "aim", yaw: y - dx, pitch: x - dy, auto: false });
    active.aim.rotation.copy(active.station.aim);
    if (active.station.aim.x !== x || active.station.aim.y !== y) mixer?.turn();
  }
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" && drag === e.pointerId) {
      aim((e.clientX - lastX) * 0.006, (e.clientY - lastY) * 0.006);
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  window.addEventListener("blur", release);
  // Before a tick: pass on what this player is doing with their gun.
  function control(dt: number, dx: number, dy: number) {
    sync();
    aim(dx * dt * 1.6, dy * dt * 1.6);
    const held = trigger || keys.has(" ");
    if (mine() && held !== me.controls.trigger) send({ do: "trigger", held });
  }
  // How this player's gun was after the last tick, to hear what has changed.
  let last = { reloads: [] as number[], hot: false, firing: false };
  function remember(w?: Weapon, firing = false) {
    last = { reloads: w?.cans.map((c) => c.reload) ?? [], hot: !!w?.overheated, firing };
  }
  function listen(w: Weapon) {
    const firing = me.controls.trigger, { reloads, hot } = last;
    w.cans.forEach((c, i) => {
      const before = reloads[i], pan = w.paired ? i ? 0.28 : -0.28 : 0;
      if (!before && c.reload) mixer?.hit(245, 0.14, 0.25, false, 0, pan);
      if (before > 0.45 && c.reload <= 0.45) mixer?.hit(680, 0.34, 0.34, true, 0, pan);
      if (before && !c.reload) mixer?.hit(174, 0.16, 0.19, false, 0, pan);
    });
    if (!hot && w.overheated) mixer?.hit(3200, 0.23, 1.9, true);
    if (hot && !w.overheated) mixer?.hit(780, 0.06, 0.15);
    if (firing && !last.firing && !w.rounds && !w.reload) mixer?.hit(960, 0.085, 0.09);
    remember(w, firing);
  }
  function fired({ gun, barrel }: WorldEvent & { is: "fired" }) {
    const { twin, aa, paired } = stations[gun].weapon;
    mixer?.shot(twin || !!aa || paired, barrel % 2);
    if (aa === "flak") mixer?.hit(68, .32, .43);
  }
  // After a tick: show where everything has got to.
  function step(dt: number) {
    sync();
    for (const b of bursts) if (b.cloud.visible) {
      b.age+=dt;
      b.cloud.visible=b.age<.76;
      b.cloud.scale.setScalar(.65+3.4*(1-Math.exp(-6*b.age)));
      b.smoke.color.setHex(b.age<.09 ? 0xffdd74 : 0x353338);
      b.smoke.opacity=Math.max(0,1-b.age/.76);
    }
    for (const draw of tracers) draw();
    const active = mine();
    if (active) listen(active.weapon);
    for (const s of stations) {
      const w = s.weapon;
      // One in a building stays put on the ground while the vehicle moves. One that this
      // player carries is shown where it would go if they set it down now.
      if (s.station.emplaced) {
        const going = s.station === battery.carried(me) && walker.afoot ? ground?.stand(ground.emplace(walker.p, walker.footing.storey, walker.lift, facing())) : undefined;
        const { x, y, z, yaw } = going ?? s.site;
        s.root.position.set(x, y, z);
        s.root.rotation.y = yaw;
        s.root.userData.going = !!going;
      }
      s.aim.rotation.copy(s.station.aim);
      s.flashes.forEach(
        (f, i) =>
          (f.visible = i === w.barrel && w.cooldown > (w.aa==="flak" ? .4 : w.aa ? .01 : w.twin ? 0.04 : w.paired ? 0.02 : 0.07)),
      );
      s.gun.position.z = s.station.slide;
      s.feeds.forEach((feed, i) => {
        feed.position.y = -0.45 * Math.sin((Math.PI * w.cans[i].reload) / reloadSeconds);
      });
    }
  }
  function render(camera: T.Camera, busy: boolean) {
    for (const s of stations)
      s.root.visible = s.root.userData.going || battery.fitted(s.station) && (s.station.emplaced || levels[Math.floor(s.site.deck)].visible);
    const station = nearby(), active = mine();
    enter.hidden = !!active || busy || !station;
    const carrying = !active && walker.afoot && battery.carried(me);
    haul.hidden = !!active || busy || !carrying && !battery.loose(walker);
    if (!haul.hidden) haul.textContent = carrying ? "L · Set the gun down here" : "L · Carry this gun";
    if (station)
      enter.textContent = station.weapon.aa==="quad" ? "E · Quad AA machine gun" :
        station.weapon.aa==="flak" ? "E · Twin flak cannon" : station.weapon.twin
        ? "E · Enter twin turret"
        : station.weapon.paired ? "E · Use double MG"
        : station.station.emplaced ? "E · Use mounted MG"
        : "E · Use rail MG";
    const relieved = station && battery.manned(station.station);
    if (relieved) enter.textContent += " · Relieve " + relieved.name;
    if (!active) return;
    active.aim.getWorldPosition(camera.position);
    active.aim.getWorldQuaternion(camera.quaternion);
    const w = active.weapon;
    if (w.paired) labelReload(w);
    element("kills").textContent = status();
    meter.value = w.twin || w.aa
      ? w.heat
      : w.paired ? (50 * w.rounds) / capacity
      : w.reload
        ? 100 * (1 - w.reload / reloadSeconds)
        : (100 * w.rounds) / capacity;
    meter.style.accentColor =
      w.heat > 75 || w.overheated || (!w.twin && w.cans.some((c) => !c.rounds))
        ? "#ff704e"
        : "#ffc557";
    element("readout").textContent = w.twin || w.aa
      ? (w.overheated ? "OVERHEATED" : w.aa==="flak" ? "TWIN FLAK · HEAT" : w.aa ? "QUAD AA · HEAT" : "TWIN MG · HEAT") +
        " " +
        Math.ceil(w.heat) +
        "%"
      : w.paired
        ? w.cans.map((c, i) => (i ? "RIGHT " : "LEFT ") + (c.reload ? "Loading " + c.reload.toFixed(1) + "s" : c.rounds || "EMPTY")).join(" · ")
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
    shift,
    leave,
    aim,
    control,
    fired,
    detonate,
    step,
    render,
    get active() {
      return mine();
    },
  };
}
