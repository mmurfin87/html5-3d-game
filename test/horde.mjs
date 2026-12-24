import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { zombieScale } from "../src/horde.ts";
import { horde } from "./support/staged.mjs";
import { sprintSpeed } from "../src/sprint.ts";
import { midpoint, roadHeight } from "../src/exterior.ts";
import { elevation } from "../src/model.ts";
import { stern } from "../src/pile.ts";
import { fitsFloor, Structure, homeship } from "../src/ship.ts";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());
// Heights of body parts above the road.
const at = (height) => roadHeight + height * zombieScale;
const head = at(1.68), leg = at(.41), shoulder = .405 * zombieScale, hip = .16 * zombieScale;

function fixture(t) {
  const scene = new Scene();
  t.mock.method(Math, "random", () => 0.9);
  const targets = horde(scene, structure, [{ x: 0, z: 42.5, heading: Math.PI, count: 1 }]);
  function fire(x, y, z = 43) {
    return targets.hit(new Vector3(x, y, 41), new Vector3(x, y, z));
  }
  return { targets, fire, mesh: scene.children[0] };
}

test("headshots stop at tracer range, kill once and clear the body", (t) => {
  const { targets, fire, mesh } = fixture(t);
  const initial = mesh.count;
  assert.equal(fire(0, head, 41.5), false);
  assert.ok(fire(0, head));
  assert.equal(targets.status, "KILLS 1 · HEADSHOT");
  assert.equal(fire(0, head), false);
  targets.step(1 / 60, 0);
  assert.ok(mesh.count > initial);
  for (let i = 0; i < 420; i++) targets.step(1 / 60, 0);
  assert.equal(mesh.count, 0);
  assert.equal(targets.status, "KILLS 1");
});

test("losing a leg does not kill, and only headshots do", (t) => {
  const { targets, fire } = fixture(t);
  assert.ok(fire(hip, leg));
  assert.match(targets.status, /LEG OFF/);
  assert.equal(fire(hip, leg), false);
  targets.step(1 / 60, 0);
  for (let i = 0; i < 24; i++) targets.step(1 / 60, 0);
  const [torso, skull] = targets.voices[0].centers.map((c) => c.clone());
  for (let i = 0; i < 6; i++)
    assert.ok(targets.hit(torso.clone().setY(-2), torso.clone().setY(-5)));
  assert.equal(targets.status, "KILLS 0 · HIT");
  assert.ok(targets.hit(skull.clone().setZ(skull.z - 2), skull));
  assert.equal(targets.status, "KILLS 1 · HEADSHOT");
});

test("headshots leave intact bodies and only small blood sprays", (t) => {
  const scene = new Scene();
  const groups = Array.from({ length: 40 }, (_, i) => ({
    x: 62 * Math.sin((i + 1) * 2.399963),
    z: 62 * Math.cos((i + 1) * 2.399963),
    heading: (i + 1) * 2.399963 + Math.PI,
    count: 1,
  }));
  const targets = horde(scene, structure, groups);
  const mesh = scene.children[0];
  const initial = mesh.count;
  for (let i = 1; i <= 40; i++) {
    const angle = i * 2.399963;
    const point = (r) =>
      new Vector3(Math.sin(angle) * r, head, Math.cos(angle) * r);
    assert.ok(targets.hit(point(60), point(64)));
  }
  targets.step(1 / 60, 0);
  assert.equal(mesh.count, initial + 40 * 14);
});

test("arm loss does not slow a zombie, which sprints toward the shot", (t) => {
  const { targets, mesh, fire } = fixture(t);
  assert.ok(fire(shoulder, at(1.08)));
  assert.match(targets.status, /ARM OFF/);
  targets.step(0.1, 0);
  const torsoZ = mesh.instanceMatrix.array[14];
  assert.ok(
    Math.abs(torsoZ - (42.5 - 0.1 * sprintSpeed(targets.voices[0]))) < 0.05,
  );
});

test("random encounters, road scroll and manual spawns share a fixed limit", (t) => {
  const scene = new Scene();
  t.mock.method(Math, "random", () => 0.5);
  const targets = horde(scene, structure, []);
  const mesh = scene.children[0];
  assert.equal(mesh.count, 0);
  for (let i = 0; i < 1080; i++) targets.step(1 / 60, 0);
  assert.equal(mesh.count, 15 * 13);
  targets.step(0.1, 220);
  assert.equal(mesh.count, 0);
  for (let i = 0; i < 28; i++) assert.equal(targets.spawnKind("zombies"), 15);
  assert.equal(targets.spawnKind("skitters"), 0);
  targets.step(0, 0);
  assert.equal(mesh.count, 420 * 13);
});

test("a gun report draws a distant roamer even on a miss, then fades", (t) => {
  t.mock.method(Math, "random", () => 0.5);
  const scene = new Scene();
  const targets = horde(scene, structure, [{ x: 0, z: 90, count: 1, heading: 0 }]);
  const z = () => scene.children[0].instanceMatrix.array[14];
  targets.step(0.1, 0);
  const quiet = z();
  assert.ok(quiet > 90);
  targets.gunshot();
  targets.step(0.1, 0);
  assert.ok(z() < quiet);
  for (let i = 0; i < 210; i++) targets.step(0.1, 0);
  const after = z();
  targets.step(0.1, 0);
  assert.ok(z() > after);
});

test("both axles crush heads once, in either direction, without hitting the center lane", () => {
  for (const direction of [1, -1]) {
    const targets = horde(
      new Scene(), structure,
      [-4, 0, 4].map((x) => ({ x, z: -11 * direction, count: 1, heading: 0 })));
    targets.step(0.01, 22 * direction, false);
    assert.equal(targets.status, "KILLS 2 · RUN OVER");
    targets.step(0.01, -22 * direction, false);
    assert.equal(targets.status, "KILLS 2 · RUN OVER");
  }
});

test("a parked tire does not crush and a glancing roll only takes the arm", () => {
  const targets = horde(new Scene(), structure, [
    { x: 5.045 + shoulder, z: -12, count: 1, heading: 0 },
  ]);
  assert.equal(targets.status, "KILLS 0");
  targets.step(0.001, 6.64, false);
  const shoot = (x, y) =>
    targets.hit(new Vector3(x, y, -7), new Vector3(x, y, -4));
  assert.equal(shoot(5.045, at(1.1)), false);
  assert.ok(shoot(5.045 + 2 * shoulder, at(1.1)));
  assert.equal(targets.status, "KILLS 0 · ARM OFF");
  assert.ok(shoot(5.045 + shoulder, head));
  assert.equal(targets.status, "KILLS 1 · HEADSHOT");
});

test("Grenade blasts affect nearby zombies once and spare distant ones", (t) => {
  const { targets } = fixture(t);
  targets.blast(new Vector3(8, -4, 42.5), 4);
  assert.equal(targets.status, "KILLS 0");
  targets.blast(new Vector3(0, -4, 42.5), 4);
  targets.blast(new Vector3(0, -4, 42.5), 4);
  assert.equal(targets.status, "KILLS 1 · GRENADE");
});

test("Skitter rushes, freezes, then dies to a shot at its low head", () => {
  const targets = horde(new Scene(), structure, []);
  assert.equal(targets.spawnSkitter(), 1);
  const a = targets.voices[0];
  assert.ok(a.skitter);
  for (let i = 0; i < 36; i++) targets.step(1/60, 0);
  assert.ok(Math.hypot(a.x, a.z+13) > 1);
  const stopped = [a.x, a.z];
  targets.step(0.1, 0);
  assert.deepEqual([a.x, a.z], stopped);
  const head = a.centers[1];
  assert.ok(head.y - a.y < 0.8);
  const offset = new Vector3(0, 2, 0);
  assert.ok(targets.hit(head.clone().add(offset), head.clone().sub(offset)));
  assert.match(targets.status, /KILLS 1/);
});

for (const side of [-1, 1]) test("Skitter climbs side " + side + ", lurks overhead while its target is guarded and falls when shot", () => {
  const targets = horde(new Scene(), structure, [{x:side*7,z:-5,count:1,heading:0,skitter:true}]);
  const a = targets.voices[0];
  const player = {x:0,z:0,guarded:true};
  const above = () => a.surface===Math.PI && Math.hypot(a.x-player.x,a.z-player.z)<.01;
  const tick = (scroll=0) => targets.step(1/60, scroll, false, undefined, undefined, undefined, people(undefined, player), 0);
  let wall = false;
  for (let i=0; i<900 && !above(); i++) {
    tick();
    if (a.surface === Math.PI/2 && a.y <= .72 && !a.search) {
      wall = true;
      assert.ok(a.centers[0].x*side > (a.y < -.27 ? 5.55 : 4.72));
      assert.ok(a.centers[1].y > a.centers[0].y);
    }
  }
  assert.ok(wall && a.aboard && above());
  assert.equal(a.surface,Math.PI);
  assert.ok(a.centers[0].y < a.y && a.centers[0].y > 1.35);
  player.z = 2;
  for (let i=0; i<240; i++) tick(0.1);
  assert.ok(above() && !a.attacking);
  const {x,z} = a.centers[1];
  assert.ok(targets.hit(new Vector3(x,1.35,z),new Vector3(x,1.68,z)));
  assert.match(targets.status,/HEADSHOT/);
  for(let i=0;i<30;i++) tick();
  assert.equal(a.y,0);
});

for (const hz of [30, 120]) for (const speed of [4,-4,22]) {
  test(`Skitter moving leap at ${speed} m\/s and ${hz} Hz`,()=>{
    const targets = horde(new Scene(), structure, [{x:7,z:-Math.sign(speed)*5,count:1,heading:0,skitter:true}]);
    const a = targets.voices[0];
    let airborne = false, tumble = false;
    for (let i=0;i<2*hz;i++) {
      targets.step(1/hz,speed/hz);
      if (a.leap && a.y>-2) airborne=true;
      if (a.leap?.rolling) tumble=true;
    }
    assert.ok(airborne);
    assert.equal(tumble,speed===22);
    assert.equal(a.aboard,speed!==22);
    assert.equal(a.leap,undefined);
    assert.equal(a.delay,0);
  });
}

test("accelerating during a leap can leave the Skitter behind",()=>{
  const targets = horde(new Scene(), structure, [{x:-7,z:-5,count:1,heading:0,skitter:true}]);
  const a = targets.voices[0];
  for (let i=0;i<24;i++) targets.step(1/60,3/60);
  assert.ok(a.leap);
  for (let i=0;i<30;i++) targets.step(1/60,16/60);
  assert.ok(a.leap?.rolling && !a.aboard);
});

test("occasional chase bounds lift the Skitter hitboxes then land",t=>{
  const targets = horde(new Scene(), structure, [{x:13,z:0,count:1,heading:0,skitter:true}]);
  const a = targets.voices[0];
  t.mock.method(Math,"random",()=>.1);
  a.cycle = 2.295;
  for (let i=0;i<12;i++) targets.step(1/60,0);
  assert.ok(a.centers[0].y-a.y>.7);
  for (let i=0;i<14;i++) targets.step(1/60,0);
  assert.ok(a.centers[0].y-a.y<.2 && !a.aboard);
});

test("a shotgun blast knocks back only those close in front, and they come on again", () => {
  const spots = [[0, 41.4], [1.1, 42.6], [0, 40.3], [0, 43.6]];
  const targets = horde(new Scene(), structure, spots.map(([x, z]) => ({ x, z, count: 1, heading: 0 })));
  const at = (x, z) => targets.voices.reduce((best, a) => Math.hypot(a.x - x, a.z - z) < Math.hypot(best.x - x, best.z - z) ? a : best);
  const [front, side, far, behind] = spots.map(([x, z]) => at(x, z));
  targets.shove(new Vector3(0, roadHeight + .95, 42.4), new Vector3(0, 0, -1), 2 / 1.8);
  assert.ok(front.stun);
  for (const a of [side, far, behind]) assert.ok(!a.stun && !a.shoved);
  for (let i = 0; i < 30; i++) targets.step(1 / 60, 0);
  assert.ok(41.4 - front.z > .6 && 41.4 - front.z < 1.3, "pushed " + (41.4 - front.z));
  for (let i = 0; i < 30; i++) targets.step(1 / 60, 0);
  assert.ok(!front.stun && !front.shoved);
  assert.equal(targets.status, "KILLS 0");
});

test("a knocked back boarder stops at the hull and nothing is shoved through a wall", () => {
  const targets = horde(new Scene(), structure, [{ x: 0, z: 42, count: 1, heading: 0 }]);
  const a = targets.voices[0];
  const start = { deck: 0, x: 0, z: -5 };
  Object.assign(a, { ...start, y: 0, aboard: true, waypoint: { ...start } });
  targets.step(0, 0);
  const origin = new Vector3(-.6, .95, -5), right = new Vector3(1, 0, 0);
  targets.shove(origin, right, 2 / 1.8, () => false);
  assert.ok(!a.shoved);
  for (let i = 0; i < 12; i++) {
    targets.shove(new Vector3(a.x - .6, .95, a.z), right, 2 / 1.8);
    for (let j = 0; j < 20; j++) targets.step(1 / 60, 0);
    assert.ok(fitsFloor({ deck: 0, x: a.x, z: a.z }, structure.plan));
  }
  assert.ok(a.x > .5 && a.x < 4.5);
});

test("a blast swats a skitter out of its leap and off the ceiling", () => {
  const targets = horde(new Scene(), structure, []);
  targets.spawnSkitter();
  const a = targets.voices[0];
  const cell = { deck: 0, x: 0, z: -5 };
  const player = { ...cell, z: -4 };
  Object.assign(a, { ...cell, y: 1.6, surface: Math.PI, aboard: true, climbing: false, waypoint: { ...cell } });
  const step = () => targets.step(1 / 60, 0, true, undefined, undefined, undefined, people(undefined, player), 0);
  for (let i = 0; i < 60 && !(a.pounce && a.z !== a.pounce.from.z); i++) step();
  assert.ok(a.pounce, "leaping");
  const from = new Vector3(player.x, .95, player.z);
  const swat = () => targets.shove(from, a.centers[0].clone().sub(from).normalize(), 2 / 1.8);
  swat();
  assert.ok(a.grounded && !a.pounce && a.stun && !a.attacking);
  for (let i = 0; i < 55; i++) step();
  assert.equal(a.y, 0);
  assert.ok(a.z < -5, "thrown back");
  for (let i = 0; i < 120; i++) step();
  assert.ok(!a.stun && !a.shoved);
});

test("a blast sends a climber tumbling off the front steps", () => {
  const targets = horde(new Scene(), structure, [{ x: 0, z: 42, count: 1, heading: 0 }]);
  const a = targets.voices[0];
  Object.assign(a, { x: midpoint.x, z: midpoint.z, y: elevation(-1), climbing: true, atFoot: true });
  targets.step(0, 0);
  targets.shove(new Vector3(a.x + .8, a.y + 1, a.z), new Vector3(-1, 0, 0), 2 / 1.8);
  assert.ok(!a.climbing && a.sprawl);
  for (let i = 0; i < 60; i++) targets.step(1 / 60, 0);
  assert.equal(a.y, roadHeight);
  assert.ok(a.z < midpoint.z - .5);
});

test("a blast knocks a zombie off the stern heap away from the truck, and off the upper steps", () => {
  const targets = horde(new Scene(), structure, [{ x: 0, z: 42, count: 1, heading: 0 }]);
  const a = targets.voices[0];
  Object.assign(a, { x: 0, z: 7.8, y: elevation(-1), climbing: true, gather: stern, haul: { t: .9, x: 0, y: -3, z: 8 } });
  targets.step(0, 0);
  targets.shove(new Vector3(0, a.y + 1, a.z - .8), new Vector3(0, 0, 1), 2 / 1.8);
  assert.ok(!a.climbing && !a.haul && a.vz > 1);
  for (let i = 0; i < 60; i++) targets.step(1 / 60, 0);
  assert.equal(a.y, roadHeight);
  assert.ok(a.z > 8);

  Object.assign(a, { x: midpoint.x + 1, z: midpoint.z, y: elevation(-1) / 2, aboard: true, deck: -1, sprawl: 0, fall: 0,
    gather: undefined, waypoint: { deck: 0, x: midpoint.x + 2, z: midpoint.z } });
  targets.step(0, 0);
  targets.shove(new Vector3(a.x + .8, a.y + 1, a.z), new Vector3(-1, 0, 0), 2 / 1.8);
  assert.ok(!a.aboard && a.sprawl && a.vz < 0);
});

test("a blast on the motor catwalk keeps a zombie on its own deck", () => {
  const targets = horde(new Scene(), structure, [{ x: 0, z: 42, count: 1, heading: 0 }]);
  const a = targets.voices[0];
  const cell = { deck: -1, x: 0, z: 5 };
  Object.assign(a, { ...cell, y: elevation(-1), aboard: true, waypoint: { ...cell } });
  targets.step(0, 0);
  for (let i = 0; i < 6; i++) {
    targets.shove(new Vector3(a.x, a.y + 1, a.z - .8), new Vector3(0, 0, 1), 2 / 1.8);
    for (let j = 0; j < 20; j++) targets.step(1 / 60, 0);
    assert.ok(fitsFloor({ deck: -1, x: a.x, z: a.z }, structure.plan));
  }
  assert.equal(a.y, elevation(-1));
  assert.ok(a.aboard && a.z > 5.5);
});
