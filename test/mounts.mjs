import { initialAmmo } from "../src/weapons.ts";
import { solar } from "../src/solar.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { deck, rise } from "../src/model.ts";
import * as T from "three";
import { combat, mounts } from "./support/staged.mjs";
import { truckGuns, withinReach } from "../src/gunSites.ts";
import { Walker, open, switchback, Structure, homeship } from "../src/ship.ts";
import { stepDoors } from "./support/walk.mjs";
import { Vehicle } from "../src/vehicle.ts";
import { World } from "../src/world.ts";
import { hands } from "./support/hands.mjs";

const structure = new Structure(homeship());

const access = [
  ...[-1, 1].flatMap((side) => [
    { deck: 0, x: side * 5, z: -5 },
    { deck: 0, x: side * 5, z: 5 },
    { deck: 1, x: side * 4, z: -7 },
  ]),
  { deck: 0, x: 4, z: -10 },
  switchback[1],
  { deck: 3, x: 0, z: 2 },
  { deck: 3, x: 0, z: -7 },
];

test("Each station has a unique walkable access point on its deck", () => {
  assert.equal(truckGuns.length, access.length);
  for (const p of access) {
    assert.ok(open(p.deck, p.x, p.z, structure.plan));
    assert.equal(truckGuns.filter((site) => withinReach(p, site)).length, 1);
  }
  for (const site of truckGuns) {
    assert.equal(access.filter((p) => withinReach(p, site)).length, 1);
    assert.ok(!withinReach({ ...site, deck: site.deck + 1 }, site));
  }
});

function fixture(targets) {
  const canvas = new EventTarget();
  const elements = {};
  globalThis.document = Object.assign(new EventTarget(), {
    getElementById: id => elements[id] ??= Object.assign(new EventTarget(), {
      style: {}, setAttribute() {}, setPointerCapture() {},
    }),
    body: { classList: { add() {}, remove() {}, toggle() {} } },
  });
  globalThis.window = new EventTarget();
  const vehicle = new T.Group(),
    camera = new T.PerspectiveCamera(68, 1.6, 0.06, 260);
  const walker = new Walker({ ...access[0] }, new Vehicle(structure)),
    keys = new Set();
  const { me, send, arms } = hands(walker);
  const guns = mounts(
    vehicle,
    Array.from({ length: 4 }, () => new T.Group()),
    walker,
    me,
    send,
    canvas,
    keys,
    targets,
  );
  arms.train = (yaw, pitch) => guns.battery.held(me)?.train(yaw, pitch);
  const look = { yaw: 0, pitch: 0, auto: false }, actor = new T.Group();
  // Hand weapons, for the player at the guns or someone else.
  function kit(targets, { walking = () => true, scene = new T.Scene(), person = { me, send, arms }, on = canvas } = {}) {
    const made = combat(scene, person.me, walker, person.send, camera, on, guns, targets, walking, () => true,
      { actor, look: () => look });
    Object.assign(person.arms, made.arms);
    return made;
  }
  return { vehicle, camera, walker, keys, guns, canvas, kit, look, actor, me };
}

test("Both turret hatches are clear through the wall and rear glass, with solid frames", () => {
  const { vehicle } = fixture();
  vehicle.add(deck(1, structure.plan));
  vehicle.updateMatrixWorld(true);
  for (const side of [-1, 1]) {
    function blocked(z, height) {
      const ray = new T.Raycaster(
        new T.Vector3(side * 4, rise + height, -7 + z),
        new T.Vector3(side, 0, 0),
        0,
        0.96,
      );
      return ray.intersectObject(vehicle).length > 0;
    }
    for (const z of [-0.2, 0, 0.2])
      for (const h of [0.65, 0.91, 1.17]) assert.equal(blocked(z, h), false);
    assert.ok(blocked(0.43, 0.91));
    assert.ok(blocked(0, 1.55));
    assert.ok(blocked(1, 0.91));
  }
});

test("Conventional shots converge on the sight and quad tracers stay within the spread cone", () => {
  const { vehicle, camera, walker, keys, guns } = fixture();
  for (const p of access) {
    Object.assign(walker.p, p);
    assert.ok(guns.use());
    assert.equal(guns.active.weapon.twin, p.deck === 1);
    guns.step(0.2, 1, -1);
    guns.render(camera, false);
    camera.updateMatrixWorld();
    for (let barrel = 0; barrel < (guns.active.weapon.twin || guns.active.weapon.paired ? 2 : 1); barrel++) {
      keys.add(" ");
      guns.step(1 / 60, 0, 0);
      keys.clear();
      const shots = vehicle.children.filter(
        (obj) => obj.visible && obj.children.length === 1,
      );
      assert.equal(shots.length, 1);
      const tracer = shots[0].children[0];
      const point = new T.Vector3();
      const error = () => {
        tracer.getWorldPosition(point).project(camera);
        return Math.hypot(point.x, point.y);
      };
      assert.ok(error() > 0.01);
      for (let tick = 1; tick <= 45; tick++) {
        guns.step(1 / 60, 0, 0);
        if (tick >= (guns.active.weapon.aa==="flak" ? 14 : 8)) assert.ok(error() < (guns.active.weapon.aa==="quad" ? .04 : 1e-8));
      }
      guns.step(1, 0, 0);
    }
    guns.leave();
  }
});

test("a gun in another player's hands is left to them", () => {
  const { guns, walker } = fixture(), { seats } = walker.vehicle;
  const patio = truckGuns.findIndex(site => withinReach(access.at(-4), site));
  Object.assign(walker.p, access.at(-4));
  const camera = new T.PerspectiveCamera(), gunner = { name: "Mara", step: () => true };
  assert.ok(seats.take(`gun:${patio}`, "p2"));
  assert.ok(!guns.battery.posts().some(p => p.index === patio));
  guns.battery.crew(patio, gunner);
  assert.equal(seats.occupant(`gun:${patio}`), "p2");
  guns.render(camera, false);
  assert.ok(document.getElementById("mount").hidden);
  assert.ok(!guns.use() && !guns.active);
  // Leaving hands it to crew, and any player can relieve them.
  seats.leave(`gun:${patio}`, "p2");
  guns.battery.crew(patio, gunner);
  assert.equal(seats.occupant(`gun:${patio}`), "Mara");
  assert.ok(guns.use());
  assert.equal(seats.occupant(`gun:${patio}`), "p1");
  guns.battery.relieve(gunner);
  assert.equal(seats.occupant(`gun:${patio}`), "p1");
  guns.leave();
  assert.equal(seats.occupant(`gun:${patio}`), undefined);
});

test("locked gun stops firing on mouse release or pointer lock loss", () => {
  const { guns, canvas, walker } = fixture();
  Object.assign(walker.p, access.find(p => p.deck === 0));
  assert.ok(guns.use());
  document.pointerLockElement = canvas;
  const mouse = type => Object.assign(new Event(type), {
    pointerType: "mouse", button: 0, pointerId: 1,
  });
  const weapon = guns.active.weapon;
  for (const end of ["pointerup", "pointerlockchange"]) {
    const before = weapon.rounds;
    canvas.dispatchEvent(mouse("pointerdown"));
    guns.step(0.2, 0, 0);
    assert.equal(weapon.rounds, before - 1);
    if (end === "pointerup") canvas.dispatchEvent(mouse(end));
    else {
      document.pointerLockElement = null;
      document.dispatchEvent(new Event(end));
    }
    guns.step(0.2, 0, 0);
    assert.equal(weapon.rounds, before - 1);
  }
});

test("both Habitat turrets stay forward of the solar wings throughout their aiming arcs", () => {
  const { guns, walker } = fixture();
  const panels = solar();
  panels.update(1);
  const bowEdge = new T.Box3().setFromObject(panels.root).min.z;
  for (const side of [-1, 1]) {
    Object.assign(walker.p, { deck: 1, x: side * 4, z: 0 });
    assert.ok(!guns.use());
    walker.p.z = -7;
    assert.ok(guns.use());
    const { root, aim, station } = guns.active;
    for (const [input, yaw] of [[-2, -Math.PI / 2], [-0.7, -0.7], [0, 0], [0.7, 0.7], [2, Math.PI / 2]]) {
      for (const pitch of [-0.75, 0, 0.9]) {
        station.aim.set(0, 0, 0);
        aim.rotation.set(0, 0, 0);
        guns.aim(-input, -2 * pitch);
        assert.equal(aim.rotation.y, yaw);
        assert.equal(aim.rotation.x, pitch);
        assert.ok(new T.Box3().setFromObject(root).max.z < bowEdge);
      }
    }
    guns.leave();
  }
});

test("only discharged rounds alert the horde, even when every tracer misses", () => {
  let reports = 0;
  const { guns, keys } = fixture({
    gunshot() { reports++; },
    hit() { return false; },
    status: "",
  });
  guns.use();
  guns.step(.2, 0, 0);
  assert.equal(reports, 0);
  keys.add(" ");
  guns.step(.2, 0, 0);
  guns.step(.001, 0, 0);
  assert.equal(reports, 1);
});

test("Right click and touch Launch spend one grenade without firing the MG", () => {
  const { guns, canvas, walker, camera, kit } = fixture();
  const blasts = [];
  const targets = { voices: [], gunshot() {}, blast(p) { blasts.push(p.clone()); } };
  const arsenal = kit(targets, { walking: () => false });
  const button = id => document.getElementById(id);
  const tick = () => {
    guns.step(1/60, 0, 0);
    arsenal.step(1/60, 0);
  };
  Object.assign(walker.p, access.find(p => p.deck === 0));
  guns.use();
  guns.render(camera, false);
  const before = guns.active.weapon.rounds;
  canvas.dispatchEvent(Object.assign(new Event("mousedown"), {button:2}));
  arsenal.render();
  assert.match(button("grenades").textContent, /Pack ∞/);
  for (let i=0; i<120; i++) tick();
  assert.equal(blasts.length, 1);
  button("mode").onclick();
  const press = () => {
    const event = Object.assign(new Event("pointerdown"), { pointerType:"touch", pointerId:1 });
    button("fire").onpointerdown(event);
    button("fire").dispatchEvent(event);
  };
  press();
  for (let i=0; i<120; i++) tick();
  assert.equal(arsenal.ammo.port, 5);
  assert.equal(guns.active.weapon.rounds, before);
  button("mode").onclick();
  press();
  tick();
  assert.equal(guns.active.weapon.rounds, before-1);
  guns.leave();
  Object.assign(walker.p, {deck:1, x:-4, z:-7});
  guns.use();
  guns.render(camera, false);
  button("mode").onclick();
  press();
  assert.equal(arsenal.ammo.port, 4);
  for (let i=0; i<60; i++) tick();
  assert.equal(arsenal.ammo.port, 4);
  for (let i=0; i<4; i++) press();
  assert.equal(arsenal.ammo.port, 0);
  arsenal.render();
  assert.match(button("grenades").textContent, /Loading/);
  for (let i=0; i<125; i++) tick();
  assert.equal(arsenal.ammo.port, 5);
  assert.equal(arsenal.ammo.starboard, 5);
});

test("weapons and ammo belong to the player carrying them", () => {
  const { walker, kit } = fixture();
  const targets = { voices: [], gunshot() {}, hit() {}, shove() {}, status: "" };
  const world = new World(), people = ["Ann", "Bo"].map(name => hands(walker, world, name));
  const [one, two] = people.map(p => p.me);
  const arsenal = kit(targets, { person: people[0] });
  kit(targets, { person: people[1], on: new EventTarget() });
  arsenal.toggleWeapon();
  arsenal.shoot();
  assert.deepEqual([one.loadout.drawn, one.loadout.ammo.shells], ["shotgun", 5]);
  assert.deepEqual([two.loadout.drawn, two.loadout.ammo], [undefined, initialAmmo]);
  // Loading a save puts the weapon away and restores its ammo.
  arsenal.restore({ ...initialAmmo, shells: 2 });
  assert.deepEqual([one.loadout.drawn, one.loadout.ammo.shells], [undefined, 2]);
  assert.ok(!arsenal.armed);
});

test("shots leave from the player's own eyes, along their view", () => {
  const { walker, camera, kit, look, me } = fixture();
  const rays = [];
  const targets = { voices: [], raiders: [], gunshot() {}, hit(a, b) { rays.push([a.clone(), b.clone()]); }, shove() {}, status: "" };
  Object.assign(walker.p, { deck: 0, x: 0, z: -4 });
  // The camera is a picture of the view, and may be behind.
  camera.position.set(30, 30, 30);
  const arsenal = kit(targets);
  arsenal.toggleWeapon();
  arsenal.toggleWeapon();
  look.yaw = Math.PI / 2;
  arsenal.shoot();
  const [[from, to]] = rays, way = to.clone().sub(from).normalize();
  // A person 1.8 m tall has their eyes 1.68 m up, and 2.5 m is a level of 1.9 units.
  assert.deepEqual(from.toArray().map(v => Math.round(v * 1e6) / 1e6), [0, 1.2768, -4]);
  assert.ok(way.x < -.999, "to port");
  // A weapon stays down while its owner is in a menu, whatever their trigger says.
  me.controls.attention = "menu";
  for (let i = 0; i < 30; i++) arsenal.step(1 / 60, 0);
  assert.equal(rays.length, 1);
});

test("Wheel and touch cycle through both weapons and empty hands without changing ammo", () => {
  const { canvas, kit } = fixture();
  let shots = 0;
  const targets = { gunshot() { shots++; }, hit() {}, shove() {}, status: "" };
  const arsenal = kit(targets);
  const button = document.getElementById("holster");
  arsenal.render();
  assert.equal(button.textContent, "Draw shotgun");
  arsenal.toggleWeapon();
  for (let i=0; i<3; i++)
    canvas.dispatchEvent(Object.assign(new Event("wheel"), {deltaY: -5}));
  arsenal.render();
  assert.equal(button.textContent, "Draw shotgun");
  arsenal.shoot();
  arsenal.launch();
  assert.equal(shots, 0);
  button.onclick();
  arsenal.render();
  assert.equal(button.textContent, "Switch to M16");
  assert.ok(document.getElementById("throw").hidden);
  arsenal.launch();
  assert.equal(shots, 0, "no grenades from the shotgun");
  arsenal.shoot();
  assert.equal(shots, 1);
  button.onclick();
  arsenal.render();
  assert.equal(button.textContent, "Holster");
  assert.ok(!document.getElementById("throw").hidden);
  arsenal.launch();
  assert.equal(shots, 2);
  arsenal.restore(arsenal.ammo);
  arsenal.render();
  assert.equal(button.textContent, "Draw shotgun");
});

test("the rifle keeps firing until the trigger is let go, and the shotgun does not", () => {
  const { canvas, kit } = fixture();
  let rays = 0, shoves = 0;
  const targets = { voices: [], gunshot() {}, hit() { rays++; }, shove() { shoves++; }, status: "" };
  const arsenal = kit(targets);
  const mouse = (target, type, button = 0) => target.dispatchEvent(Object.assign(new Event(type), { button }));
  const hold = () => { for (let i = 0; i < 60; i++) arsenal.step(1/60, 0); };
  arsenal.toggleWeapon();
  mouse(canvas, "mousedown");
  assert.equal(shoves, 1);
  const pellets = rays;
  assert.ok(pellets > 10);
  hold();
  assert.equal(rays, pellets);
  arsenal.toggleWeapon();
  hold();
  assert.equal(rays, pellets, "a trigger held for the shotgun does not carry over");
  mouse(canvas, "mousedown");
  hold();
  mouse(window, "mouseup", 2);
  hold();
  const fired = rays - pellets;
  assert.ok(fired >= 24 && fired <= 25);
  mouse(window, "mouseup");
  hold();
  assert.equal(rays - pellets, fired);
  assert.equal(shoves, 1);
  assert.equal(arsenal.ammo.rifle, 30 - fired);
});

test("top-down weapons fire from the walker and aim at the closest unobstructed enemy", () => {
  const {camera,walker,look,kit:fit} = fixture();
  const scene = new T.Scene();
  camera.position.set(12,18,20);
  Object.assign(walker.p,{deck:0,x:0,z:-7});
  const enemy = (x,z) => ({aboard:true,centers:[new T.Vector3(x,1,z),new T.Vector3(x,1.4,z)]});
  const cab = enemy(0,-8), hall = enemy(0,-4);
  let shot, blast;
  const targets = {
    voices:[{...enemy(0,-6.9),delay:1},cab,hall], gunshot(){}, status:"",
    hit(start,end){ shot ??= new T.Ray(start.clone(),end.clone().sub(start).normalize()); },
    blast(p){blast=p.clone();}, shove(){},
  };
  look.auto = true;
  const kit = fit(targets,{scene});
  kit.toggleWeapon();
  kit.render();
  kit.shoot();
  assert.deepEqual(shot.origin.toArray(),[0,.75,-7]);
  assert.ok(shot.distanceToPoint(hall.centers[1])<1e-6);
  const door = walker.doors.leaves.find(d=>d.name==="Cockpit");
  door.setMode("Manual");
  door.press();
  stepDoors(walker.doors, walker.p,0,0,1);
  kit.toggleWeapon();
  kit.launch();
  for(let i=0;i<20;i++) kit.step(1/60,0);
  assert.ok(blast.distanceTo(cab.centers[1])<.5);
});

for (const [aa,z,count] of [["quad",2,4],["flak",-7,2]]) {
  test(aa+" traverses the whole sky and cycles every barrel",()=>{
    const {guns,walker,keys}=fixture();
    Object.assign(walker.p,{deck:3,x:0,z});
    assert.ok(guns.use());
    const {weapon,aim,flashes}=guns.active;
    assert.equal(weapon.aa,aa);
    assert.equal(flashes.length,count);
    guns.aim(-Math.PI*2.75,8);
    assert.ok(aim.rotation.x>0);
    assert.ok(Math.abs(aim.rotation.y-Math.PI*.75)<1e-6);
    guns.aim(0,-8);
    assert.equal(aim.rotation.x,Math.PI/2);
    keys.add(" ");
    const fired=new Set();
    for(let tick=0;tick<60;tick++) {
      guns.step(1/60,0,0);
      flashes.forEach((f,i)=>{if(f.visible) fired.add(i);});
    }
    assert.equal(fired.size,count);
    assert.ok(weapon.heat>0);
  });
}

test("flak bursts near aircraft or at its range limit, even after dismount",()=>{
  for(const near of [true,false]) {
    const blasts=[];
    const {guns,walker,keys}=fixture({
      gunshot(){},hit(){assert.fail("flak must use splash damage");},
      airburst(path){return near && path.end.y>14;},
      blast(p,r){blasts.push({p:p.clone(),r});}
    });
    Object.assign(walker.p,{deck:3,x:0,z:-7});
    guns.use();
    keys.add(" ");
    guns.step(1/60,0,0);
    guns.leave();
    for(let i=0;i<90;i++) guns.step(1/60,0,0);
    assert.equal(blasts.length,1);
    assert.equal(blasts[0].r,5);
    assert.equal(blasts[0].p.y<16,near);
  }
});
