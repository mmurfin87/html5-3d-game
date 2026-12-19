import * as T from "three";
import { decks, climb, move, destination } from "./ship.ts";
import { Parts, deck, person, chassis, rise, roof } from "./model.ts";

const canvas = document.querySelector("canvas")!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
const scene = new T.Scene();
scene.background = new T.Color(0xc8dfde);
scene.fog = new T.FogExp2(0xc8dfde, 0.024);
const sun = new T.DirectionalLight(0xffebcc, 2.05);
sun.position.set(-8, 14, 6);
scene.add(sun, new T.HemisphereLight(0xfff7ee, 0x93a596, 1.65));
const camera = new T.PerspectiveCamera(48, 1, 0.06, 150);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setSize(innerWidth, innerHeight);
}
resize();
addEventListener("resize", resize);
const { body, wheels } = chassis();
const levels = decks.map((_, i) => deck(i));
const { actor, limbs } = person();
const canopy = roof();
scene.add(canopy, body, ...levels, actor);

// A repeating strip of meadow moves aft in ship coordinates.
const pine = new T.ConeGeometry(1, 1, 7),
  stone = new T.IcosahedronGeometry(1, 0);
function countryside() {
  const p = new Parts(),
    b = p.box.bind(p);
  b(0, -0.2, 0, 220, 0.35, 80, 0x819544);
  for (const side of [-1, 1]) {
    b(side * 4, 0, 0, 2.1, 0.02, 80, 0xa78e59);
    for (let i = 0; i < 550; i++) {
      const x = side * (5.6 + Math.random() * 26),
        z = Math.random() * 80 - 40;
      const h = Math.random() * 0.38 + 0.08;
      b(
        x,
        h / 3,
        z,
        h * 0.7,
        h,
        h * 0.8,
        i % 3 ? 0xa4b94e : 0x647f36,
        side * 0.28,
      );
      if (i % 11 === 0) b(x, h, z, 0.14, 0.13, 0.13, 0xffcc62);
    }
    for (let i = 0; i < 145; i++) {
      const x = side * (8 + Math.random() * 65),
        z = Math.random() * 80 - 40;
      const h = 2 + Math.random() * 7;
      if (i % 4 === 0) {
        b(x, 0, z, h * 0.38, h * 0.23, h * 0.36, 0x7e826b, 0, stone);
        continue;
      }
      b(x, h * 0.25, z, 0.35, h * 0.5, 0.35, 0x58462d);
      for (let j = 0; j < 3; j++) {
        const w = h * (0.34 - 0.055 * j);
        b(
          x,
          h * (0.4 + j * 0.19),
          z,
          w,
          h * 0.53,
          w,
          [0x224e40, 0x356744, 0x568344][j],
          0,
          pine,
        );
      }
    }
  }
  return p.finish();
}
const strip = countryside(),
  terrain = [strip, strip.clone(), strip.clone()];
scene.add(...terrain);
const player = { x: 0, z: 0, deck: 1 };
const keys = new Set<string>();
const action = document.querySelector<HTMLButtonElement>("#action")!;
const status = document.querySelector("#deck")!,
  speed = document.querySelector("#speed")!;
let transition = 0,
  oldDeck = 1;
function use() {
  const previous = player.deck;
  if (!transition && climb(player)) {
    transition = 1;
    oldDeck = previous;
  }
}
action.onclick = use;
addEventListener("keydown", (e) => {
  if (e.key.startsWith("Arrow")) e.preventDefault();
  if (e.code === "KeyE" && !e.repeat) use();
  keys.add(e.key.toLowerCase());
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());
document.querySelectorAll<HTMLButtonElement>("nav button").forEach((button) => {
  button.onpointerdown = (e) => {
    button.setPointerCapture(e.pointerId);
    keys.add(button.dataset.key!);
  };
  button.onlostpointercapture = () => keys.delete(button.dataset.key!);
});
function held(key: string, arrow: string) {
  return Number(keys.has(key) || keys.has("arrow" + arrow));
}
let distance = 0,
  phase = 0,
  side = 0;
function step(dt: number) {
  distance += dt * 5;
  transition = Math.max(0, transition - dt * 1.8);
  const x = held("d", "right") - held("a", "left"),
    z = held("s", "down") - held("w", "up");
  const scale = (dt * 2.9) / Math.max(1, Math.hypot(x, z));
  const before = { ...player };
  if (!transition) move(player, x * scale, z * scale);
  const walking = player.x !== before.x || player.z !== before.z;
  if (walking) {
    actor.rotation.y = Math.atan2(-x, -z);
    phase += dt * 13;
  }
  for (const { leg, arm, s } of limbs) {
    const a =
      s *
      (walking
        ? Math.sin(phase) * 0.57
        : transition
          ? Math.sin(transition * 16) * 0.65
          : 0);
    leg.rotation.x = a;
    leg.position.z = -Math.sin(a) * 0.21;
    leg.position.y = 0.43 - Math.cos(a) * 0.215;
    arm.rotation.x = -a;
    arm.position.z = Math.sin(a) * 0.16;
  }
  const target = Math.abs(player.x) > 4.48 ? Math.sign(player.x) : 0;
  side += (target - side) * (1 - Math.exp(-dt * 6));
}
function render() {
  const { x, z, deck: d } = player;
  const y =
    (d + (oldDeck - d) * T.MathUtils.smoothstep(transition, 0, 1)) * rise;
  actor.position.set(x, y + 0.045, z);
  canopy.visible = Math.abs(side) > 0.93;
  levels.forEach(
    (g, i) => (g.visible = Math.abs(side) > 0.93 || i <= Math.round(y / rise)),
  );
  terrain.forEach((g, i) =>
    g.position.set(0, -4.45, (i - 1) * 80 + ((distance + 40) % 80) - 40),
  );
  wheels.forEach((w) => (w.rotation.x = -distance / 2));
  const blend = Math.abs(side),
    angle = side * 1.21;
  const radius = T.MathUtils.lerp(
    Math.max(12.2, 7.5 / camera.aspect),
    Math.min(16, 11 + 3 / camera.aspect),
    blend,
  );
  const pitch = T.MathUtils.lerp(1.12, 0.31, blend);
  const center = new T.Vector3(
    x * (0.66 + 0.34 * blend),
    y + 0.45,
    z * (0.72 + 0.28 * blend),
  );
  camera.position
    .set(
      Math.sin(angle) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(angle) * Math.cos(pitch),
    )
    .multiplyScalar(radius)
    .add(center);
  camera.lookAt(center);
  renderer.render(scene, camera);
  const next = destination(player);
  action.hidden = next === undefined || transition > 0;
  if (next !== undefined)
    action.textContent = "E  " + (next > d ? "↑ " : "↓ ") + decks[next];
  status.textContent =
    "0" + (d + 1) + " / " + (Math.abs(x) > 4.48 ? "Catwalk" : decks[d]);
  speed.textContent = "32.4 km/h  ·  " + (distance * 0.0018).toFixed(3) + " km";
}
let last = performance.now(),
  carry = 0;
renderer.setAnimationLoop((now) => {
  carry += Math.min(0.15, (now - last) / 1000);
  last = now;
  while (carry >= 1 / 60) {
    step(1 / 60);
    carry -= 1 / 60;
  }
  render();
});
