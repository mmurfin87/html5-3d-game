import * as T from "three";
import { roadHeight } from "./exterior.ts";

export function strikeDust(scene: T.Scene) {
  // Soft edges let overlapping earth-coloured puffs form a continuous ring.
  const pixels = new Uint8Array(32*32*4).fill(255);
  for (let i=0; i<1024; i++) {
    const r = Math.hypot(i%32-15.5, (i>>5)-15.5)/16;
    pixels[i*4+3] = 255*(1-T.MathUtils.smoothstep(r,.1,1));
  }
  const map = new T.DataTexture(pixels,32,32);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const puffs = Array.from({length:32}, (_,i) => {
    const sprite = new T.Sprite(new T.SpriteMaterial({
      map, color:i%2 ? 0xb39a79 : 0x89735f, depthWrite:false,
    }));
    sprite.visible = false;
    scene.add(sprite);
    return {sprite, velocity:new T.Vector3(), age:2};
  });
  let next = 0;
  return {
    erupt(x:number,z:number) {
      for (let i=0; i<16; i++) {
        const p = puffs[next++ % puffs.length];
        const angle = i*2.399963, speed = 3+i%5;
        p.age = 0;
        p.sprite.position.set(x,roadHeight+.22,z);
        p.velocity.set(speed*Math.cos(angle),1+i%4,speed*Math.sin(angle));
      }
    },
    step(dt:number,scroll:number,motion?:T.Matrix4) {
      for (const p of puffs) {
        if (p.age>=1.6) continue;
        p.age += dt;
        const {sprite,velocity,age} = p;
        if (motion) {
          sprite.position.applyMatrix4(motion);
          const speed = velocity.length();
          velocity.transformDirection(motion).multiplyScalar(speed);
        } else sprite.position.z += scroll;
        sprite.position.addScaledVector(velocity,dt);
        velocity.multiplyScalar(Math.exp(-1.6*dt));
        sprite.visible = age<1.6;
        sprite.scale.setScalar(1+3*Math.sqrt(age));
        sprite.material.opacity = .7*(1-age/1.6)**2;
      }
    }
  };
}
