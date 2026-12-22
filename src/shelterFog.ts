import type { windowIce } from "./cold.ts";
import * as T from "three";
import { shelter } from "./exposure.ts";

// Deck floors, stairs and gangways share instanced draw calls. Classify
// fragments in truck space so a single mesh can span both sides of a door.
const volumes = shelter.map(b => `
  (all(greaterThanEqual(vHullPoint, vec3(${b.left},${b.bottom},${b.front}) - margin)) &&
   all(lessThanEqual(vHullPoint, vec3(${b.right},${b.top},${b.rear}) + margin)))`).join(" || ");

export function shelterFog(ice?:ReturnType<typeof windowIce>) {
  const indoors = { value:false };
  const patched = new WeakSet<T.Material>();
  function install(root:T.Object3D) {
    root.traverse(object=>{
      if (!(object instanceof T.Mesh)) return;
      const material:T.Material=object.material;
      if (!("fog" in material) || !material.fog || patched.has(material)) return;
      patched.add(material);
      // Keep effects such as fading paw prints, and give each its own program.
      const effect = material.onBeforeCompile;
      material.customProgramCacheKey = () => "shelter-fog "+effect.toString();
      material.onBeforeCompile = (shader,renderer)=>{
        effect.call(material,shader,renderer);
        shader.uniforms.indoors=indoors;
        shader.vertexShader = "varying vec3 vHullPoint;\n"+shader.vertexShader.replace(
          "#include <fog_vertex>",`#include <fog_vertex>
          vHullPoint = cameraPosition + mvPosition.xyz * mat3(viewMatrix);`);
        shader.fragmentShader = "varying vec3 vHullPoint; uniform bool indoors;\n"+
          shader.fragmentShader.replace("#include <fog_fragment>",`
            const vec3 margin = vec3(.12,.2,.12);
            if (!indoors || !(${volumes})) {
              #include <fog_fragment>
            }`);
      };
      if (material.userData.zone) ice?.install(material,material.userData.zone);
    });
  }
  return { indoors, install };
}
