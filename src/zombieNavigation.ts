import { ladderFoot, ladderTop, midpoint, roadHeight } from "./exterior.ts";
import { elevation } from "./model.ts";

export function approach(x: number, z: number) {
  return {
    x,
    z,
    delay: 0,
    neighbors: 0,
    alignX: 0,
    alignZ: 0,
    centerX: 0,
    centerZ: 0,
    repelX: 0,
    repelZ: 0,
    driftX: 0,
    driftZ: 0,
    headingX: 0,
    headingZ: 0,
    atFoot: false,
    y: roadHeight,
    yaw: Math.atan2(-x, -z),
    attacking: false,
    tried: false,
    climbing: false,
  };
}
type Agent = ReturnType<typeof approach>;
const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(max, x));

function walk(a: Agent, x: number, z: number, step: number) {
  const dx = x - a.x,
    dz = z - a.z,
    d = Math.hypot(dx, dz);
  if (d > 0) {
    a.yaw = Math.atan2(dx, dz);
    a.x += dx * Math.min(step / d, 1);
    a.z += dz * Math.min(step / d, 1);
  }
  return d <= step;
}

// Local steering in truck coordinates. Resolve close neighbors once per pair.
export function navigation() {
  const cells = new Map<number, Agent[]>();
  let climber: Agent | undefined;
  // Accumulate both sides of each pair before anyone moves.
  function begin(crowd: Agent[]) {
    cells.clear();
    const radius = 4;
    for (const a of crowd) {
      a.neighbors =
        a.alignX =
        a.alignZ =
        a.centerX =
        a.centerZ =
        a.repelX =
        a.repelZ =
          0;
      if (a.delay || a.climbing) continue;
      a.headingX = Math.sin(a.yaw);
      a.headingZ = Math.cos(a.yaw);
      const key = Math.floor(a.x / radius) + 256 * Math.floor(a.z / radius);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const near = cells.get(key + i + 256 * j);
          if (!near) continue;
          for (const b of near) {
            const dx = a.x - b.x,
              dz = a.z - b.z,
              d2 = dx * dx + dz * dz;
            if (d2 >= radius * radius) continue;
            a.neighbors++;
            b.neighbors++;
            a.centerX -= dx;
            a.centerZ -= dz;
            b.centerX += dx;
            b.centerZ += dz;
            a.alignX += b.headingX;
            a.alignZ += b.headingZ;
            b.alignX += a.headingX;
            b.alignZ += a.headingZ;
            if (d2 < 1.21) {
              const d = Math.sqrt(d2);
              const push = (1.1 - d) * 4 + Math.max(0, 0.84 - d) * 18;
              const px = d ? (dx * push) / d : push,
                pz = d ? (dz * push) / d : 0;
              a.repelX += px;
              a.repelZ += pz;
              b.repelX -= px;
              b.repelZ -= pz;
            }
          }
        }
      const group = cells.get(key);
      if (group) group.push(a);
      else cells.set(key, [a]);
    }
  }
  function release(a: Agent) {
    if (climber === a) climber = undefined;
    a.climbing = false;
    a.atFoot = false;
  }
  function advance(
    a: Agent,
    step: number,
    scroll: number,
    lowered: boolean,
    crawling: boolean,
    dt = 1 / 60,
  ) {
    const striking = a.attacking;
    a.attacking = false;
    if (a.climbing && (!lowered || crawling)) {
      release(a);
      a.z = ladderFoot.z - 1;
    }
    if (!a.climbing) {
      a.z += scroll;
      a.y = Math.max(roadHeight, a.y - 0.15);
      const close = Math.hypot(a.x - ladderFoot.x, a.z - ladderFoot.z) < 1.65;
      if (!close) a.tried = false;
      if (close && lowered && !crawling && !a.tried && !climber) {
        a.tried = true;
        if (Math.random() < 0.35) {
          climber = a;
          a.climbing = true;
        }
      }
    }
    if (a.climbing) {
      if (!a.atFoot) {
        a.atFoot = walk(a, ladderFoot.x, ladderFoot.z, step);
      } else {
        a.x = Math.min(ladderTop.x, a.x + step * 0.55);
        a.yaw = Math.PI / 2;
        const start = a.x < midpoint.x ? ladderFoot : midpoint;
        const end = start === ladderFoot ? midpoint : ladderTop;
        const t = clamp(a.x - start.x - 0.5, 0, 1);
        a.y = elevation(start.deck) * (1 - t) + elevation(end.deck) * t;
        if (a.x === ladderTop.x) {
          a.yaw = 0;
          a.attacking = true;
        }
      }
      return;
    }
    // Project onto the truck perimeter. Deflect oncoming walkers around the nose.
    const side = 6,
      rear = 8,
      front = lowered && Math.abs(a.x) < 2.7 ? -11.9 : -10.6;
    if (scroll > step && a.z >= front && a.z < rear && Math.abs(a.x) < side)
      a.x = (Math.sign(a.x) || 1) * side;
    const distance = Math.hypot(a.x, a.z) || 1;
    const n = a.neighbors || 1;
    const vx =
      -a.x / distance + a.repelX + (0.24 * a.alignX + 0.105 * a.centerX) / n;
    const vz =
      -a.z / distance + a.repelZ + (0.24 * a.alignZ + 0.105 * a.centerZ) / n;
    // Preserve small forces near equilibrium instead of taking a full stride
    // each time the balance between pursuit and separation changes sign.
    const force = Math.hypot(vx, vz);
    const scale = force < 0.04 ? 0 : Math.min(1, (force - 0.04) / 0.96) / force;
    const response = a.neighbors ? 1 - Math.exp(-12 * dt) : 1;
    a.driftX += (vx * scale - a.driftX) * response;
    a.driftZ += (vz * scale - a.driftZ) * response;
    a.x += step * a.driftX;
    a.z += step * a.driftZ;

    // Crowd pressure can move a zombie sideways or backwards without
    // changing its target. Turn toward the truck along the shortest arc.
    let facing = Math.atan2(-a.x, -a.z);
    const dx = Math.abs(a.x) - side,
      dz = Math.max(front - a.z, a.z - rear);
    if (Math.max(dx, dz) < (striking ? 0.4 : 0.25)) {
      a.attacking = true;
      // Blend the two wall normals across corners.
      const weight = clamp(0.5 + dx - dz, 0, 1);
      facing = Math.atan2(-Math.sign(a.x) * weight, -Math.sign(a.z) * (1 - weight));
      if (dx > dz) {
        a.x = Math.sign(a.x) * Math.max(side, Math.abs(a.x));
      } else {
        a.z = a.z < 0 ? Math.min(front, a.z) : Math.max(rear, a.z);
      }
    }
    const delta = facing - a.yaw;
    a.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-8 * dt));
  }
  return { begin, advance, release };
}
