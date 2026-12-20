import * as T from "three";
import { mixer } from "./audio.ts";
import { roadHeight } from "./exterior.ts";
import { rise, ridgeRise } from "./model.ts";
import { open } from "./ship.ts";
import { Loadout, type Ammo, type Launcher } from "./weapons.ts";
import type { horde } from "./horde.ts";
import type { mounts } from "./mounts.ts";

const floors = [0, rise, 2 * rise, 2 * rise + ridgeRise];
const radius = 4;

export function combat(scene: T.Scene, camera: T.Camera, canvas: HTMLCanvasElement,
  guns: ReturnType<typeof mounts>, targets: ReturnType<typeof horde>,
  walking: () => boolean, mouseReady: () => boolean) {
  const el = (id: string) => document.getElementById(id)!;
  let kit = new Loadout();
  let alternate = false;
  let armed = false;
  const holster = el("holster");
  function toggleWeapon() {
    if (walking() && !guns.active) armed = !armed;
  }
  holster.onclick = toggleWeapon;
  // Group trackpad momentum events into a single switch.
  let lastScroll = -Infinity;
  canvas.addEventListener("wheel", e => {
    if (!walking() || guns.active || e.ctrlKey || e.metaKey || !e.deltaY) return;
    e.preventDefault();
    if (e.timeStamp - lastScroll > 160) toggleWeapon();
    lastScroll = e.timeStamp;
  }, { passive: false });
  const hands = el("hands"), mode = el("mode"), fire = el("fire");
  function source(): Launcher | undefined {
    const station = guns.active;
    if (station) return station.weapon.twin ? station.site.x < 0 ? "port" : "starboard" : "rail";
    if (armed && walking()) return "hand";
  }

  // Keep the pump and sight in camera space as the player looks around.
  const gun = new T.Group();
  scene.add(camera);
  camera.add(gun);
  function part(color: number, w: number, h: number, d: number, y: number, z: number) {
    const mesh = new T.Mesh(new T.BoxGeometry(w,h,d), new T.MeshStandardMaterial({color}));
    mesh.position.set(0,y,z);
    gun.add(mesh);
    return mesh;
  }
  part(0x7c442a, .085,.11,.25,-.03,-.15);
  part(0x344450,.08,.09,.19,0,-.34);
  part(0x58676a,.041,.04,.38,.024,-.61);
  part(0x243038,.035,.035,.32,-.02,-.57);
  part(0xffb435,.012,.014,.015,.05,-.78);
  const pump = part(0x995533,.066,.055,.17,-.021,-.57);
  const flash = new T.Mesh(new T.OctahedronGeometry(.075),new T.MeshBasicMaterial({color:0xffcd65}));
  flash.position.set(0,.025,-.84);
  gun.add(flash);
  gun.rotation.y = .17;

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
  function shoot() {
    if (source() !== "hand" || !kit.shoot()) return;
    mixer?.hit(95,.55,.36);
    mixer?.hit(950,.45,.24,true);
    mixer?.hit(470,.16,.13,true,.38);
    targets.gunshot();
    for (let i=0; i<10; i++) {
      const angle = i * 2.4, spread = .018 * Math.sqrt(i);
      direction.set(Math.cos(angle)*spread,Math.sin(angle)*spread,-1).applyQuaternion(camera.quaternion);
      targets.hit(camera.position,end.copy(camera.position).addScaledVector(direction,32));
    }
  }
  function launch() {
    const from = source();
    const round = rounds.find(r => !r.body.visible && !r.blast.visible);
    if (!from || !round || !kit.launch(from)) return;
    round.age = 0;
    round.body.visible = true;
    round.body.position.copy(camera.position);
    camera.getWorldDirection(round.velocity).multiplyScalar(from === "hand" ? 14 : 33);
    round.velocity.y += from === "hand" ? 4 : 1;
    mixer?.hit(165,.24,.18);
    targets.gunshot();
  }
  function reload() {
    const from = source();
    if (from) kit.reload(from);
  }
  canvas.addEventListener("mousedown", e => {
    if (!source() || (!guns.active && !mouseReady())) return;
    if (e.button === 2) launch();
    if (e.button === 0) shoot();
  });
  canvas.addEventListener("contextmenu", e => { if (source()) e.preventDefault(); });
  el("shoot").onclick = shoot;
  el("throw").onclick = launch;
  el("shells").onclick = reload;
  el("reload").addEventListener("click", reload);
  function select(value: boolean) {
    alternate = value;
    guns.setAlternate(value);
    mode.setAttribute("aria-pressed", String(value));
    mode.textContent = value ? "Switch to MG" : "Switch to grenades";
    fire.textContent = value ? "Launch" : "Fire";
  }
  mode.onclick = () => select(!alternate);
  fire.addEventListener("pointerdown", () => { if (alternate) launch(); });

  function step(dt: number, scroll: number) {
    const from = source();
    if (!guns.active && alternate) select(false);
    kit.step(dt, from);
    for (const r of rounds) {
      const {body,blast,velocity} = r;
      if (blast.visible) {
        r.age += dt;
        blast.scale.setScalar(radius * Math.min(1,r.age * 6));
        blast.material.opacity = Math.max(0,.78 - r.age * 2);
        blast.visible = r.age < .39;
      } else if (body.visible) {
        const p = body.position, oldY = p.y;
        r.age += dt;
        velocity.y -= 12 * dt;
        p.addScaledVector(velocity,dt);
        if (p.y < 0) p.z += scroll;
        const landed = p.y <= roadHeight || floors.some((y,d) =>
          oldY >= y && p.y <= y && open(d, Math.round(p.x), Math.round(p.z)));
        if (!landed && r.age < 3 && !targets.voices.some(a =>
          !a.delay && a.centers.some(c => c.distanceToSquared(p) < .24))) continue;
        body.visible = false;
        blast.visible = true;
        blast.position.copy(p);
        blast.scale.setScalar(.1);
        blast.material.opacity = .8;
        r.age = 0;
        targets.blast(p,radius);
        targets.gunshot();
        mixer?.hit(62,.65,.65);
        mixer?.hit(340,.5,.46,true);
      }
    }
  }

  function render() {
    const from = source(), ammo = kit.ammo;
    gun.visible = from === "hand";
    hands.hidden = !!guns.active || !walking();
    const label = armed ? "Holster" : "Draw shotgun";
    if (holster.textContent !== label) holster.textContent = label;
    document.body.classList.toggle("armed",gun.visible);
    if (!from) return;
    const loading = kit.loading ? "Loading " + kit.loading.toFixed(1) + "s" : "";
    if (from === "hand") {
      gun.position.set(.15,-.17 - kit.loading*.05,Math.max(0,kit.pump-.6)*.42);
      flash.visible = kit.pump > .68;
      pump.position.z = -.57 + .09*Math.sin(Math.PI*kit.pump/.75);
      el("shells").textContent = loading || "Reload · " + ammo.shells + "/6";
      el("throw").textContent = "Throw · ∞";
      el("personalKills").textContent = targets.status;
    } else {
      const supply = from === "rail" ? "Pack ∞" : ammo[from]+"/5 · Reloads ∞";
      const state = loading || (from === "rail" ? (kit.cooldown ? kit.cooldown.toFixed(1)+"s" : "") : ammo[from] ? "Semi-auto" : "Reload");
      el("grenades").textContent = "Grenades · "+supply+(state ? " · "+state : "");
    }
  }
  return { step, render, shoot, launch, reload, toggleWeapon,
    save: () => ({...kit.ammo}),
    restore(ammo?: Ammo) {
      armed = false;
      kit = new Loadout();
      if (ammo) kit.ammo = {...ammo};
      for (const r of rounds) r.body.visible = r.blast.visible = false;
      select(false);
    },
  };
}
