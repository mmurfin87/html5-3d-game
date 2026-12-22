import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { pawTrail } from "../src/coatView.ts";
import { shelterFog } from "../src/shelterFog.ts";

function compile(material) {
  const shader = { uniforms: {}, ...structuredClone({
    vertexShader: T.ShaderLib.basic.vertexShader,
    fragmentShader: T.ShaderLib.basic.fragmentShader,
  }) };
  material.onBeforeCompile(shader);
  return shader;
}

test("meshes added after the truck is built can join the indoor fog", () => {
  const fog = shelterFog(), vehicle = new T.Group();
  fog.install(vehicle);
  const cat = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  vehicle.add(cat);
  fog.install(vehicle);
  const hook = cat.material.onBeforeCompile;
  assert.equal(compile(cat.material).uniforms.indoors, fog.indoors);
  fog.install(vehicle);
  assert.equal(cat.material.onBeforeCompile, hook);
});

test("indoor fog keeps the fading paw prints and their own shader program", () => {
  const fog = shelterFog(), root = new T.Group();
  pawTrail(root);
  const plain = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
  root.add(plain);
  fog.install(root);
  const prints = root.children[0].material, shader = compile(prints);
  assert.match(shader.fragmentShader, /diffuseColor\.a\*=vWet/);
  assert.match(shader.fragmentShader, /!indoors/);
  assert.notEqual(prints.customProgramCacheKey(), plain.material.customProgramCacheKey());
});
