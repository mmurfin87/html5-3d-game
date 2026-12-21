import * as T from "three";

const columns = 385, rows = 465, spacing = 75;
const eastOrigin = 160, southOrigin = 304;

export function elevationGrid(buffer: ArrayBuffer) {
  if (buffer.byteLength !== columns*rows*2) throw new Error("Incomplete Beatty elevation grid");
  const heights = new Uint16Array(buffer);
  function elevation(east: number, south: number) {
    const x = T.MathUtils.clamp(east/spacing+eastOrigin,0,columns-1);
    const z = T.MathUtils.clamp(south/spacing+southOrigin,0,rows-1);
    const i = Math.min(Math.floor(x),columns-2), j = Math.min(Math.floor(z),rows-2);
    const at = (row:number) => T.MathUtils.lerp(heights[row*columns+i],heights[row*columns+i+1],x-i);
    return T.MathUtils.lerp(at(j),at(j+1),z-j);
  }
  return {heights,elevation};
}

// Render the DEM in the sky's coordinate frame. Preserve viewing angles and
// depth order while fitting distant peaks inside the game's short far plane.
export async function beattyRelief(sky:T.Mesh<T.SphereGeometry,T.ShaderMaterial>, observer:T.Vector3) {
  const response = await fetch(new URL("./beatty-dem.bin",import.meta.url));
  if (!response.ok) throw new Error(response.statusText);
  const {heights,elevation} = elevationGrid(await response.arrayBuffer());
  const geometry = new T.PlaneGeometry((columns-1)*spacing,(rows-1)*spacing,columns-1,rows-1);
  geometry.rotateX(-Math.PI/2);
  geometry.translate(((columns-1)/2-eastOrigin)*spacing,0,((rows-1)/2-southOrigin)*spacing);
  const positions = geometry.attributes.position;
  heights.forEach((height,i)=>positions.setY(i,height));
  geometry.computeVertexNormals();
  const eye = new T.Vector3();
  const {light,flash,horizon,groundHaze,clarity,lattice} = sky.material.uniforms;
  const material = new T.ShaderMaterial({
    uniforms:{eye:{value:eye},light,flash,horizon,groundHaze,clarity,lattice},
    vertexShader:`
      uniform vec3 eye;
      varying vec3 terrain;
      varying vec3 slope;
      void main(){
        terrain=position-eye;
        slope=normal;
        // Tuck nearby slopes below the flat foreground fog at the join.
        terrain.y-=55.*(1.-smoothstep(0.,1400.,length(terrain.xz)));
        float radius=length(terrain);
        vec3 point=normalize(terrain)*(140.+40.*radius/(radius+4000.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      uniform float light,flash,clarity;
      uniform sampler2D lattice;
      uniform vec3 eye;
      uniform vec3 horizon,groundHaze;
      varying vec3 terrain;
      varying vec3 slope;
      void main(){
        float r=length(terrain.xz);
        if(r<285. || r>11800. || clarity<.001) discard;
        vec3 n=normalize(slope);
        float sun=max(0.,dot(n,normalize(vec3(-.8,.31,-.3))));
        vec3 rock=mix(vec3(.37,.235,.16),vec3(.18,.15,.19),smoothstep(.02,.23,1.-n.y));
        vec3 world=terrain+eye;
        vec2 uv=world.xz+world.y*vec2(.6,-.7);
        float stone=texture2D(lattice,uv/2700.).r+.55*texture2D(lattice,uv/660.).r;
        rock*= (.08+light)*(.34+1.55*sun)*(.65+.45*stone);
        rock=mix(rock,vec3(.19,.21,.29)*light,smoothstep(1300.,8400.,r));
        float amount=clarity*smoothstep(285.,650.,r)*(1.-smoothstep(4500.,11800.,r));
        // Blend by viewing angle as well as distance so the nearest
        // visible slope meets the foreground fog at any road elevation.
        vec3 haze=mix(groundHaze,horizon,smoothstep(800.,6500.,r));
        vec3 mountain=mix(haze,rock,amount*.91);
        gl_FragColor=vec4(mix(groundHaze,mountain,smoothstep(-.09,.018,normalize(terrain).y))+vec3(.29,.37,.52)*flash,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  mesh.renderOrder=-1;
  mesh.onBeforeRender=()=>{
    const x=observer.x*1.8, z=observer.z*1.8;
    eye.set(x,elevation(x,z)+6,z);
  };
  sky.add(mesh);
  sky.material.uniforms.mapped.value=true;
}
