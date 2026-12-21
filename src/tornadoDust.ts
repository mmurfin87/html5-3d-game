import * as T from "three";

// One instanced draw. Each puff starts at the road, widens as it spirals
// outward, then fades before restarting. All distances are in funnel space.
export function tornadoDust() {
  const geometry = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry(1,1);
  geometry.setIndex(quad.index);
  geometry.setAttribute("position",quad.attributes.position);
  geometry.instanceCount = 96;
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    clock: {value:0}, density: {value:0}, wet: {value:0}, snow: {value:0},
  };
  const material = new T.ShaderMaterial({
    uniforms, fog:true, transparent:true, depthWrite:false,
    vertexShader: `
      #include <fog_pars_vertex>
      uniform float clock;
      varying vec2 point;
      varying float opacity;
      void main() {
        float id = float(gl_InstanceID);
        float seed = fract(id*.75487766);
        float age = fract(id*.618034 + clock*(.21+.15*seed));
        float angle = id*2.4 + age*1.2 + clock*.28;
        float radius = 7. + age*(3.+5.*seed);
        // Interleave small eddies with broad, low billows.
        float fine = mod(id,2.);
        float size = (2. + age*5. + seed*2.)*(1.-.58*fine);
        float lift = age*age*(1.+9.*fract(id*.321)) + fine*age*3.;
        vec3 center = vec3(cos(angle)*radius,lift,sin(angle)*radius);
        vec4 mvPosition = modelViewMatrix*vec4(center,1.);
        float scale = length(modelViewMatrix[0].xyz);
        mvPosition.xy += vec2(position.x*1.6,position.y+.45)*size*scale;
        point = position.xy*2.;
        opacity = (1.+fine*.85)*smoothstep(0.,.18,age)*(1.-smoothstep(.48,1.,age));
        gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float density, wet, snow;
      varying vec2 point;
      varying float opacity;
      void main() {
        vec2 edge = point + .08*sin(point.yx*7.+opacity*5.);
        float soft = 1.-smoothstep(.025,1.,dot(edge,edge));
        float haze = smoothstep(fogNear,fogFar,vFogDepth);
        // Use the current horizon as ambient light. Airborne dust retains
        // a little contrast after solid debris has disappeared into fog.
        vec3 tint = mix(vec3(.63,.45,.32),vec3(.60,.66,.72),wet);
        vec3 dust = fogColor*mix(tint,vec3(1.25,1.30,1.4),snow);
        gl_FragColor = vec4(mix(dust,fogColor,.36*haze),
          density*soft*opacity*(1.-.48*haze));
      }`,
  });
  const mesh = new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  mesh.renderOrder=1;
  return {mesh,uniforms};
}

// Translucent, wind-sheared curtains around the vortex. A broad veil
// persists when individual falling streaks become too small to resolve.
export function rainCurtain() {
  const geometry = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry(1,1);
  geometry.setIndex(quad.index);
  geometry.setAttribute("position",quad.attributes.position);
  geometry.instanceCount=24;
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    clock:{value:0}, density:{value:0},
  };
  const material=new T.ShaderMaterial({
    uniforms, fog:true, transparent:true, depthWrite:false,
    vertexShader:`
      #include <fog_pars_vertex>
      uniform float clock;
      varying vec2 point;
      varying float seed;
      void main() {
        float id = float(gl_InstanceID);
        seed = fract(id*.75487766);
        float angle = id*2.4 + clock*.18;
        float radius = 29.+seed*18.;
        vec3 center = vec3(cos(angle)*radius,0.,sin(angle)*radius);
        vec4 mvPosition = modelViewMatrix*vec4(center,1.);
        float scale = length(modelViewMatrix[0].xyz);
        point = vec2(position.x*2.,position.y+.5);
        float height = point.y*(40.+seed*36.);
        mvPosition.xy += vec2(position.x*(12.+seed*13.)+height*(.22+.12*seed),height)*scale;
        gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform float clock, density;
      varying vec2 point;
      varying float seed;
      void main() {
        float fade = (1.-smoothstep(.1,1.,abs(point.x))) *
          smoothstep(0.,.12,point.y)*(1.-smoothstep(.56,1.,point.y));
        float x = point.x*28.+seed*500.;
        float y = point.y*13.+clock*4.;
        float streak = smoothstep(.8,1.,sin(x*4.)) *
          smoothstep(.55,1.,sin(y+7.*floor(x*.63662))) *
          (1.-smoothstep(.2,1.,fwidth(x)));
        float haze = smoothstep(fogNear,fogFar,vFogDepth);
        gl_FragColor = vec4(fogColor*vec3(.68,.77,.88),
          density*fade*(.34+.12*sin(x*.47)+streak)*(1.-.85*haze));
      }`,
  });
  const mesh = new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  return {mesh,uniforms};
}
