import * as T from "three";
import { posture } from "./gait.ts";
import type { Clasp } from "./holds.ts";
import type { Zombie } from "./horde.ts";
import { crawlPose, roofSlope } from "./skitter.ts";

// The shape of a zombie or skitter, box by box. The rules visit it to learn where
// each part can be hit or crushed, and the view visits it to draw the rest.
export type Visitor = {
  draw?(at: T.Matrix4, color: number): void;
  joint?(part: number, x: number, y: number, z: number): void;
  crush?(part: number, at: T.Matrix4): boolean; // Whether that destroyed it.
};
export const blood = 0x970d21;
// Skitters are flattened to clear people under the ceilings they cross.
const skitterScale = new T.Vector3(0.42, 0.27, 0.47);
const vector = T.Vector3;
const pose = new T.Object3D();
export function place(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, pitch = 0, roll = 0) {
  pose.position.set(x, y, z);
  pose.scale.set(w, h, d);
  pose.rotation.set(pitch, yaw, roll, "YXZ");
  pose.updateMatrix();
  return pose.matrix;
}
// Where a zombie stands when drawn at `scale` times its size. A limbless one in
// use as a club keeps its place in the hands of its carrier.
export function footing(a: Zombie, scale: number) {
  const { carrier: c } = a;
  return c && scale !== 1 ? { x: c.x + (a.x - c.x) * scale, z: c.z + (a.z - c.z) * scale } : a;
}

// Place parts in a skitter's own frame.
function builder(a: Zombie, frame: T.Matrix4, visit: Visitor) {
  function plate(x: number, y: number, z: number, w: number, h: number,
    d: number, color: number, index = -1, turn = 0, pitch = 0) {
    if (index < 0 && !visit.draw) return;
    pose.position.set(x,y,z);
    pose.scale.set(w,h,d);
    pose.rotation.set(pitch,turn,0,"YXZ");
    pose.updateMatrix();
    pose.matrix.premultiply(frame);
    visit.draw?.(pose.matrix, color);
    if (index < 0) return;
    const e = pose.matrix.elements;
    visit.joint?.(index, e[12], e[13], e[14]);
    visit.crush?.(index, pose.matrix);
  }
  // Orient each segment along its local Z axis between the two joints.
  function bone(x: number, y: number, z: number, u: number, v: number,
    w: number, width: number, color: number, index = -1) {
    const dx = u-x, dy = v-y, dz = w-z;
    plate((x+u)/2, (y+v)/2, (z+w)/2, width, width, Math.hypot(dx,dy,dz),
      color, index, Math.atan2(dx,dz), -Math.atan2(dy,Math.hypot(dx,dz)));
  }
  return { plate, bone };
}

// Clinging to someone's back, in their frame: feet at zero, facing -Z. Four
// pairs of legs meet across the chest and the jaws reach over the crown.
function clasped(a: Zombie, visit: Visitor, { frame, wrap, snap, time }: Clasp) {
  const { plate, bone } = builder(a,frame,visit);
  const shell = a.wounded ? blood : 0x292332, joint = 0x674339, ivory = 0xe0c398;
  const open = 1-wrap, gape = 1-snap;
  plate(0,.6,.36,.36,.42,.2,shell,0);
  plate(0,.32,.39,.26,.2,.22,joint);
  const y = 1.19-.08*snap, z = .11-.07*snap;
  bone(0,.76,.37,0,y,.27,.17,joint);
  plate(0,y,z,.32,.17,.34,joint,1);
  plate(0,y+.09,z+.03,.35,.06,.27,shell);
  for (const s of [-1,1]) {
    plate(s*.065,y+.03,z-.18,.07,.065,.03,0xff612b);
    plate(s*.135,y+.06,z-.18,.04,.04,.03,0xffb344);
    // Sickles sweep down past the ears and cross in front of the throat.
    const wide = s*(.23+.17*gape), low = s*(.2+.16*gape);
    bone(s*.13,y-.03,z-.05,wide,y-.13,-.12,.08,joint);
    bone(wide,y-.13,-.12,low,y-.33,-.22,.065,ivory);
    bone(low,y-.33,-.22,s*(.24*gape-.03),y-.37,-.3,.045,ivory);
    for (let i=0;i<4;i++) {
      const index = 2+i*2+Number(s>0);
      if (a.missing & (1 << index)) continue;
      const h = .29+.14*i, squeeze = .02*Math.sin(time*7+i*1.9+s);
      const flail = open*.12*Math.sin(time*31+i*2.4+s);
      const knee = s*(.39+.27*open+squeeze), bend = s*(.29+.42*open);
      const rise = h+.09+.22*open+flail, reach = -.21-.16*open;
      bone(s*.15,.45+.09*i,.34,knee,rise,.1,.075,joint,index);
      bone(knee,rise,.1,bend,h+.02+flail,reach,.06,shell);
      bone(bend,h+.02+flail,reach,s*(.52*open-.05),h-.05,-.27-.3*open,.045,ivory);
    }
  }
}

function skitter(a: Zombie, visit: Visitor) {
  if (a.clasp) return clasped(a,visit,a.clasp);
  const fold = a.tuck * (1-a.fall);
  const lie = crawlPose({...a,surface:a.surface*(1-a.fall)});
  if (a.pose) lie.slerp(new T.Quaternion().setFromAxisAngle(new vector(0,1,0),a.yaw),a.fall);
  const frame = new T.Matrix4().makeRotationFromQuaternion(lie);
  if (a.flight) frame.premultiply(new T.Matrix4().makeRotationAxis(
    new vector(Math.cos(a.yaw),0,-Math.sin(a.yaw)),a.flight.age*4));
  frame.scale(skitterScale);
  if (a.deck===2 && a.surface===Math.PI && !a.fall)
    frame.premultiply(new T.Matrix4().makeRotationZ(-Math.sign(a.x)*Math.atan(roofSlope)));
  if (a.leap?.rolling)
    frame.multiply(new T.Matrix4().makeRotationX(Math.PI*(-.5+2.5*a.leap.elapsed/.62)));
  const bound = a.hop/.38;
  frame.setPosition(a.x,a.y+a.rise+3.2*bound*(1-bound),a.z);
  const shell = 0x292332, joint = 0x674339, ivory = 0xe0c398;
  const live = 1 - a.fall;
  const snap = a.strike * Math.max(0, Math.sin(a.cycle * 11)) ** 5;
  const twitch = Math.sin(a.cycle * 64) * Math.max(0, Math.sin(a.cycle * 16)) ** 8;
  const belly = 0.12 + live * (0.34 + 0.04 * Math.sin(a.phase * 2) + snap * 0.18);
  const { plate, bone } = builder(a,frame,visit);
  plate(0, 0.006, 0, 1.06, 0.01, 1.18, 0x332933);
  plate(0, belly, -0.1, 0.71, 0.26+0.2*live, 0.81, a.wounded ? blood : shell, 0);
  const neck = belly + live * (0.05 + twitch*0.085);
  const reach = 0.43 + snap*(0.32-0.29*fold);
  plate(0, neck, reach, 0.49, 0.34, 0.45, joint, 1);
  for (const s of [-1, 1]) {
    if (!a.delay) {
      plate(s*0.09, neck+0.04, reach+0.23, 0.095, 0.085, 0.04, 0xff612b);
      plate(s*0.185, neck+0.09, reach+0.23, 0.05, 0.05, 0.04, 0xffb344);
    }
    // Sickle jaws flare outward, then cross and pull toward the throat.
    const gape = live*(0.29 + 0.05*twitch - 0.28*snap);
    const bend = s*(0.22+gape);
    const bite = neck + fold*(0.36+0.25*snap);
    bone(s*0.18,neck,reach+0.09,bend,bite,reach+0.32,0.16,joint);
    bone(bend,bite,reach+0.32,s*(0.13+gape),bite,reach+0.6,0.125,ivory);
    bone(s*(0.13+gape),bite,reach+0.6,s*(gape-0.06),
      bite+fold*0.15-0.14*(1-fold),reach+0.51,0.075,ivory);
    for (let i = 0; i < 4; i++) {
      const index = 2+i*2+Number(s>0);
      if (a.missing & (1 << index)) continue;
      const beat = a.phase + i*2.8 + (s>0 ? Math.PI : 0);
      const lift = live*Math.max(0, Math.sin(beat));
      const spread = (i-1.5)*0.64;
      const knee = s*(0.84-0.18*Math.abs(spread));
      const high = belly + live*(0.37+lift*0.17+(i===3 ? twitch*0.12 : 0));
      const swing = spread*0.69 + live*0.13*Math.cos(beat);
      bone(s*0.23, belly, spread*0.28, knee, high, swing, 0.13, joint, index);
      bone(knee, high, swing, knee*1.58, 0.04+lift*0.27,
        spread+live*0.26*Math.cos(beat), 0.085, shell);
    }
  }
}

// Where shots can hit it, for someone who sees zombies drawn at this scale.
export function spots(a: Pick<Zombie, "skitter" | "centers">, scale: number): T.Vector3[] {
  if (scale === 1 || a.skitter) return a.centers;
  const at = a.centers.map((c) => c.clone());
  shape(a as Zombie, { joint: (part, x, y, z) => { at[part].set(x, y, z); } }, scale);
  return at;
}

export function shape(a: Zombie, visit: Visitor, scale = 1) {
  if (a.skitter) return skitter(a, visit);
  const size = a.size * scale, { yaw } = a, sin = Math.sin(yaw), cos = Math.cos(yaw);
  const body = posture(a);
  // A club is stiff, and goes wherever its carrier swings it.
  const { lift, tilt: pitched, roll: loll, side: sway } = a.carrier ? { lift: a.pivot, tilt: a.hunch, roll: 0, side: 0 } : body;
  const tilt = a.flight ? a.flight.age * 4 : pitched;
  const jaw = a.carrier ? 0.24 : body.jaw;
  const { x: ax, z: az } = footing(a, scale), y = a.y + a.rise + size * lift;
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
    if (index < 0 && !visit.draw) return;
    // Keep the face looking forward while the torso pitches down.
    if (height > 1.5 && loll) {
      const dx = side - 0.04, dy = height - 1.6;
      side = 0.04 + dx * Math.cos(loll) - dy * Math.sin(loll);
      height = 1.6 + dx * Math.sin(loll) + dy * Math.cos(loll);
      roll += loll;
    }
    if (height > 1.5 && !a.delay && !a.flight && !a.carrier) {
      const dy = height - 1.68,
        dz = front - 0.14;
      height = 1.68 + dy * Math.cos(tilt) + dz * Math.sin(tilt);
      front = 0.14 * (1 - a.fall) + dz * Math.cos(tilt) - dy * Math.sin(tilt);
      pitch -= tilt;
    }
    const up = height - 1.12;
    height = size * (up * Math.cos(tilt) - front * Math.sin(tilt));
    front = size * (up * Math.sin(tilt) + front * Math.cos(tilt) + body.thrust);
    side = size * (side + sway);
    pitch += tilt;
    const x = ax + side * cos + front * sin,
      z = az - side * sin + front * cos;
    if (index >= 0) visit.joint?.(index, x, y + height, z);
    if (index >= 0 && a.crushed & (1 << index)) return;
    if (!visit.draw && !visit.crush) return;
    place(x, y + height, z, w * size, h * size, d * size, yaw, pitch, roll);
    if (index >= 0 && visit.crush?.(index, pose.matrix)) return;
    visit.draw?.(pose.matrix, color);
  }
  part(0, 1.12, 0, 0.59, 0.73, 0.36, a.wounded ? blood : a.shirt, 0, 0.16);
  part(0.04, 1.68, 0.14, 0.44, 0.45, 0.42, a.face, 1, 0.12, 0.16);
  if (!(a.crushed & 2)) part(0.04, 1.56, 0.354, 0.26, jaw, 0.04, 0x42151a);
  if (!(a.crushed & 1)) part(-0.13, 1.27, 0.19, 0.16, 0.23, 0.04, blood);
  for (const s of [-1, 1]) {
    if (!(a.crushed & 2))
      part(0.04 + s * 0.105, 1.73, 0.355, 0.075, 0.055, 0.04, 0xffd143);
    const arm = s === 1 ? 2 : 3,
      leg = arm + 2;
    if (!(a.missing & (1 << arm))) {
      const lift = body.arm(s);
      part(
        s * body.spread,
        1.34 - 0.39 * Math.cos(lift),
        0.06 + 0.39 * Math.sin(lift),
        0.19,
        0.84,
        0.2,
        a.face,
        arm,
        -lift,
      );
      if (!(a.crushed & (1 << arm)))
        part(
          s * body.spread,
          1.34 - 0.1 * Math.cos(lift),
          0.06 + 0.1 * Math.sin(lift),
          0.22,
          0.3,
          0.23,
          a.shirt,
          -1,
          -lift,
        );
    } else if (!(a.crushed & (1 << arm)))
      part(s * 0.3, 1.32, 0.04, 0.09, 0.19, 0.22, blood);
    if (!(a.missing & (1 << leg)))
      part(
        s * 0.16,
        0.85 - 0.42 * Math.cos(body.leg(s)),
        0.42 * Math.sin(body.leg(s)),
        0.24,
        0.83,
        0.29,
        0x292833,
        leg,
        -body.leg(s),
      );
  }
  if (!visit.draw) return;
  if (a.crushed & 1) visit.draw(place(ax, a.y + a.rise + 0.045, az, 0.59 * size, 0.14 * size, 0.73 * size, yaw), blood);
  if (!a.flight && !a.carrier && !a.under && !a.haul && a.crushed !== 63)
    visit.draw(place(ax, a.y + a.rise + 0.003, az, 0.88 * size, 0.01, 0.53 * size, yaw), 0x392e30);
}
