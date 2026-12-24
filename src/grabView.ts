import * as T from "three";
import { mixer } from "./audio.ts";
import { ghoul } from "./ghoulView.ts";
import { raptor } from "./raptorView.ts";
import type { Send } from "./commands.ts";
import { Struggle, captor, requiredPresses, escapeWindow } from "./struggle.ts";

// A separate near-field pass keeps the jaws clear of the deck and weapon meshes.
export function grabView(state: Struggle, onEscape: () => void, describe: (text: string) => string, send: Send) {
  const scene = new T.Scene(), eye = new T.PerspectiveCamera(60,1,.025,8);
  const body = new T.Group(), head = new T.Group();
  const corpse = ghoul(), bird = raptor();
  scene.add(body, corpse.root, bird.root, new T.HemisphereLight(0xffd9bf,0x98658a,1.35));
  body.add(head);
  const rim = new T.DirectionalLight(0x9adfff,3.6);
  rim.position.set(-2,3,1);
  const red = new T.PointLight(0xff4020,1.1,4);
  red.position.set(.65,-.38,-.38);
  scene.add(rim,red);

  const shell = 0x372738, joint = 0x734238, bone = 0xe9c793;
  const cube = new T.BoxGeometry();
  function part(parent: T.Group, color:number, x:number,y:number,z:number,
    w:number,h:number,d:number, glow=false) {
    const mesh = new T.Mesh(cube,glow ? new T.MeshBasicMaterial({color}) :
      new T.MeshPhongMaterial({color,shininess:44,specular:0x554652}));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    parent.add(mesh);
    return mesh;
  }
  part(body,shell,0,.17,-.4,1.18,.85,.67);
  part(head,joint,0,0,0,.91,.61,.38);
  part(head,0x170d19,0,-.14,.2,.53,.26,.06);
  const jaws:T.Group[] = [], legs:T.Group[] = [];
  for (const s of [-1,1]) {
    part(head,shell,s*.33,.17,.15,.45,.32,.17).rotation.z=s*.18;
    part(head,shell,s*.434,-.035,.12,.2,.37,.23).rotation.z=-s*.16;
    for (const [x,y,r] of [[.137,.09,.165],[.311,.136,.098],[.423,.169,.053]]) {
      part(head,0x100914,s*x,y,.255,r+.05,r+.05,.067);
      part(head,0xff4924,s*x,y,.29,r,r,.045,true);
      part(head,0xffca55,s*x,y,.316,r*.53,r*.68,.016,true);
      part(head,0xfff7cc,s*x-r*.18,y+r*.21,.33,r*.24,r*.24,.018,true);
    }
    for(let i=0;i<4;i++) {
      const x=s*(.03+i*.06);
      part(head,bone,x,-.06,.25,.032,.085,.04).rotation.z=s*.22;
      part(head,0xa65544,x,-.21,.25,.042,.105,.04).rotation.z=-s*.3;
    }
    const jaw = new T.Group();
    jaws.push(jaw);
    head.add(jaw);
    jaw.position.set(s*.34,-.1,.17);
    part(jaw,joint,0,-.08,.08,.19,.25,.23).rotation.x=-.38;
    part(jaw,bone,-s*.056,-.169,.25,.121,.14,.31).rotation.y=-s*.39;
    part(jaw,bone,-s*.22,-.155,.405,.29,.082,.094).rotation.y=s*.23;
    part(jaw,0xba7962,-s*.376,-.11,.44,.12,.044,.052).rotation.z=-s*.62;
    for(let i=0;i<4;i++) {
      const leg = new T.Group();
      body.add(leg);
      legs.push(leg);
      leg.position.set(s*.38,.34-i*.22,-.28);
      part(leg,joint,s*.35,0,.18,.8,.135,.14).rotation.y=-s*.48;
      part(leg,shell,s*.68,0,.38,.18,.2,.2);
      part(leg,joint,s*.61,0,.66,.122,.123,.62).rotation.y=-s*.26;
      part(leg,bone,s*.49,0,.98,.071,.075,.21).rotation.y=-s*.61;
    }
  }
  const veil = document.getElementById("grip")!;
  const button = document.getElementById("resist")!;
  const label = document.getElementById("resistLabel")!;
  const time = document.getElementById("resistTime")!;
  const ticks = document.getElementById("resistTicks")!;
  for(let i=0;i<requiredPresses;i++) ticks.append(document.createElement("i"));
  function resist() {
    if (state.recoil) return;
    send({do:"resist"});
    // Pointer lock needs the actual key or click event, before recoil ends.
    if (state.recoil) onEscape();
  }
  button.addEventListener("click",resist);
  window.addEventListener("keydown",e=>{
    if (!state.active || e.metaKey || e.ctrlKey || e.altKey) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.code==="KeyE" && !e.repeat) resist();
  },true);
  let previous = -1;
  const from = new T.Vector3(), way = new T.Vector3(), ahead = new T.Vector3(0,0,-1);
  return (renderer:T.WebGLRenderer,aspect:number,reduced:boolean,camera:T.Camera) => {
    veil.hidden = !state.active;
    if (!state.active) { previous=-1; return; }
    const t = state.elapsed, thrown = state.thrown;
    const attacker = state.attacker!, kind = captor(attacker), skitter = kind === "skitter";
    body.visible = skitter;
    corpse.root.visible = kind === "zombie";
    bird.root.visible = kind === "eagle";
    // A zombie takes its time between bites.
    const phase = t*(skitter ? 11 : 5.2);
    const beat = Math.floor(phase/(2*Math.PI));
    const bite = Math.pow(Math.max(0,Math.cos(phase)),6);
    if (beat !== previous) {
      if (previous < 0) {
        if (skitter) mixer?.shriek(); else if (kind === "zombie") mixer?.snarl();
        // Carry on from where the skitter was in the world. This model is
        // larger and further off, but fills the same part of the view.
        from.copy(state.from as T.Vector3).sub(camera.getWorldPosition(way))
          .applyQuaternion(camera.getWorldQuaternion(new T.Quaternion()).invert()).multiplyScalar(skitter ? 2.8 : 1.6);
        if (from.lengthSq()<1e-4) from.copy(ahead);
      }
      else if (!thrown) {
        mixer?.bite();
        if (kind === "zombie" && beat%2) mixer?.snarl();
      }
      previous=beat;
    }
    eye.aspect=aspect;
    eye.updateProjectionMatrix();
    const scale = Math.min(1,aspect*1.02);
    body.scale.setScalar(scale);
    // Swing in around the head, so one from behind comes in from the side.
    const drop = 1-state.drop**2;
    const reach = T.MathUtils.lerp(1.27,Math.max(1.1,from.length()),drop);
    const turn = new T.Quaternion().setFromUnitVectors(ahead,way.copy(from).normalize());
    way.copy(ahead).applyQuaternion(new T.Quaternion().slerp(turn,drop));
    body.position.set(way.x*reach,.085+way.y*reach-thrown*1.9,way.z*reach-thrown*2.8-state.impact*.09);
    body.rotation.order = "YXZ";
    body.rotation.set(Math.asin(T.MathUtils.clamp(way.y,-1,1))-thrown*2,Math.atan2(-way.x,-way.z),reduced ? 0 : .052*Math.sin(t*7)+thrown*.6);
    head.position.set(.023*Math.sin(t*13),.018*Math.sin(t*19),bite*(reduced ? .04 : .165));
    head.rotation.z=.055*Math.sin(t*5);
    jaws.forEach((jaw,i)=>{
      jaw.rotation.y=(i?1:-1)*(.58-.73*bite);
      jaw.rotation.x=.18*Math.sin(t*11);
    });
    legs.forEach((leg,i)=>{
      const s=i<4?-1:1;
      leg.rotation.z=s*((1.5-i%4)*.36+.045*Math.sin(t*16+i));
      leg.rotation.y=s*(drop*.86+thrown*.85+.13*state.impact-.34);
    });
    if (kind === "eagle") bird.pose({ at: way.multiplyScalar(reach), scale, bite, t, thrown, reduced, impact: state.impact, near: 1-drop });
    else if ("face" in attacker && !skitter) corpse.pose({ at: way.multiplyScalar(reach), scale, phase, t, thrown, reduced,
      impact: state.impact, near: 1-drop, face: attacker.face, missing: attacker.missing });
    red.intensity=1.1+(reduced?0:bite*.47);
    const clear = renderer.autoClear;
    renderer.autoClear=false;
    renderer.clearDepth();
    renderer.render(scene,eye);
    renderer.autoClear=clear;
    label.textContent = thrown ? "Free!" : state.retries && state.remaining>escapeWindow-.85
      ? "Try again · E or tap" : state.helper ? describe(state.helper) + " is pulling it off! · E or tap" : "Break free · E or tap";
    time.textContent = state.effort+" / "+requiredPresses+"   "+state.remaining.toFixed(1)+"s";
    button.style.setProperty("--left",100*state.remaining/escapeWindow+"%");
    for(let i=0;i<ticks.children.length;i++) ticks.children[i].classList.toggle("lit",i<state.effort);
  };
}
