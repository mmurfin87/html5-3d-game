import { funnelRadius } from "./weatherProjection.ts";
import * as T from "three";

// Ground-level occlusion beneath the rotating column. Fade with the plume,
// retaining just a hint of the footprint when terrain detail disappears.
export function tornadoShadow(group: T.Group) {
  const material = new T.MeshBasicMaterial({
    color: 0x100e12, transparent: true, depthWrite: false,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 footprint;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        footprint = uv * 2. - 1.;
      `);
    shader.fragmentShader = "varying vec2 footprint;\n" +
      shader.fragmentShader.replace("#include <fog_fragment>", `
        float r = length(footprint);
        gl_FragColor.a *= .35 * (1. - smoothstep(.05, .42, r))
                        + .65 * (1. - smoothstep(0., 1., r));
        #ifdef USE_FOG
          gl_FragColor.a *= 1. - .7 * smoothstep(fogNear, fogFar, vFogDepth);
        #endif
      `);
  };
  const footprint = new T.Mesh(new T.PlaneGeometry(funnelRadius*4, funnelRadius*4), material);
  footprint.rotation.x = -Math.PI / 2;
  // Clear the road markings and the maximum rendered ground snow.
  footprint.position.y = .11;
  footprint.renderOrder = -1;
  group.add(footprint);
  return (plume: number) => {
    footprint.visible = plume > 0;
    material.opacity = .54 * plume;
  };
}
