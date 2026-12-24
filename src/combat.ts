import { clearFlight } from "./birds.ts";
import { nearestTarget, clearRange } from "./autoAim.ts";
import * as T from "three";
import { touchLayout } from "./touch.ts";
import { mixer } from "./audio.ts";
import { roadHeight } from "./exterior.ts";
import { elevation, rise, ridgeRise } from "./model.ts";
import { open, type Structure, type Walker } from "./ship.ts";
import type { Arms, Controls, Send } from "./commands.ts";
import { eyes } from "./stance.ts";
import type { Player } from "./player.ts";
import { Loadout, type Ammo, type Handheld, type Source } from "./weapons.ts";
import type { horde } from "./horde.ts";
import type { mounts } from "./mounts.ts";

const floors = [0, rise, 2 * rise, 2 * rise + ridgeRise];
const radius = 4;
const weapons: readonly (Handheld | undefined)[] = [undefined, "shotgun", "rifle"];
const pellets = 20, pelletSpread = .036;
const shoveReach = 2 / 1.8; // Two metres, in road units.

export function combat(scene: T.Scene, structure: Structure, me: Player, walker: Walker, send: Send, camera: T.Camera, canvas: HTMLCanvasElement,
  guns: ReturnType<typeof mounts>, targets: ReturnType<typeof horde>,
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
  // `free` is whether the player's hands are free for the weapon they carry.
  function source(free = walking()): Source | undefined {
    const station = guns.active;
    if (station?.weapon.aa) return;
    if (station) return station.weapon.twin ? station.site.x < 0 ? "port" : "starboard" : "rail";
    if (free) return me.loadout.drawn;
  }
  // The same, judged by the world rather than by what is on this screen.
  const ready = () => me.controls.attention === "ship" && !me.struggle.active && walker.vehicle.seats.seat(me.id) !== "driver";
  function handheld(from = source()) {
    return from === "shotgun" || from === "rifle" ? from : undefined;
  }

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
  const origin = new T.Vector3(), aim = new T.Quaternion();
  const forward = new T.Vector3(0,0,-1);
  const turned = new T.Euler(0,0,0,"YXZ");
  function sight(look = me.controls.look) {
    if (guns.active) return guns.sightline(origin,aim);
    aim.setFromEuler(turned.set(look.pitch,look.yaw,0));
    if (!look.auto) {
      origin.copy(eyes(walker,me.id) as T.Vector3);
      return;
    }
    origin.set(walker.p.x,elevation(walker.height)+walker.lift+.75,walker.p.z);
    let target = nearestTarget(origin,walker,targets.voices);
    if (walker.exposed) for (const raider of targets.raiders) if (raider.hp && origin.distanceTo(raider.p)<(target ? origin.distanceTo(target) : 32)
        && clearFlight(origin,raider.p) && clearRange(origin,raider.p,walker)>=origin.distanceTo(raider.p))
      target = raider.p;
    if (target) {
      const delta = direction.subVectors(target,origin);
      view.actor.rotation.y = Math.atan2(-delta.x,-delta.z);
      aim.setFromUnitVectors(forward,delta.normalize());
    }
    return target;
  }

  const shell = new T.Mesh(new T.IcosahedronGeometry(.11),new T.MeshBasicMaterial({color:0xffb835}));
  const bloom = new T.Mesh(new T.IcosahedronGeometry(1,1),
    new T.MeshBasicMaterial({color:0xff792d,transparent:true,depthWrite:false}));
  // Two rapid magazines can still be airborne after a reload.
  const rounds = Array.from({length:16}, () => {
    const body = shell.clone(), blast = bloom.clone();
    blast.material = bloom.material.clone();
    body.visible = blast.visible = false;
    scene.add(body,blast);
    return {body,blast,velocity:new T.Vector3(),age:0};
  });
  const direction = new T.Vector3(), end = new T.Vector3();
  // Fire one ray from the sight, turned aside by a small slope.
  function bullet(x: number, y: number, range: number) {
    direction.set(x,y,-1).applyQuaternion(aim).normalize();
    end.copy(origin).addScaledVector(direction,range);
    if (me.controls.look.auto) {
      const limit = clearRange(origin,end,walker);
      end.copy(origin).addScaledVector(direction,limit);
    } else if (walker.afoot && walker.ground) end.copy(origin).addScaledVector(direction,walker.ground.sight(origin,end));
    targets.hit(origin,end);
  }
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
  // Holding the trigger keeps the rifle firing. A turret fires in its own step.
  function trigger(held: boolean) {
    const { controls } = me;
    if (!held || guns.active) {
      controls.trigger = held;
      return;
    }
    const weapon = handheld(source(ready()));
    controls.trigger = weapon === "rifle";
    if (weapon) discharge(weapon);
  }
  function discharge(weapon: Handheld) {
    if (!me.loadout.shoot(weapon)) return;
    sight();
    targets.gunshot(origin);
    if (weapon === "rifle") {
      mixer?.hit(1750,.5,.1,true,0,0,.001);
      mixer?.hit(4200,.3,.045,true,0,0,.001);
      mixer?.hit(150,.34,.13,false,0,0,.002);
      const angle = Math.random()*2*Math.PI, spread = .01*Math.sqrt(Math.random());
      bullet(Math.cos(angle)*spread,Math.sin(angle)*spread,60);
      return;
    }
    mixer?.hit(95,.55,.36);
    mixer?.hit(950,.45,.24,true);
    mixer?.hit(470,.16,.13,true,.38);
    for (let i=0; i<pellets; i++) {
      const angle = i * 2.4, spread = pelletSpread * Math.sqrt(i);
      bullet(Math.cos(angle)*spread,Math.sin(angle)*spread,32);
    }
    direction.copy(forward).applyQuaternion(aim);
    // The blast does not carry through walls and closed doors.
    targets.shove(origin,direction,shoveReach,p => clearRange(origin,p,walker) >= origin.distanceTo(p));
  }
  function throwGrenade() {
    if (!source()) return;
    face();
    send({ do: "launch" });
  }
  function launch() {
    const from = source(ready());
    const round = rounds.find(r => !r.body.visible && !r.blast.visible);
    if (!from || !round || !me.loadout.launch(from)) return;
    round.age = 0;
    round.body.visible = true;
    const target = sight();
    round.body.position.copy(origin);
    if (target) {
      const time = Math.max(.1,origin.distanceTo(target)/14);
      round.velocity.subVectors(target,origin).divideScalar(time);
      round.velocity.y += 6*time;
    } else {
      round.velocity.copy(forward).applyQuaternion(aim).multiplyScalar(from === "rifle" ? 24 : 33);
      round.velocity.y += from === "rifle" ? 2 : 1;
    }
    mixer?.hit(165,.24,.18);
    targets.gunshot(origin);
  }
  function reload() {
    const from = source(ready());
    guns.active?.weapon.replaceCan();
    if (from) me.loadout.reload(from);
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

  function step(dt: number, scroll: number) {
    if (!guns.active) face();
    const from = source(ready());
    if ((!guns.active || guns.active.weapon.aa) && alternate) select(false);
    me.loadout.step(dt, from);
    if (!guns.active) {
      if (from !== "rifle") me.controls.trigger = false;
      if (me.controls.trigger) discharge("rifle");
    }
    for (const r of rounds) {
      const {body,blast,velocity} = r;
      if (blast.visible) {
        r.age += dt;
        blast.scale.setScalar(radius * Math.min(1,r.age * 6));
        blast.material.opacity = Math.max(0,.78 - r.age * 2);
        blast.visible = r.age < .39;
      } else if (body.visible) {
        const p = body.position, oldY = p.y;
        direction.copy(p);
        r.age += dt;
        velocity.y -= 12 * dt;
        p.addScaledVector(velocity,dt);
        if (p.y < 0) p.z += scroll;
        // Land against the walls of buildings, but fly in through their windows.
        const { ground } = walker, flown = p.distanceTo(direction);
        const landed = p.y <= roadHeight || !!ground && walker.afoot && ground.sight(direction,p) < flown - 1e-6 || floors.some((y,d) =>
          oldY >= y && p.y <= y && open(d, Math.round(p.x), Math.round(p.z), structure.plan));
        if (!landed && r.age < 3 && !targets.voices.some(a =>
          !a.delay && a.centers.some(c => c.distanceToSquared(p) < .24))) continue;
        body.visible = false;
        blast.visible = true;
        blast.position.copy(p);
        blast.scale.setScalar(.1);
        blast.material.opacity = .8;
        r.age = 0;
        targets.blast(p,radius);
        targets.gunshot(p);
        mixer?.hit(62,.65,.65);
        mixer?.hit(340,.5,.46,true);
      }
    }
  }

  function render() {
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
        const target = sight(look);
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
      el("personalKills").textContent = targets.status;
    } else if (from !== "shotgun" && from !== "rifle") {
      const supply = from === "rail" ? "Pack ∞" : ammo[from]+"/5 · Reloads ∞";
      const state = loading || (from === "rail" ? (kit.cooldown ? kit.cooldown.toFixed(1)+"s" : "") : ammo[from] ? "Semi-auto" : "Reload");
      el("grenades").textContent = "Grenades · "+supply+(state ? " · "+state : "");
    }
  }
  return { step, render, shoot, launch: throwGrenade, reload: askReload, toggleWeapon,
    // What the world does with this player's commands.
    arms: { train: guns.train, trigger, launch, reload } satisfies Arms,
    objects: [gun, marker, ...rounds.flatMap(({body,blast}) => [body,blast])],
    get armed() { return !!handheld(); },
    save: () => ({...me.loadout.ammo}),
    restore(ammo?: Ammo) {
      me.controls.trigger = false;
      me.loadout = new Loadout();
      if (ammo) me.loadout.ammo = {...ammo};
      for (const r of rounds) r.body.visible = r.blast.visible = false;
      select(false);
    },
  };
}
