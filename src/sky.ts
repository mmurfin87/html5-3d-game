import {horizontalScale} from "./worldScale.ts";
import { elevation as solarElevation } from "./atmosphere.ts";
import { fogBounds } from "./visibility.ts";
import type { Flares } from "./flares.ts";
import type { Weather } from "./weather.ts";
import * as T from "three";
export function daylightFactor(hour: number, hours = 12) {
  return T.MathUtils.smoothstep(
    solarElevation(hour,hours),
    -0.19,
    0.32,
  );
}
// A shared lattice gives adjacent cells identical corner values on mobile
// GPUs. Mip filtering removes subpixel detail near the horizon.
function cloudLattice() {
  const data=new Uint8Array(128*128);
  let seed=12345;
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const texture=new T.DataTexture(data,128,128,T.RedFormat);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

const glowRadius = 6.5;
export function atmosphere(scene: T.Scene, mapped=false, flares?: Flares) {
  const bursts = Array.from({length:4},()=>new T.Vector4());
  const fog = new T.Fog(0xe7c79f, 20, 135);
  scene.fog = fog;
  const key = new T.DirectionalLight(0xffebca, 2.1);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -20,
    right: 20,
    bottom: -20,
    top: 20,
    near: 1,
    far: 95,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.035;
  key.shadow.bias = -0.0003;
  const ambient = new T.HemisphereLight(0xfff8eb, 0xc38a69, 1.6);
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      lattice: { value: cloudLattice() },
      storm: { value: 0 },
      mapped: { value: mapped },
      clarity: { value: 0 },
      veil: { value: 0 },
      drift: { value: 0 },
      flash: { value: 0 },
      bursts: { value: bursts },
      light: { value: 1 },
      horizon: { value: new T.Color() },
      groundHaze: { value: fog.color },
      orange: { value: 0 },
    },
    vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 ray;uniform bool mapped;uniform float clarity,light,orange,storm,drift,flash,veil;uniform vec3 horizon,groundHaze;uniform vec4 bursts[4];
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   uniform sampler2D lattice;
   float cloudNoise(vec2 p){
     vec2 f=fract(p);
     vec2 weight=f*f*f*(f*(6.*f-15.)+10.);
     vec2 uv=(floor(p)+weight+.5)/128.;
     return textureGrad(lattice,uv,dFdx(p)/128.,dFdy(p)/128.).r;
   }
   void main(){
    vec3 d=normalize(ray);
    float h=max(d.y,0.);
    vec3 sky=mix(horizon,mix(vec3(.004,.009,.052),vec3(.055,.32,.86),light),smoothstep(0.,.22,h));
    vec2 uv=d.xz*1.65/sqrt(h*h+.025);
    uv.x-=drift*.015;
    mat2 turn=mat2(.8,.6,-.6,.8);
    float n=cloudNoise(uv)+.42*cloudNoise(turn*uv*2.8)+.19*cloudNoise(uv*7.);
    sky=mix(sky,mix(vec3(.04,.055,.12),vec3(1.,.85,.71),light),smoothstep(.78,1.32,n)*smoothstep(.0,.15,h)*.85);
    vec2 p=d.xy*315.;
    float stars=step(.994,hash(floor(p)))*(1.-smoothstep(.02,.32,length(fract(p)-.5)));
    sky+=stars*(1.-light)*smoothstep(.01,.25,h);
    float moon=distance(d,normalize(vec3(.45,.18,.94)));
    sky+=vec3(.76,.88,1.)*(1.-light)*(1.-smoothstep(.026,.028,moon)+.15*exp(-moon*17.));
    sky+=orange*vec3(.56,.12,.025)*exp(-h*9.);
    sky=mix(sky, mix(horizon,vec3(.13,.19,.26)*(.25+light)*(.25+.6*n),smoothstep(.0,.22,h)),storm);
    if(!mapped){
    // Sample a circle so the skyline wraps seamlessly at every heading.
    // The two ranges share the cloud noise texture but stay fixed to the road.
    vec2 bearing=d.xz/max(.001,length(d.xz));
    vec2 q=bearing*4.;
    float crest=.04+.115*cloudNoise(q)+.034*cloudNoise(q*4.)+.014*cloudNoise(q*17.)+.007*cloudNoise(q*41.);
    float foothill=.008+.084*cloudNoise(q+31.)+.022*cloudNoise(q*6.+12.);
    vec2 face=q*(19.+d.y*26.)+vec2(d.y*44.,-d.y*32.);
    float rock=.52*cloudNoise(face)+.32*cloudNoise(face*2.7)+.16*cloudNoise(face*6.);
    float edge=max(.0006,fwidth(d.y));
    vec3 granite=mix(vec3(.09,.12,.19),vec3(.39,.36,.36),rock);
    vec3 shale=mix(vec3(.15,.105,.11),vec3(.49,.32,.21),rock);
    vec3 range=mix(horizon,granite*(.08+light),.76);
    range=mix(range,mix(horizon,shale*(.08+light),.79),1.-smoothstep(foothill-edge,foothill+edge,d.y));
    float top=max(crest,foothill);
    sky=mix(sky,range,clarity*smoothstep(-.068,.006,d.y)*(1.-smoothstep(top-edge,top+edge,d.y)));
    }
    sky=mix(sky,horizon,veil);
    sky=mix(groundHaze,sky,smoothstep(-.025,.035,d.y));
    sky+=vec3(.29,.37,.52)*flash;
    // Shell bursts light only the patch of sky around them. The length of each
    // direction sets how sharply its glow falls off.
    float dark=1.;
    for(int i=0;i<4;i++) dark*=1.-bursts[i].w*exp(dot(d,bursts[i].xyz)-length(bursts[i].xyz));
    // Filter out daylight blue first, which would turn the glow pink.
    sky=sky*mix(vec3(1.,.72,.3),vec3(1.),dark)+vec3(.92,.36,.055)*(1.-dark);
    gl_FragColor=vec4(sky,1.);
    #include <colorspace_fragment>
   }`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(185, 48, 24), material);
  sky.renderOrder = -2;
  scene.add(key, ambient, sky);
  const night = new T.Color(0x203465),
    sand = new T.Color(0xb49373),
    day = new T.Color(mapped ? 0xc5d6e1 : 0xfbe2bb),
    dusk = new T.Color(0xf18d55);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const amber = new T.Color(0xffa040), toRoad = new T.Quaternion(), burst = new T.Vector3();
  return (hour: number, camera: T.Camera, w: Weather, focusDistance: number, roadRotation: T.Quaternion, around?: T.Vector3) => {
    const flash = reduced.matches ? 0 : w.flash ** 3;
    const shade = Math.max(w.strength,w.local.cloud*.82);
    material.uniforms.storm.value = shade;
    material.uniforms.drift.value = w.drift;
    material.uniforms.flash.value = flash;
    const elevation = solarElevation(hour,w.local.hours);
    const light = daylightFactor(hour,w.local.hours),
      orange = Math.max(0, 1 - Math.abs(elevation) * 4);
    fog.color
      .copy(night)
      .lerp(day, light)
      .lerp(dusk, 0.68 * orange);
    const { sight, type } = w.local;
    const bounds=fogBounds(sight.metres, focusDistance,mapped);
    if(mapped){
      bounds.near=focusDistance+(bounds.near-focusDistance)*horizontalScale;
      bounds.far=focusDistance+(bounds.far-focusDistance)*horizontalScale;
    }
    Object.assign(fog,bounds);
    material.uniforms.veil.value = sight.veil;
    const tint = type === "Snow" ? 0xe2f1ff : w.local.fog > w.strength ? 0xbbc7cc : 0x394957;
    fog.color.lerp(new T.Color(tint).multiplyScalar(.18+.82*light),
      Math.max(sight.veil, .65*w.strength, w.local.fog));
    // Only the procedural highway needs a separate sand-coloured horizon.
    const clarity = T.MathUtils.smoothstep(sight.metres,180,950);
    material.uniforms.clarity.value = clarity;
    material.uniforms.horizon.value.copy(fog.color);
    if(!mapped) fog.color.lerp(sand,clarity*light*(1-.65*shade));
    sky.quaternion.copy(roadRotation);
    sky.position.copy(camera.position);
    material.uniforms.light.value = light;
    material.uniforms.orange.value = orange;
    key.position.set(-26, 10 + 25 * Math.abs(elevation), -22);
    // Shadows follow someone who has walked away from the vehicle.
    key.target.position.set(0,0,0);
    if(around) {
      // Move in whole shadow map texels, so edges do not crawl.
      key.target.position.set(Math.round(around.x*4)/4,Math.round(around.y*4)/4,Math.round(around.z*4)/4);
      key.position.add(key.target.position);
    }
    key.target.updateMatrixWorld();
    key.color
      .set(0x8faeff)
      .lerp(new T.Color(0xffe3b5), light)
      .lerp(dusk, orange * 0.6);
    key.intensity = 0.68 + light * 1.65;
    ambient.color.set(0xa4bfff).lerp(new T.Color(0xfff6ed), light);
    ambient.groundColor.set(0x856389).lerp(new T.Color(0xc69775), light);
    ambient.intensity = 1.02 + light * 0.7;
    key.intensity *= 1 - 0.8 * shade;
    ambient.intensity += flash * 1.6 - 0.28 * shade;
    if (flares) {
      // A burst barely shows against a clear daytime sky.
      const murk = Math.max(1-light, shade, w.local.fog, 1-T.MathUtils.smoothstep(sight.metres,90,600));
      const power = reduced.matches ? 0 : .12+.88*murk;
      toRoad.copy(roadRotation).invert();
      flares.bursts.forEach((b,i)=>{
        burst.subVectors(b.p,camera.position);
        // The lit patch has a fixed size, so distant bursts look smaller.
        const falloff = Math.max(10,burst.lengthSq()/glowRadius**2);
        burst.normalize().multiplyScalar(falloff).applyQuaternion(toRoad);
        bursts[i].set(burst.x,burst.y,burst.z,b.power*power);
      });
      const glow = flares.glow*power;
      ambient.color.lerp(amber,.2*glow);
      ambient.intensity += .25*glow;
    }
    return light;
  };
}
