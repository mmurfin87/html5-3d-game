import type { Listener } from "./acoustics.ts";
import { hazards } from "./hazards.ts";
import * as T from "three";
import type { Weather } from "./weather.ts";

export function storm(scene: T.Scene) {
  const seeds = Array.from({ length: 9600 }, () => [
    Math.random() * 50,
    Math.random() * 28,
    Math.random() * 50,
  ]);
  const drops = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({
      color: 0xd5ebff,
      transparent: true,
      depthWrite: false,
    }),
    seeds.length,
  );
  drops.frustumCulled = false;
  const severe = hazards(scene);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  scene.add(drops);
  const m = new T.Matrix4();
  let fall = 0;
  return (w: Weather, groundSnow: number, dt: number, travel: number, cutaway: boolean, ear: Listener, camera: T.Camera, around = still, sheltered?: (x: number, z: number) => boolean) => {
    drops.visible = w.strength > 0;
    severe(w,travel*1.8,reduced.matches,groundSnow,ear,dt,camera);
    if (!drops.visible) return;
    const snow = w.local.type === "Snow", sleet = w.local.type === "Sleet";
    fall += dt * (snow ? 2 : w.hail ? 20 : sleet ? 9 : 14);
    drops.material.color.setHex(snow ? 0xffffff : 0xd5ebff);
    drops.material.opacity = w.strength * (snow || w.hail ? 0.86 : 0.48);
    const blowing = w.local.sight.blowing;
    const width = snow ? .095 : w.hail ? 0.078 : 0.018;
    let n = 0;
    const extra = snow ? 6400 : w.local.type==="Rain" ? 1600 : 0;
    const count = 3200 + Math.round(extra*w.strength);
    // Snow and hail are drawn large enough to read from the far camera.
    // Within reach of the eye they shrink, or each one would be a plank.
    const eye = snow || w.hail ? camera.getWorldPosition(view) : undefined;
    for (let i=0; i<count; i++) {
      const [a,b,c] = seeds[i];
      const x = T.MathUtils.euclideanModulo(a + w.drift - around.x, 50) - 25 + around.x;
      const ground = snow && a < 15*blowing;
      const y = ground ? -4.25 + 1.7*Math.abs(Math.sin(b+fall*.6)) :
        T.MathUtils.euclideanModulo(b - fall, 28) - 4.4 + (snow && ground ? 0 : around.y);
      const z = T.MathUtils.euclideanModulo(c + travel - around.z, 50) - 29 + around.z;
      if (
        Math.abs(x) < 4.6 &&
        z > -9.8 &&
        z < 8 &&
        (cutaway || y < (z < -7.5 ? 2.15 : 7.2))
      )
        continue;
      if (sheltered?.(x, z)) continue;
      m.makeRotationZ(snow ? Math.atan(w.wind/2) : w.hail ? fall : Math.atan(w.wind / 14));
      m.scale(size.set(width, snow ? width + .38*blowing : w.hail ? width : sleet ? .16 : .44+.22*w.strength, width));
      if (eye) m.scale(size.setScalar(nearScale(Math.hypot(x-eye.x, y-eye.y, z-eye.z))));
      drops.setMatrixAt(n++, m.setPosition(x, y, z));
    }
    drops.count = n;
    drops.instanceMatrix.needsUpdate = true;
  };
}
const size = new T.Vector3(), view = new T.Vector3();
// Holds a flake to about the size it shows at ten units away.
export const nearScale = (distance: number) => Math.min(1, Math.max(.06, distance/10));
const still = { x: 0, y: 0, z: 0 };

// A pane attached to the glass keeps the dashboard and side views unobscured.
export function windshield(root: T.Group) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const uniforms = { flow: {value:0}, wet: {value:0}, glare: {value:0} };
  const pane = new T.Mesh(new T.PlaneGeometry(3.96,1.42),new T.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms,
    vertexShader: `varying vec2 paneUV;
      void main(){paneUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 paneUV;
      uniform float flow, wet, glare;
      float trails(vec2 uv, float scale){
        float x = (uv.x + .012*uv.y)*scale;
        float seed = fract(sin(floor(x)*53.2)*573.21);
        float y = fract(uv.y*2.3 + flow*(.25+seed) + seed*45.);
        float dx = abs(fract(x)-.5-.18*sin(uv.y*13.+seed*6.));
        return (1.-smoothstep(.01,.12,dx))*(1.-smoothstep(.0,.48,y))*seed;
      }
      void main(){
        float streak = trails(paneUV,84.)+trails(paneUV,157.);
        gl_FragColor=vec4(.69,.83,.96,wet*(.04+.68*streak+glare*.12*(1.-paneUV.y)));
      }`,
  }));
  pane.position.set(-1.5,.76,-9.50);
  pane.renderOrder = 3;
  root.add(pane);
  return (w: Weather, seated: boolean, lights: boolean) => {
    pane.visible = seated && w.strength>0 && w.local.type!=="Snow";
    uniforms.wet.value = w.strength;
    uniforms.glare.value = Number(lights);
    uniforms.flow.value = reduced.matches ? 0 : w.elapsed;
  };
}
