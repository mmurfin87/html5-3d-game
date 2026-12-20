import * as T from "three";
import type { Weather } from "./weather.ts";

export function storm(scene: T.Scene) {
  const seeds = Array.from({ length: 3200 }, () => [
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
  const bolt = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0xe2f5ff, fog: false, transparent: true }),
  );
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  scene.add(drops, bolt);
  const m = new T.Matrix4();
  let fall = 0,
    previous = 0;
  return (w: Weather, dt: number, travel: number, interior: boolean) => {
    drops.visible = w.strength > 0;
    bolt.visible = w.flash > 0 && !reduced.matches;
    if (w.flash > previous) {
      const points = [];
      let x = Math.random() * 22 - 13;
      for (let y = 20; y > -4; y--) {
        const next = x + Math.random() * 1.8 - 0.9;
        points.push(x, y, -39, next, y - 1, -39);
        if (y % 5 === 0) points.push(x, y, -39, x + 2, y - 3, -39);
        x = next;
      }
      bolt.geometry.dispose();
      bolt.geometry = new T.BufferGeometry();
      bolt.geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(points, 3),
      );
    }
    previous = w.flash;
    bolt.material.opacity = w.flash;
    if (!drops.visible) return;
    const snow = w.local.type === "Snow", sleet = w.local.type === "Sleet";
    fall += dt * (snow ? 2 : w.hail ? 20 : sleet ? 9 : 14);
    drops.material.color.setHex(snow ? 0xffffff : 0xd5ebff);
    drops.material.opacity = w.strength * (snow || w.hail ? 0.86 : 0.48);
    const blowing = w.local.sight.blowing;
    const width = snow ? .095 : w.hail ? 0.078 : 0.018;
    let n = 0;
    for (const [a, b, c] of seeds) {
      const x = T.MathUtils.euclideanModulo(a + w.drift, 50) - 25;
      const ground = snow && a < 15*blowing;
      const y = ground ? -4.25 + 1.7*Math.abs(Math.sin(b+fall*.6)) :
        T.MathUtils.euclideanModulo(b - fall, 28) - 4.4;
      const z = T.MathUtils.euclideanModulo(c + travel, 50) - 29;
      if (
        Math.abs(x) < 4.6 &&
        z > -9.8 &&
        z < 8 &&
        (interior || y < (z < -7.5 ? 1.8 : 6.9))
      )
        continue;
      m.makeRotationZ(snow ? Math.atan(w.wind/2) : w.hail ? fall : Math.atan(w.wind / 14));
      m.scale(size.set(width, snow ? width + .38*blowing : w.hail ? width : sleet ? .16 : .44+.22*w.strength, width));
      drops.setMatrixAt(n++, m.setPosition(x, y, z));
    }
    drops.count = n;
    drops.instanceMatrix.needsUpdate = true;
  };
}
const size = new T.Vector3();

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
