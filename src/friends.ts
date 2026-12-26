import * as T from "three";
import { cabItems } from "./furniture.ts";
import { bedOf } from "./beds.ts";
import { sofaOf } from "./lounge.ts";
import { bodyScale, elevation, eyeScale, seatDrop, outfit, person } from "./model.ts";
import { gone, lieInBed, perish } from "./passing.ts";
import type { Player } from "./player.ts";
import { feet } from "./stance.ts";
import type { Voyage } from "./voyage.ts";

// Draws the other players aboard or beside one vehicle.

const jackets = [[0x3f7fd1, 0x5b9cf0], [0x4c9a5b, 0x67bd78], [0x9a58c7, 0xb77ee0], [0xd0a02c, 0xeec04f], [0x2f9c9c, 0x4fc4c0], [0xc7506f, 0xe5718e]];
const wear = ({ id }: Player) => {
  const [shirt, sleeve] = jackets[Number(id.slice(1)) % jackets.length];
  return { ...outfit, shirt, sleeve };
};
function nameTag() {
  const canvas = document.createElement("canvas"), texture = new T.CanvasTexture(canvas);
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, transparent: true }));
  sprite.renderOrder = 90;
  let shown = "";
  return {
    sprite,
    write(name: string) {
      if (name === shown) return;
      shown = name;
      const ctx = canvas.getContext("2d")!, font = "600 40px system-ui, sans-serif";
      ctx.font = font;
      canvas.width = Math.ceil(ctx.measureText(name).width) + 40;
      canvas.height = 60;
      ctx.font = font;
      ctx.fillStyle = "#10272dcc";
      ctx.beginPath();
      ctx.roundRect(0, 0, canvas.width, canvas.height, 30);
      ctx.fill();
      ctx.fillStyle = "#fff4cf";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(name, canvas.width / 2, 32);
      texture.dispose();
      texture.needsUpdate = true;
      sprite.scale.set(0.19 * canvas.width / canvas.height, 0.19, 1);
    },
  };
}
type Friend = ReturnType<typeof person> & { tag: ReturnType<typeof nameTag>; gun: T.Mesh; phase: number; stir: number; last?: { x: number; y: number; z: number } };

export function friends(vehicle: T.Group, voyage: Voyage, me: Player) {
  const models = new Map<string, Friend>();
  const others = () => voyage.riders.filter((r) => r.player !== me);
  let eyes = false;
  function model(player: Player) {
    let friend = models.get(player.id);
    if (!friend) {
      const gun = new T.Mesh(new T.BoxGeometry(0.06, 0.09, 0.62), new T.MeshStandardMaterial({ color: 0x30373b }));
      gun.position.set(0.1, 0.6, -0.42);
      models.set(player.id, friend = { ...person(wear(player)), tag: nameTag(), gun, phase: 0, stir: 0 });
      friend.actor.add(gun);
      friend.actor.traverse((o) => { if (o instanceof T.Mesh && !o.material.transparent) o.castShadow = o.receiveShadow = true; });
      vehicle.add(friend.actor, friend.tag.sprite);
    }
    return friend;
  }
  function pose(rider: ReturnType<typeof others>[number], dt: number) {
    const { player, walker } = rider, { controls: { look, move }, loadout, struggle: { active, elapsed, lost } } = player, friend = model(player), { actor, limbs, spade, tag } = friend;
    const seat = walker.vehicle.seats.seat(player.id), sofa = sofaOf(seat), bed = bedOf(seat, walker.structure.plan), scale = bodyScale * (eyes ? eyeScale : 1);
    const mount = seat?.startsWith("gun:") ? voyage.battery.stations[Number(seat.slice(4))] : undefined;
    const at = feet(walker), { last } = friend;
    friend.last = at;
    const went = last ? Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) / dt : 0;
    friend.stir += (Number(!seat && went > .25 && went < 20) - friend.stir) * (1 - Math.exp(-15 * dt));
    friend.phase += dt * (went > 3.6 ? 20 : 13);
    actor.scale.setScalar(scale);
    friend.shadow.visible = true;
    actor.position.set(at.x, at.y + 0.045, at.z);
    actor.rotation.set(0, mount ? mount.site.yaw + mount.aim.y : look.yaw, 0);
    const sitting = seat === "driver" || !!sofa;
    if (seat === "driver") {
      actor.position.set(cabItems.seat.x, 0.2 - seatDrop, cabItems.seat.z - 0.09);
      actor.rotation.y = 0;
    } else if (sofa) {
      actor.position.set(sofa.x, elevation(sofa.deck) + 0.3 - seatDrop, sofa.z);
      actor.rotation.y = sofa.yaw;
    }
    friend.gun.visible = !!loadout.drawn && !seat && !active && !lost;
    const digging = move.dig && !seat, swing = Math.sin(friend.phase) * friend.stir * (went > 3.6 ? .8 : .57);
    for (const { leg, arm, s } of limbs) {
      const a = sitting ? 1.45 : s * swing;
      leg.rotation.x = a;
      leg.position.y = sitting ? 0.41 : 0.43 - Math.cos(a) * 0.215;
      leg.position.z = sitting ? -0.22 : -Math.sin(a) * 0.21;
      // Hands on a gun, a weapon, the wheel or a shovel.
      const lift = mount || friend.gun.visible ? 1.3 : seat === "driver" ? .9 : digging ? .75 + .35 * Math.sin(friend.phase * .7) : -s * swing;
      arm.rotation.x = lift;
      arm.position.z = -Math.sin(lift) * 0.16;
    }
    if (bed) lieInBed(friend, bed);
    if (active) {
      // Stagger about, reaching for whatever is on their head.
      actor.rotation.set(.12 * Math.sin(elapsed * 3.1), look.yaw + .2 * Math.sin(elapsed * 2.3), .13 * Math.sin(elapsed * 5.2), "YXZ");
      for (const { arm, s } of limbs) {
        const lift = 2.6 + .25 * Math.sin(elapsed * 17 + 2 * s);
        arm.rotation.x = lift;
        arm.position.set(arm.position.x, .7575 - .1775 * Math.cos(lift), -.1775 * Math.sin(lift));
      }
    } else if (lost) perish(friend, lost.elapsed, lost);
    spade.visible = digging;
    tag.write(player.name);
    tag.sprite.position.set(actor.position.x, actor.position.y + (bed ? .5 : 1.3 * scale), actor.position.z);
  }
  return {
    step(dt: number, firstPerson: boolean) {
      eyes = firstPerson;
      for (const rider of others()) pose(rider, dt);
    },
    visibility(levels: T.Group[], camera: T.Camera) {
      for (const [id, { actor, tag, last }] of models) {
        const rider = voyage.riders.find((r) => r.player.id === id), height = rider?.walker.height ?? 0;
        // Never fill the view from inside someone standing on the same cell.
        const inside = eyes && Math.hypot(camera.position.x - actor.position.x, camera.position.z - actor.position.z) < 0.4 &&
          Math.abs(camera.position.y - actor.position.y) < 1.6;
        const aloft = !!rider?.player.struggle.lost?.flight;
        actor.visible = tag.sprite.visible = !!rider && !!last && !inside && !gone(rider.player.struggle.lost) && (aloft || height < 0 || !!levels[Math.min(3, Math.floor(height))]?.visible);
        if (!rider) models.get(id)!.last = undefined;
      }
    },
    get names() { return others().map((r) => r.player.name); },
  };
}
