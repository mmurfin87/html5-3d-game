import * as T from "three";
import { roadHeight } from "./exterior.ts";
import { stand, strayed, type Herd } from "./herd.ts";
import { shirts, skin, type Horde } from "./horde.ts";

// Draws herds. Each is one mesh, and the graphics card stands every member in its
// place and walks it, so a herd costs the same to draw however many are in it.

// A zombie on its feet with nothing missing, box by box as `shape` makes it: the
// middle and size of each, how it is tipped, and where it hangs from if it swings.
// `swing` is how far forward it hangs, and how much further with each stride.
type Part = { at: [number, number, number]; size: [number, number, number]; pitch?: number; roll?: number;
  paint: number | "shirt" | "skin"; joint?: [number, number, number]; swing?: [number, number]; still?: boolean };
const parts: Part[] = [
  { at: [0, 1.12, 0], size: [0.59, 0.73, 0.36], pitch: 0.16, paint: "shirt" },
  { at: [0.04, 1.68, 0.14], size: [0.44, 0.45, 0.42], pitch: 0.12, roll: 0.16, paint: "skin" },
  { at: [0, 0.003, 0], size: [0.88, 0.01, 0.53], paint: 0x392e30, still: true },
  ...[-1, 1].flatMap((s): Part[] => [
    { at: [s * 0.405, 0.95, 0.06], size: [0.19, 0.84, 0.2], paint: "skin", joint: [s * 0.405, 1.34, 0.06], swing: [1.04, s * 0.35] },
    { at: [s * 0.405, 1.24, 0.06], size: [0.22, 0.3, 0.23], paint: "shirt", joint: [s * 0.405, 1.34, 0.06], swing: [1.04, s * 0.35] },
    { at: [s * 0.16, 0.43, 0], size: [0.24, 0.83, 0.29], paint: 0x292833, joint: [s * 0.16, 0.85, 0], swing: [0, s * 0.4] },
  ]),
];
const bob = 0.045; // How far a stride lifts it.

function figure() {
  const position: number[] = [], normal: number[] = [], color: number[] = [], joint: number[] = [], limb: number[] = [], index: number[] = [];
  const turned = new T.Matrix4(), tint = new T.Color(), v = new T.Vector3();
  for (const { at, size, pitch = 0, roll = 0, paint, joint: hung = [0, 0, 0], swing = [0, 0], still } of parts) {
    const box = new T.BoxGeometry(...size), from = position.length / 3;
    turned.makeRotationFromEuler(new T.Euler(pitch, 0, roll, "YXZ"));
    const places = box.getAttribute("position"), faces = box.getAttribute("normal");
    tint.setHex(typeof paint === "number" ? paint : 0xffffff);
    for (let i = 0; i < places.count; i++) {
      v.fromBufferAttribute(places, i).applyMatrix4(turned);
      position.push(v.x + at[0], v.y + at[1], v.z + at[2]);
      v.fromBufferAttribute(faces, i).applyMatrix4(turned);
      normal.push(v.x, v.y, v.z);
      color.push(tint.r, tint.g, tint.b);
      joint.push(...hung);
      limb.push(...swing, still ? 0 : bob, paint === "shirt" ? 0 : paint === "skin" ? 1 : 2);
    }
    for (const i of box.getIndex()!.array) index.push(from + i);
    box.dispose();
  }
  return { position, normal, color, joint, limb, index };
}

const head = `
attribute vec3 joint;
attribute vec4 limb;
attribute vec4 member;
attribute vec4 shirt;
attribute vec3 skin;
uniform float stride, facing, tall;
uniform vec2 slope;`;
// Swing each limb from where it hangs, face the way the herd walks, and stand in place.
const turnNormal = `
float herdStep = sin(stride + member.z), herdSwing = limb.x + limb.y * herdStep, herdYaw = facing + member.w;
vec2 swung = vec2(cos(herdSwing), sin(herdSwing)), faced = vec2(cos(herdYaw), sin(herdYaw));
vec3 objectNormal = vec3(normal.x, normal.y * swung.x + normal.z * swung.y, normal.z * swung.x - normal.y * swung.y);
objectNormal = vec3(objectNormal.x * faced.x + objectNormal.z * faced.y, objectNormal.y, objectNormal.z * faced.x - objectNormal.x * faced.y);`;
const turnPlace = `
vec3 transformed = position - joint;
transformed = joint + vec3(transformed.x, transformed.y * swung.x + transformed.z * swung.y, transformed.z * swung.x - transformed.y * swung.y);
transformed.y += limb.z * abs(herdStep);
transformed = vec3(transformed.x * faced.x + transformed.z * faced.y, transformed.y, transformed.z * faced.x - transformed.x * faced.y) * tall * shirt.w;
transformed.xz += member.xy;
transformed.y += dot(slope, member.xy);
vColor = vec4(limb.w < .5 ? shirt.rgb : limb.w < 1.5 ? skin : color, 1.);`;

type Uniforms = { stride: { value: number }; facing: { value: number }; tall: { value: number }; slope: { value: T.Vector2 } };
function coat() {
  const uniforms: Uniforms = { stride: { value: 0 }, facing: { value: 0 }, tall: { value: 1 }, slope: { value: new T.Vector2() } };
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  material.customProgramCacheKey = () => "herd";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>" + head)
      .replace("#include <beginnormal_vertex>", turnNormal)
      .replace("#include <begin_vertex>", turnPlace);
  };
  return { material, uniforms };
}

type Drawn = { mesh: T.Mesh<T.InstancedBufferGeometry, T.MeshLambertMaterial>; uniforms: Uniforms; places: number; changes: number; pressed: boolean;
  member: T.InstancedBufferAttribute; shirt: T.InstancedBufferAttribute; skin: T.InstancedBufferAttribute };

export function herdView(scene: T.Scene, horde: Pick<Horde, "herds">) {
  const body = figure(), drawn = new Map<Herd, Drawn>();
  // Worked out once: a herd that someone is among has its members filled in again every tick.
  const shirtTints = shirts.map((c) => new T.Color(c)), skinTints = skin.map((c) => new T.Color(c));
  // Kept from one herd to the next, so that a new one never waits on a shader.
  const coats: ReturnType<typeof coat>[] = [];
  function build(h: Herd): Drawn {
    const places = h.out.length, geometry = new T.InstancedBufferGeometry();
    for (const [name, size] of [["position", 3], ["normal", 3], ["color", 3], ["joint", 3], ["limb", 4]] as const)
      geometry.setAttribute(name, new T.Float32BufferAttribute(body[name], size));
    geometry.setIndex(body.index);
    const fresh = (size: number) => new T.InstancedBufferAttribute(new Float32Array(places * size), size).setUsage(T.DynamicDrawUsage);
    const member = fresh(4), shirt = fresh(4), flesh = fresh(3);
    geometry.setAttribute("member", member).setAttribute("shirt", shirt).setAttribute("skin", flesh);
    geometry.instanceCount = places;
    geometry.boundingSphere = new T.Sphere();
    const { material, uniforms } = coats.pop() ?? coat();
    const mesh = new T.Mesh(geometry, material);
    mesh.name = "herd";
    scene.add(mesh);
    return { mesh, uniforms, places, changes: -1, pressed: false, member, shirt, skin: flesh };
  }
  function drop(h: Herd, d: Drawn) {
    scene.remove(d.mesh);
    d.mesh.geometry.dispose();
    coats.push({ material: d.mesh.material, uniforms: d.uniforms });
    drawn.delete(h);
  }
  // Who is where in it, and in what colours. Only when someone has joined or left.
  function fill(h: Herd, d: Drawn) {
    for (let i = 0; i < d.places; i++) {
      const id = h.ids[i];
      d.member.setXYZW(i, h.ox[i], h.oz[i], h.beat[i], h.sway[i]);
      let tint = shirtTints[id % shirts.length];
      d.shirt.setXYZW(i, tint.r, tint.g, tint.b, h.out[i] ? 0 : 1);
      tint = skinTints[id % skin.length];
      d.skin.setXYZ(i, tint.r, tint.g, tint.b);
    }
    for (const a of [d.member, d.shirt, d.skin]) a.needsUpdate = true;
    d.mesh.geometry.boundingSphere!.set(new T.Vector3(0, 1, 0), h.radius + 3);
    d.changes = h.changes;
  }
  // `scale` is how much larger than life this player sees zombies, and `eye` is
  // where they look from: a herd lost in the haze is left out.
  function step(scale = 1, eye?: T.Vector3Like) {
    const haze = scene.fog instanceof T.Fog ? scene.fog.far : Infinity;
    for (const [h, d] of drawn) if (!horde.herds.includes(h) || d.places !== h.out.length) drop(h, d);
    for (const h of horde.herds) {
      let d = drawn.get(h);
      if (!d) drawn.set(h, d = build(h));
      if (d.changes !== h.changes) fill(h, d);
      // Whoever has something to go round stands somewhere new each time. See `survey`.
      if (h.lanes?.solids.length || d.pressed) {
        stand(h, d.member.array as Float32Array, 4);
        d.member.needsUpdate = true;
        d.pressed = !!h.lanes?.solids.length;
        d.mesh.geometry.boundingSphere!.radius = h.radius + 3 + strayed(h);
      }
      const { mesh, uniforms } = d;
      mesh.visible = !eye || Math.hypot(eye.x - h.x, eye.z - h.z) - h.radius < haze;
      mesh.position.set(h.x, roadHeight + h.rise, h.z);
      mesh.rotation.y = h.turn;
      uniforms.stride.value = h.phase;
      uniforms.facing.value = h.heading - h.turn;
      uniforms.tall.value = h.size * scale;
      uniforms.slope.value.set(h.slopeX, h.slopeZ);
    }
  }
  return { step, clear() { for (const [h, d] of drawn) drop(h, d); }, get meshes() { return [...drawn.values()].map((d) => d.mesh); } };
}
