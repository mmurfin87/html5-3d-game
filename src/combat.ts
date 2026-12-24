import * as T from "three";
import { handheld as inHand, most, type Arsenal } from "./arsenal.ts";
import { touchLayout } from "./touch.ts";
import { mixer } from "./audio.ts";
import type { Controls, Send } from "./commands.ts";
import type { WorldEvent } from "./events.ts";
import type { mounts } from "./mounts.ts";
import type { Player } from "./player.ts";
import type { Walker } from "./ship.ts";
import type { Ammo, Handheld } from "./weapons.ts";

const radius = 4;
const weapons: readonly (Handheld | undefined)[] = [undefined, "shotgun", "rifle"];
export function combat(scene: T.Scene, me: Player, walker: Walker, send: Send, camera: T.Camera, canvas: HTMLCanvasElement,
  guns: ReturnType<typeof mounts>, arsenal: Arsenal, status: () => string,
  walking: () => boolean, mouseReady: () => boolean,
  // Where the player is looking. From above, their weapon aims itself and turns the body.
  view: { look: () => Controls["look"]; actor: T.Group }) {
  const el = (id: string) => document.getElementById(id)!;
  let alternate = false;
  const holster = el("holster");
  const next = (by: number) => weapons[(weapons.indexOf(me.loadout.drawn) + by + weapons.length) % weapons.length];
  function toggleWeapon(by = 1) {
    if (!walking() || guns.active) return;
    send({ do: "draw", weapon: next(by) });
  }
  holster.onclick = () => toggleWeapon();
  // Group trackpad momentum events into a single switch.
  let lastScroll = -Infinity;
  canvas.addEventListener("wheel", e => {
    if (!walking() || guns.active || e.ctrlKey || e.metaKey || !e.deltaY) return;
    e.preventDefault();
    if (e.timeStamp - lastScroll > 160) toggleWeapon(Math.sign(e.deltaY));
    lastScroll = e.timeStamp;
  }, { passive: false });
  const hands = el("hands"), mode = el("mode"), fire = el("fire");
  // What the player would use, judged by what is on this screen.
  const source = () => arsenal.source(me, walking());
  const handheld = () => inHand(source());

  // Keep the weapon and its sight in camera space as the player looks around.
  const gun = new T.Group();
  scene.add(camera);
  camera.add(gun);
  const models = { shotgun: new T.Group(), rifle: new T.Group() };
  gun.add(models.shotgun, models.rifle);
  function part(model: T.Group, color: number, w: number, h: number, d: number, y: number, z: number, tilt = 0) {
    const mesh = new T.Mesh(new T.BoxGeometry(w,h,d), new T.MeshStandardMaterial({color}));
    mesh.position.set(0,y,z);
    mesh.rotation.x = tilt;
    model.add(mesh);
    return mesh;
  }
  const { shotgun, rifle } = models;
  part(shotgun, 0x7c442a, .085,.11,.25,-.03,-.15);
  part(shotgun, 0x344450,.08,.09,.19,0,-.34);
  part(shotgun, 0x58676a,.041,.04,.38,.024,-.61);
  part(shotgun, 0x243038,.035,.035,.32,-.02,-.57);
  part(shotgun, 0xffb435,.012,.014,.015,.05,-.78);
  const pump = part(shotgun, 0x995533,.066,.055,.17,-.021,-.57);

  part(rifle, 0x23282b,.05,.1,.2,-.02,-.12); // Stock
  part(rifle, 0x30373b,.055,.075,.22,0,-.32); // Receiver
  part(rifle, 0x23282b,.04,.1,.045,-.08,-.25,.35); // Grip
  for (const z of [-.25,-.37]) part(rifle, 0x30373b,.018,.04,.025,.052,z);
  part(rifle, 0x30373b,.022,.016,.16,.076,-.31); // Carrying handle
  part(rifle, 0x23282b,.062,.06,.22,.008,-.54); // Handguard
  part(rifle, 0x596368,.02,.02,.2,.012,-.74); // Barrel
  part(rifle, 0x30373b,.014,.055,.02,.045,-.67); // Front sight
  part(rifle, 0x596368,.042,.042,.26,-.046,-.57); // Grenade launcher
  const magazine = part(rifle, 0x596368,.032,.15,.06,-.105,-.35,-.18);

  const flash = new T.Mesh(new T.OctahedronGeometry(.075),new T.MeshBasicMaterial({color:0xffcd65}));
  flash.position.set(0,.025,-.84);
  gun.add(flash);
  gun.rotation.y = .17;

  const marker = new T.Mesh(new T.RingGeometry(.27,.31,32),
    new T.MeshBasicMaterial({color:0xffb32c,depthTest:false,depthWrite:false,transparent:true}));
  marker.renderOrder = 100;
  marker.visible = false;
  scene.add(marker);
  const shell = new T.Mesh(new T.IcosahedronGeometry(.11),new T.MeshBasicMaterial({color:0xffb835}));
  const bloom = new T.Mesh(new T.IcosahedronGeometry(1,1),
    new T.MeshBasicMaterial({color:0xff792d,transparent:true,depthWrite:false}));
  // Grenades and their blasts.
  const balls = Array.from({length:4*most}, () => {
    const body = shell.clone(), blast = bloom.clone();
    blast.material = bloom.material.clone();
    body.visible = blast.visible = false;
    scene.add(body,blast);
    return {body,blast};
  });
  // Tell the world where the player is looking, before anything that needs it.
  function face() {
    const look = view.look(), last = me.controls.look;
    if (!guns.active && (look.yaw !== last.yaw || look.pitch !== last.pitch || look.auto !== last.auto))
      send({ do: "aim", ...look });
  }
  function shoot() {
    if (!handheld()) return;
    face();
    send({ do: "trigger", held: true });
  }
  // The gun mounts let go of their own triggers.
  function release() { if (me.controls.trigger && !guns.active) send({ do: "trigger", held: false }); }
  function heard({ weapon }: WorldEvent & { is: "shot" }) {
    if (weapon === "grenade") mixer?.hit(165,.24,.18);
    else if (weapon === "rifle") {
      mixer?.hit(1750,.5,.1,true,0,0,.001);
      mixer?.hit(4200,.3,.045,true,0,0,.001);
      mixer?.hit(150,.34,.13,false,0,0,.002);
    } else {
      mixer?.hit(95,.55,.36);
      mixer?.hit(950,.45,.24,true);
      mixer?.hit(470,.16,.13,true,.38);
    }
  }
  function exploded() {
    mixer?.hit(62,.65,.65);
    mixer?.hit(340,.5,.46,true);
  }
  function throwGrenade() {
    if (!source()) return;
    face();
    send({ do: "launch" });
  }
  const askReload = () => { if (guns.active || source()) send({ do: "reload" }); };
  canvas.addEventListener("mousedown", e => {
    if (!source() || (!guns.active && !mouseReady())) return;
    if (e.button === 2) throwGrenade();
    if (e.button === 0) shoot();
  });
  // An aimed shot should not also operate a console behind the target.
  canvas.addEventListener("click", e => {
    if (handheld() && view.look().auto) e.stopImmediatePropagation();
  },true);
  canvas.addEventListener("contextmenu", e => { if (source()) e.preventDefault(); });
  // Fire on the press. A click without one comes from the keyboard.
  window.addEventListener("mouseup", e => { if (e.button === 0) release(); });
  window.addEventListener("keyup", e => { if (e.code === "Space") release(); });
  window.addEventListener("blur", release);
  for (const event of ["pointerup","pointercancel","lostpointercapture"]) el("shoot").addEventListener(event, release);
  el("shoot").onpointerdown = e => { if (e.button === 0) shoot(); };
  el("shoot").onclick = e => { if (!e.detail) { shoot(); release(); } };
  el("throw").onclick = throwGrenade;
  el("shells").onclick = askReload;
  function labelMode() {
    const label = touchLayout() ? alternate ? "Use MG" : "Use grenades"
      : alternate ? "Switch to MG" : "Switch to grenades";
    if (mode.textContent !== label) mode.textContent = label;
  }
  function select(value: boolean) {
    alternate = value;
    guns.setAlternate(value);
    mode.setAttribute("aria-pressed", String(value));
    labelMode();
    fire.textContent = value ? "Launch" : "Fire";
  }
  mode.onclick = () => select(!alternate);
  fire.addEventListener("pointerdown", () => { if (alternate) throwGrenade(); });

  // Before a tick: pass on which way this player is facing.
  function control() {
    face();
    if ((!guns.active || guns.active.weapon.aa) && alternate) select(false);
  }
  function drawRounds() {
    for (const [i,{body,blast}] of balls.entries()) {
      const r = arsenal.rounds[i];
      body.visible = !!r && !r.spent;
      blast.visible = !!r?.spent;
      if (!r) continue;
      body.position.copy(r.p);
      blast.position.copy(r.p);
      blast.scale.setScalar(r.age ? radius * Math.min(1,r.age * 6) : .1);
      blast.material.opacity = r.age ? Math.max(0,.78 - r.age * 2) : .8;
    }
  }

  function render() {
    drawRounds();
    const from = source(), kit = me.loadout, { ammo, drawn } = kit;
    const held = handheld();
    gun.visible = !!held;
    marker.visible = false;
    const look = view.look(), top = gun.visible && look.auto;
    document.body.classList.toggle("autoAim",!!top);
    hands.hidden = !!guns.active || !walking();
    // The button names what it switches to.
    const label = !drawn ? touchLayout() ? "Draw" : "Draw shotgun" : next(1) ? touchLayout() ? "M16" : "Switch to M16" : "Holster";
    const action = touchLayout() ? "Fire" : drawn === "rifle" ? "M16" : "Shotgun";
    if (el("shoot").textContent !== action) el("shoot").textContent = action;
    labelMode();
    if (holster.textContent !== label) holster.textContent = label;
    document.body.classList.toggle("armed",gun.visible);
    if (!from) return;
    const loading = kit.loading ? "Loading " + kit.loading.toFixed(1) + "s" : "";
    if (held) {
      shotgun.visible = held === "shotgun";
      rifle.visible = held === "rifle";
      if (top) {
        const { origin, aim, target } = arsenal.sight({ player: me, walker }, look);
        if (target) view.actor.rotation.y = Math.atan2(origin.x-target.x,origin.z-target.z);
        if (gun.parent !== scene) scene.add(gun);
        gun.position.copy(origin);
        gun.quaternion.copy(aim);
        if (target) {
          marker.visible = true;
          marker.position.copy(target);
          marker.quaternion.copy(camera.quaternion);
        }
      } else {
        if (gun.parent !== camera) camera.add(gun);
        gun.rotation.set(0,.17,0);
        gun.position.set(.15,-.17 - kit.loading*.05,rifle.visible ? kit.bolt*.25 : Math.max(0,kit.pump-.6)*.42);
      }
      flash.visible = rifle.visible ? kit.bolt > .045 : kit.pump > .68;
      magazine.visible = !kit.loading;
      pump.position.z = -.57 + .09*Math.sin(Math.PI*kit.pump/.75);
      el("shells").textContent = loading || "Reload · " + (rifle.visible ? ammo.rifle + "/30" : ammo.shells + "/6");
      el("throw").hidden = !rifle.visible;
      el("throw").textContent = "Grenade · ∞";
      el("personalKills").textContent = status();
    } else if (from !== "shotgun" && from !== "rifle") {
      const supply = from === "rail" ? "Pack ∞" : ammo[from]+"/5 · Reloads ∞";
      const state = loading || (from === "rail" ? (kit.cooldown ? kit.cooldown.toFixed(1)+"s" : "") : ammo[from] ? "Semi-auto" : "Reload");
      el("grenades").textContent = "Grenades · "+supply+(state ? " · "+state : "");
    }
  }
  return { control, render, heard, exploded, shoot, launch: throwGrenade, reload: askReload, toggleWeapon,
    objects: [gun, marker, ...balls.flatMap(({body,blast}) => [body,blast])],
    get armed() { return !!handheld(); },
    save: () => ({...me.loadout.ammo}),
    restore(ammo?: Ammo) {
      arsenal.restore(me, ammo);
      select(false);
    },
  };
}
