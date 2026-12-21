import * as T from "three";
import { elevation } from "./model.ts";
import type { Position } from "./ship.ts";
import type { Coat } from "./petCoat.ts";

export function coatView(body: T.Group, cat: boolean) {
  const fur = new Map<T.MeshStandardMaterial, T.Color>();
  body.traverse((m) => {
    if (m instanceof T.Mesh && m.material instanceof T.MeshStandardMaterial)
      fur.set(m.material, m.material.color.clone());
  });
  const powder = new T.MeshStandardMaterial({ color: 0xf0fbff });
  const cube = new T.BoxGeometry();
  function cap(y: number, z: number, w: number, l: number) {
    const m = new T.Mesh(cube, powder);
    m.position.set(0, y, z);
    body.add(m);
    return (amount: number) => {
      m.visible = amount > 0.008;
      m.scale.set(w * Math.sqrt(amount), 0.055 * amount, l * Math.sqrt(amount));
      m.position.y = y + 0.024 * amount;
    };
  }
  const back = cap(cat ? 0.338 : 0.375, -0.063, cat ? 0.22 : 0.27, 0.295);
  const head = cap(
    cat ? 0.543 : 0.578,
    cat ? 0.212 : 0.23,
    cat ? 0.26 : 0.3,
    cat ? 0.22 : 0.25,
  );
  const spray = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial(),
    36,
  );
  spray.frustumCulled = false;
  spray.raycast = () => {};
  body.add(spray);
  const matrix = new T.Matrix4();
  return (coat: Coat, age: number, snow: number, water: number) => {
    const remaining = Math.max(0, 1 - age / 1.8);
    const wet = Math.max(coat.water, remaining * water);
    for (const [mat, color] of fur) {
      mat.color.copy(color).multiplyScalar(1 - 0.58 * wet);
      mat.roughness = 1 - 0.83 * wet;
    }
    const depth = Math.max(coat.snow, remaining * snow);
    back(depth);
    head(depth);
    spray.visible = age < 2.7;
    if (!spray.visible) return;
    spray.material.color.setHex(snow > water ? 0xfaffff : 0x8adfff);
    for (let i = 0; i < 36; i++) {
      const t = age - i * 0.055,
        angle = i * 2.4;
      const r = 0.12 + t * (0.85 + (i % 5) * 0.23);
      const size =
        t >= 0 && t < 0.65
          ? (0.019 + 0.018 * Math.max(water, snow)) * (1 - t / 0.65)
          : 0;
      matrix
        .makeScale(size, size, size)
        .setPosition(
          Math.cos(angle) * r,
          0.38 + 2 * t - 4 * t * t,
          Math.sin(angle) * r,
        );
      spray.setMatrixAt(i, matrix);
    }
    spray.instanceMatrix.needsUpdate = true;
  };
}

export function pawTrail(root: T.Group) {
  const shapes: T.Shape[] = [];
  function oval(x: number, z: number, w: number, h: number) {
    const s = new T.Shape();
    s.absellipse(x, z, w, h, 0, Math.PI * 2, false, 0);
    shapes.push(s);
  }
  oval(0, -0.034, 0.057, 0.047);
  for (const side of [-1, 1]) {
    oval(side * 0.027, 0.056, 0.022, 0.031);
    oval(side * 0.073, 0.025, 0.019, 0.027);
  }
  const capacity = 128;
  const geo = new T.ShapeGeometry(shapes, 5).rotateX(Math.PI / 2);
  const opacity = new T.InstancedBufferAttribute(new Float32Array(capacity), 1);
  geo.setAttribute("wet", opacity);
  const mat = new T.MeshBasicMaterial({
    color: 0x173950,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float wet; varying float vWet;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvWet=wet;",
      );
    shader.fragmentShader =
      "varying float vWet;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.a*=vWet;",
      );
  };
  const mesh = new T.InstancedMesh(geo, mat, capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  root.add(mesh);
  const marks: {
    deck: number;
    time: number;
    matrix: T.Matrix4;
    wet: number;
  }[] = [];
  return {
    clear() {
      marks.length = mesh.count = 0;
    },
    add(p: Position, yaw: number, wet: number, cat: boolean, time: number) {
      const matrix = new T.Matrix4()
        .makeRotationY(yaw)
        .scale(new T.Vector3().setScalar(cat ? 0.75 : 1))
        .setPosition(p.x, elevation(p.deck) + 0.012, p.z);
      if (marks.length === capacity) marks.shift();
      marks.push({ deck: p.deck, time, matrix, wet });
    },
    show(time: number, levels: T.Group[]) {
      while (marks.length && time - marks[0].time >= 18) marks.shift();
      mesh.count = 0;
      for (const m of marks) {
        if (m.deck >= 0 && !levels[m.deck]?.visible) continue;
        mesh.setMatrixAt(mesh.count, m.matrix);
        opacity.setX(
          mesh.count++,
          0.8 * Math.sqrt(m.wet) * (1 - (time - m.time) / 18),
        );
      }
      if (mesh.count)
        mesh.instanceMatrix.needsUpdate = opacity.needsUpdate = true;
    },
  };
}
