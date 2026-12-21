import * as T from "three";
import { elevation } from "./model.ts";
import type { Run } from "./pen.ts";
import { levelCount } from "./ship.ts";

export function security(overhead:T.Group, pen:()=>Run|undefined) {
  const lens=new T.PerspectiveCamera(74,16/9,.04,260);
  const target=new T.WebGLRenderTarget(960,540);
  const panel=document.querySelector<HTMLDialogElement>("#cctv")!;
  const mode=document.querySelector<HTMLSelectElement>("#feedRate")!;
  const knob=document.getElementById("selector")!;
  const label=document.getElementById("feedName")!;
  const source=document.getElementById("feedSource")!;
  const monitor=new T.Group();
  overhead.add(monitor);
  monitor.position.set(-1.38,1.435,-9.29);
  const metal=new T.MeshStandardMaterial({color:0x35434a});
  function box(w:number,h:number,d:number,x:number,y:number,z:number){
    const part=new T.Mesh(new T.BoxGeometry(w,h,d),metal);
    part.position.set(x,y,z);
    monitor.add(part);
  }
  box(.47,.275,.1,0,0,-.052);
  box(.12,.1,.06,0,.17,-.06);
  const video=new T.MeshBasicMaterial({map:target.texture});
  const screen=new T.Mesh(new T.PlaneGeometry(.352,.198),video);
  screen.position.set(-.04,.018,.002);
  monitor.add(screen);
  const dial=new T.Mesh(new T.CylinderGeometry(.037,.037,.035,24).rotateX(Math.PI/2),metal);
  dial.position.set(.185,0,.016);
  monitor.add(dial);
  const tick=new T.Mesh(new T.BoxGeometry(.006,.026,.004),new T.MeshBasicMaterial({color:0xffc45e}));
  tick.position.set(0,.018,.019);
  dial.add(tick);
  const strip=document.createElement("canvas");
  strip.width=512; strip.height=56;
  const ink=strip.getContext("2d")!;
  const texture=new T.CanvasTexture(strip);
  texture.colorSpace=T.SRGBColorSpace;
  const display=new T.Mesh(new T.PlaneGeometry(.352,.039),new T.MeshBasicMaterial({map:texture}));
  display.position.set(-.04,-.106,.003);
  monitor.add(display);

  const channels=[
    {name:"Front grille",source:"Factory",aim(){
      lens.position.set(1.35,1.7,-10.07);
      lens.lookAt(1.45,-2.6,-12.4);
      return true;
    }},
    {name:"Rear",source:"Factory",aim(){
      lens.position.set(0,3.5,9.92);
      lens.lookAt(0,-1,18);
      return true;
    }},
    {name:"Greenhouse",source:"Retrofit",aim(){
      lens.position.set(-.7,elevation(2)+1.68,6.56);
      lens.lookAt(.1,elevation(2)+.48,.3);
      return levelCount()>2;
    }},
    {name:"Chicken pen",source:"Retrofit",aim(){
      const run=pen();
      if(!run)return false;
      const xs=run.cells.map(p=>p.x), zs=run.cells.map(p=>p.z);
      const x=(Math.min(...xs)+Math.max(...xs))/2, z=(Math.min(...zs)+Math.max(...zs))/2;
      const y=elevation(run.deck);
      lens.fov=88;
      lens.position.set(x,y+1.68,z+.12);
      lens.lookAt(x,y+.16,z);
      lens.rotateZ(Math.PI/2);
      return true;
    }}
  ];
  let index=0,next=0;
  try {
    const saved=localStorage.getItem("homeship-feed-rate");
    if([...mode.options].some(o=>o.value===saved))mode.value=saved!;
  } catch { /* Session only */ }
  function select(step:number){
    index=(index+step+channels.length)%channels.length;
    const channel=channels[index];
    const angle=270*index/(channels.length-1)-135;
    knob.style.transform="rotate("+angle+"deg)";
    dial.rotation.z=-angle*Math.PI/180;
    label.textContent=channel.name;
    source.textContent=channel.source+" · "+(Number(mode.value)?mode.value+" s":"Live");
    ink.fillStyle="#081211"; ink.fillRect(0,0,512,56);
    ink.fillStyle="#ffcf77"; ink.font="bold 46px monospace";
    ink.fillText(channel.name.toUpperCase(),12,44);
    texture.needsUpdate=true;
    next=0;
  }
  select(0);
  mode.onchange=()=>{
    try {localStorage.setItem("homeship-feed-rate",mode.value);} catch { /* Session only */ }
    select(0);
  };
  let dragged=false;
  knob.onclick=e=>{if(!dragged || !e.detail)select(1);};
  knob.onwheel=e=>{e.preventDefault();select(Math.sign(e.deltaY));};
  let start=0;
  knob.onpointerdown=e=>{dragged=false;start=e.clientX-e.clientY;knob.setPointerCapture(e.pointerId);};
  knob.onpointerup=e=>{
    const delta=e.clientX-e.clientY-start;
    if(Math.abs(delta)>10){
      select(Math.sign(delta));
      dragged=true;
    }
  };
  document.getElementById("previousFeed")!.onclick=()=>select(-1);
  panel.onkeydown=e=>{
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();
      if(!e.repeat) select(e.key==="ArrowLeft"?-1:1);
    }
    e.stopPropagation();
  };
  const flat=new T.Scene();
  flat.background=new T.Color(0x060909);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),video);
  flat.add(quad);
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  ortho.position.z=1;
  const point=new T.Vector3();
  return {monitor,screen,dial,panel,select,lens,
    rotary:{
      min:-.75*Math.PI,max:.75*Math.PI,angle:()=>-dial.rotation.z,
      turn(angle:number){
        const slot=Math.round((angle/(.75*Math.PI)+1)*(channels.length-1)/2);
        if(slot!==index)select(slot-index);
      }
    },
    open(){next=0;panel.showModal();},
    due(camera:T.PerspectiveCamera,near:boolean){
      if(!panel.open){
        if(!near)return false;
        screen.getWorldPosition(point).project(camera);
        if(Math.abs(point.x)>1.25 || Math.abs(point.y)>1.25 || Math.abs(point.z)>1)return false;
      }
      const now=performance.now();
      if(now<next)return false;
      next=now+1000*Number(mode.value);
      lens.rotation.set(0,0,0);
      lens.fov=74;
      const online=channels[index].aim();
      lens.updateProjectionMatrix();
      video.color.setHex(online?0xffffff:0x000000);
      quad.visible=online;
      document.getElementById("noSignal")!.hidden=online;
      return online;
    },
    capture(renderer:T.WebGLRenderer,scene:T.Scene){
      monitor.visible=false;
      renderer.setRenderTarget(target);
      renderer.render(scene,lens);
      renderer.setRenderTarget(null);
      monitor.visible=true;
    },
    present(renderer:T.WebGLRenderer,aspect:number){
      const ratio=aspect/lens.aspect;
      quad.scale.set(Math.min(1,1/ratio),Math.min(1,ratio),1);
      renderer.render(flat,ortho);
    }
  };
}
