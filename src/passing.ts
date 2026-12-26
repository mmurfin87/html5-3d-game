import * as T from "three";
import { alongBed, type Bed, type bedOf } from "./beds.ts";
import { clearFlight } from "./birds.ts";
import { bodyScale, elevation, type person } from "./model.ts";
import { directions } from "./staircase.ts";
import type { Loss } from "./struggle.ts";
import { verticalMetres } from "./worldScale.ts";

// What a player sees from losing a struggle until they are awake in bed. After a
// boarder, the camera draws back from the body to the view of the whole vehicle, then
// comes in again to the bed. After an eagle, it watches from the deck as they are
// carried away, and fades to black and back.

const panSeconds = 3.5, fadeSeconds = 1.8;
const smooth = T.MathUtils.smoothstep;
export type Eye = { at: T.Vector3; turn: T.Quaternion; fov: number };
type Figure = Pick<ReturnType<typeof person>, "actor" | "limbs">;
type Sleeper = Pick<ReturnType<typeof person>, "actor" | "limbs" | "shadow">;
const up = new T.Vector3(0, 1, 0);

export class Passing {
  readonly by: Loss["by"];
  readonly fades: boolean;
  awake = false;
  #time = 0;
  #from?: Eye; // Their own eyes, as it began.
  #body?: T.Vector3;
  #stand?: T.Vector3; // Where the camera watches an eagle from.
  // Without the long camera moves, everything fades.
  constructor(by: Loss["by"], still = false) {
    this.by = by;
    this.fades = by === "eagle" || still;
  }
  step(dt: number, lost?: Loss) {
    if (lost) this.#time = lost.elapsed;
    else if (this.awake) this.#time += dt;
    else {
      this.awake = true;
      this.#time = 0;
    }
  }
  get done() { return this.awake && this.#time >= (this.fades ? fadeSeconds : panSeconds); }
  // Whether to draw the vehicle from outside.
  get outside() { return !this.awake || !this.fades && !this.done; }
  get darkness() {
    if (!this.fades) return 0;
    return this.awake ? 1 - smooth(this.#time, .25, fadeSeconds) : smooth(this.#time, 3.7, 4.8);
  }
  // How far the camera has drawn back, from their eyes to the whole vehicle.
  get back() {
    return this.awake ? 1 - smooth(this.#time, 0, panSeconds) : smooth(this.#time, .3, 4.8);
  }
  // Pose the body, wherever it is. `actor` stands at their feet.
  pose({ actor, limbs, shadow }: Sleeper, lost: Loss | undefined, bed: ReturnType<typeof bedOf>) {
    if (this.awake) {
      if (bed) lieInBed({ actor, limbs, shadow }, bed);
      // Never show the inside of their own head.
      actor.visible = this.outside && this.back > .3;
      return;
    }
    actor.visible = !gone(lost);
    perish({ actor, limbs }, this.#time, lost);
  }
  // Move a camera that is already showing the view of the whole vehicle. `eye` is
  // what the player would see for themselves.
  film(camera: T.PerspectiveCamera, eye: Eye, body: T.Vector3) {
    this.#from ??= eye;
    this.#body ??= body.clone();
    if (this.by === "eagle" && !this.awake) return this.#watch(camera, body);
    if (this.fades && this.awake) return;
    const near = this.awake ? eye : this.#from, k = this.back;
    const wide = { at: camera.position.clone(), turn: camera.quaternion.clone(), fov: camera.fov };
    // Draw back at head height, then out through the side of the vehicle, going faster
    // the further out it is. Straight up would only show the insides of floors.
    const { at } = near, away = wide.at.clone().sub(at).setY(0), span = Math.max(1, away.length());
    const gone = (1 + span) ** k - 1, along = gone / span, rise = .3 * smooth(k, 0, .3);
    camera.position.copy(at).addScaledVector(away, along);
    camera.position.y += rise + (wide.at.y - at.y - rise) * along;
    // Look down at them first, then at the vehicle.
    const lying = at.clone().addScaledVector(away, -.02 / span).setY(at.y - (this.awake ? .3 : 1.15));
    const down = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(camera.position, lying, up));
    camera.quaternion.copy(near.turn).slerp(down, smooth(k, 0, .14)).slerp(wide.turn, smooth(k, .4, 1));
    camera.fov = T.MathUtils.lerp(near.fov, wide.fov, smooth(k, 0, .6));
  }
  #watch(camera: T.PerspectiveCamera, body: T.Vector3) {
    const start = this.#body!, chest = start.clone().setY(start.y + 1), gone = body.clone().sub(start);
    if (!this.#stand) {
      // Eagles leave straight out from the vehicle. Hang out over the side, looking back
      // at it, for them to fly past.
      const out = new T.Vector3(start.x, 0, start.z * .62);
      if (out.lengthSq() < 1) out.set(1, 0, 0);
      out.normalize();
      const side = new T.Vector3(-out.z, 0, out.x);
      const spots = [8, 6, 4, 2, 0].flatMap((far) => [1, -1].map((s) =>
        chest.clone().addScaledVector(side, 4.5 * s).addScaledVector(out, far).setY(start.y + 2.4)));
      this.#stand = spots.find((spot) => clearFlight(spot, chest)) ?? spots.at(-2)!;
    }
    // Drift after them, and close in as they shrink into the distance.
    camera.position.copy(this.#stand).addScaledVector(gone, .12);
    camera.lookAt(body.x, body.y + .9, body.z);
    camera.fov = T.MathUtils.lerp(56, 34, smooth(this.#time, .6, 4.8));
  }
}

// Carried out of sight.
export const gone = (lost: Loss | undefined) => lost?.flight?.phase === "gone";
// Someone who did not get loose, this long ago. `actor` stands at their feet.
export function perish({ actor, limbs }: Figure, time: number, lost?: Loss) {
  const flight = lost?.flight;
  if (!flight || flight.phase === "fall" && flight.offset.y <= 0) return collapse({ actor, limbs }, time);
  flight.stance(actor);
  flail(limbs, flight.elapsed);
}
function flail(limbs: Figure["limbs"], t: number) {
  for (const { leg, arm, s } of limbs) {
    swing(leg, .43, .215, .3 * Math.sin(t * 4 + s));
    swing(arm, .7575, .1775, .35 + .3 * Math.sin(t * 3 + 2 * s));
  }
}
// Turn an arm or a leg about its upper end.
function swing(limb: T.Object3D, top: number, half: number, angle: number) {
  limb.rotation.x = angle;
  limb.position.y = top - half * Math.cos(angle);
  limb.position.z = -half * Math.sin(angle);
}
// Their knees go, and they fall flat where they stood.
function collapse({ actor, limbs }: Figure, time: number) {
  const fall = Math.min(1, time / .75) ** 2, { y } = actor.rotation;
  actor.rotation.x = Math.PI / 2 * fall;
  actor.position.x -= .5 * fall * Math.sin(y);
  actor.position.z -= .5 * fall * Math.cos(y);
  actor.position.y += .2 * fall;
  for (const { leg, arm, s } of limbs) {
    swing(leg, .43, .215, .5 * Math.sin(Math.PI * fall) * (s > 0 ? 1 : .6));
    swing(arm, .7575, .1775, (s > 0 ? .5 : .2) * fall);
  }
}
// Face up along the bed, with their head on the pillow. A unit of height is more than a
// metre and a cell is one, so someone lying down is stretched to be as long as they are tall.
export function lieInBed({ actor, limbs, shadow }: Sleeper, bed: Bed) {
  const dir = directions[bed.heading], feet = alongBed(bed, .42 - 1.035 * bodyScale * verticalMetres);
  actor.scale.set(bodyScale, bodyScale * verticalMetres, bodyScale / verticalMetres);
  actor.rotation.set(Math.PI / 2, Math.atan2(dir.x, dir.z), 0, "YXZ");
  actor.position.set(feet.x, elevation(bed.deck) + .64, feet.z);
  shadow.visible = false; // It is drawn at their feet.
  for (const { leg, arm } of limbs) {
    swing(leg, .43, .215, 0);
    swing(arm, .7575, .1775, 0);
  }
}
