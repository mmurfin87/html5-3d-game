import * as T from "three";

const ground = -4.42;
const shirts = [0x78342e, 0x364956, 0x946636, 0x454632, 0x684259];
const skin = [0x94ab72, 0x738c79, 0xb1ad82];
const blood = 0x970d21;
const rand = () => Math.random();
const vector = T.Vector3;

function spawn(i: number, ahead = false) {
  const angle = i * 2.399963;
  const radius = 18 + rand() * 49;
  return {
    x: Math.sin(angle) * radius,
    z: ahead ? -78 - rand() * 18 : Math.cos(angle) * radius,
    stop: 14 + rand() * 25,
    speed: 0.65 + rand() * 1.55,
    phase: rand() * 6,
    hp: 2,
    missing: 0,
    delay: 0,
    shirt: shirts[i % shirts.length],
    face: skin[i % skin.length],
    centers: Array.from({ length: 6 }, () => new vector()),
  };
}
type Zombie = ReturnType<typeof spawn>;
type Fragment = {
  p: T.Vector3;
  v: T.Vector3;
  size: T.Vector3;
  color: number;
  life: number;
  spin: number;
  angle: number;
};

export function horde(scene: T.Scene) {
  const crowd = Array.from({ length: 420 }, (_, i) => spawn(i));
  const debris: Fragment[] = [];
  const boxes = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    crowd.length * 13 + 1200,
  );
  boxes.frustumCulled = false;
  boxes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(boxes);
  const pose = new T.Object3D(),
    tint = new T.Color();
  let kills = 0,
    feedback = "",
    timer = 0;
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    yaw = 0,
    pitch = 0,
    roll = 0,
  ) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(pitch, yaw, roll, "YXZ");
    pose.updateMatrix();
    boxes.setMatrixAt(boxes.count, pose.matrix);
    boxes.setColorAt(boxes.count++, tint.setHex(color));
  }

  function draw(a: Zombie) {
    const yaw = Math.atan2(-a.x, -a.z),
      sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    const stride = Math.sin(a.phase),
      injured = !!(a.missing & 48);
    const y = ground + (injured ? -0.52 : 0.045 * Math.abs(stride));
    function part(
      side: number,
      height: number,
      front: number,
      w: number,
      h: number,
      d: number,
      color: number,
      index = -1,
      pitch = 0,
      roll = 0,
    ) {
      const x = a.x + side * cos + front * sin,
        z = a.z - side * sin + front * cos;
      if (index >= 0) a.centers[index].set(x, y + height, z);
      box(x, y + height, z, w, h, d, color, yaw, pitch, roll);
    }
    part(0, 1.12, 0, 0.59, 0.73, 0.36, a.hp === 1 ? blood : a.shirt, 0, 0.16);
    part(0.04, 1.68, 0.14, 0.44, 0.45, 0.42, a.face, 1, 0.12, 0.16);
    part(0.04, 1.56, 0.354, 0.26, 0.09, 0.04, 0x42151a);
    part(-0.13, 1.27, 0.19, 0.16, 0.23, 0.04, blood);
    for (const s of [-1, 1]) {
      part(0.04 + s * 0.105, 1.73, 0.355, 0.075, 0.055, 0.04, 0xffd143);
      const arm = s === 1 ? 2 : 3,
        leg = arm + 2;
      if (!(a.missing & (1 << arm))) {
        const lift = 1.04 + s * stride * 0.35;
        part(
          s * 0.405,
          1.34 - 0.39 * Math.cos(lift),
          0.06 + 0.39 * Math.sin(lift),
          0.19,
          0.84,
          0.2,
          a.face,
          arm,
          -lift,
        );
        part(
          s * 0.405,
          1.34 - 0.1 * Math.cos(lift),
          0.06 + 0.1 * Math.sin(lift),
          0.22,
          0.3,
          0.23,
          a.shirt,
          -1,
          -lift,
        );
      } else part(s * 0.3, 1.32, 0.04, 0.09, 0.19, 0.22, blood);
      if (!(a.missing & (1 << leg)))
        part(
          s * 0.16,
          injured ? 0.65 : 0.43,
          s * stride * 0.16,
          0.24,
          0.83,
          0.29,
          0x292833,
          leg,
          injured ? 1.28 : -s * stride * 0.4,
        );
    }
    box(a.x, ground + 0.003, a.z, 0.88, 0.01, 0.53, 0x392e30, yaw);
  }

  function burst(
    p: T.Vector3,
    dir: T.Vector3,
    count: number,
    size?: T.Vector3,
    color = blood,
  ) {
    for (let i = 0; i < count; i++) {
      const r = 0.025 + rand() * 0.075;
      debris.push({
        p: p.clone(),
        v: new vector(
          rand() * 6 - 3,
          rand() * 6,
          rand() * 6 - 3,
        ).addScaledVector(dir, rand() * 5),
        size: size ?? new vector(r, r, r * 2),
        color: size ? color : i % 3 ? blood : 0xe1242b,
        life: 3 + rand() * 4,
        spin: 2 + rand() * 10,
        angle: 0,
      });
    }
    if (debris.length > 1200) debris.splice(0, debris.length - 1200);
  }

  function step(dt: number, scroll: number) {
    boxes.count = 0;
    timer -= dt;
    for (const [i, a] of crowd.entries()) {
      if (a.delay > 0) {
        a.delay -= dt;
        if (a.delay <= 0) draw((crowd[i] = spawn(i, scroll > 0)));
        continue;
      }
      a.z += scroll;
      if (a.z > 76) {
        draw((crowd[i] = spawn(i, true)));
        continue;
      }
      const distance = Math.hypot(a.x, a.z);
      if (distance < 12) {
        burst(a.centers[0], new vector(0, 0, 1), 12);
        a.delay = 1;
        continue;
      }
      const speed = a.speed * (a.missing & 48 ? 0.25 : 1);
      const move =
        Math.min(Math.max(distance - a.stop, 0), dt * speed) / distance;
      a.x -= a.x * move;
      a.z -= a.z * move;
      a.phase += dt * (move ? 4 * speed : 1.6);
      draw(a);
    }
    for (let i = debris.length - 1; i >= 0; i--) {
      const f = debris[i];
      f.life -= dt;
      f.p.z += scroll;
      if (f.life <= 0 || f.p.z > 85) {
        debris.splice(i, 1);
        continue;
      }
      if (f.spin !== 0) {
        f.v.y -= 14 * dt;
        f.p.addScaledVector(f.v, dt);
        f.angle += dt * f.spin;
        if (f.p.y <= ground + f.size.x / 2) {
          if (f.size.x < 0.15) f.size.set(f.size.x * 2, 0.012, f.size.z * 2);
          else f.size.set(f.size.y, f.size.x, f.size.z);
          f.p.y = ground + f.size.y / 2;
          f.spin = 0;
        }
      }
      box(
        f.p.x,
        f.p.y,
        f.p.z,
        f.size.x,
        f.size.y,
        f.size.z,
        f.color,
        f.angle,
        f.spin ? f.angle : 0,
      );
    }
    boxes.instanceMatrix.needsUpdate = true;
    if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
  }

  const ray = new T.Ray(),
    sphere = new T.Sphere(),
    point = new vector();
  function hit(start: T.Vector3, end: T.Vector3) {
    let nearest = start.distanceToSquared(end);
    let victim: Zombie | undefined,
      part = 0;
    ray.origin.copy(start);
    ray.direction.subVectors(end, start).normalize();
    for (const a of crowd) {
      if (a.delay > 0 || ray.distanceSqToPoint(a.centers[0]) > 1.8) continue;
      for (let j = 0; j < 6; j++) {
        if (a.missing & (1 << j)) continue;
        sphere.center.copy(a.centers[j]);
        sphere.radius = j === 0 ? 0.38 : j === 1 ? 0.28 : 0.235;
        if (!ray.intersectSphere(sphere, point)) continue;
        const d = point.distanceToSquared(start);
        if (d <= nearest) {
          nearest = d;
          victim = a;
          part = j;
        }
      }
    }
    if (!victim) return false;
    const a = victim;
    a.hp--;
    if (part === 1) a.hp = 0;
    if (part) a.missing |= 1 << part;
    burst(a.centers[part], ray.direction, a.hp ? 22 : 48);
    for (let j = 0; j < 6; j++) {
      if (a.hp && (!part || j !== part)) continue;
      if (j !== part && a.missing & (1 << j)) continue;
      const size =
        j === 0
          ? new vector(0.59, 0.73, 0.36)
          : j === 1
            ? new vector(0.44, 0.45, 0.42)
            : new vector(0.2, 0.82, 0.22);
      burst(
        a.centers[j],
        ray.direction,
        1,
        size,
        j === 0 ? a.shirt : j >= 4 ? 0x292833 : a.face,
      );
    }
    if (!a.hp) {
      kills++;
      a.delay = 2 + rand() * 3;
    }
    feedback =
      part === 1
        ? "HEADSHOT"
        : !a.hp
          ? "KILL"
          : part >= 4
            ? "CRIPPLED"
            : part
              ? "ARM OFF"
              : "HIT";
    timer = 0.6;
    return true;
  }
  step(0, 0);
  return {
    step,
    hit,
    get status() {
      return "KILLS " + kills + (timer > 0 ? " · " + feedback : "");
    },
  };
}
