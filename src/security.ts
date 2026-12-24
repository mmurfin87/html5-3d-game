import {instruments} from "./devices.ts";
import {batSwitch} from "./batSwitch.ts";
import * as T from "three";
import { elevation } from "./model.ts";
import type { Run } from "./pen.ts";
import { levelCount, type Structure } from "./ship.ts";
import type {roofCamera,WeatherTarget} from "./roofCamera.ts";
import type { Pack } from "./dogs.ts";
import type { Command } from "./commands.ts";
import { Monitors, feedModes as modes, type FeedMode as Mode } from "./consoles.ts";

function receiver(overhead:T.Group,side:0|1,unit:Monitors["units"][number]) {
  const lens=new T.PerspectiveCamera(74,16/9,.04,260);
  const target=new T.WebGLRenderTarget(192,108);
  const monitor=new T.Group();
  overhead.add(monitor);
  monitor.position.set(-1.435+.4*side,1.435,-9.29);
  monitor.scale.setScalar(.83);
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
  dial.position.set(.185,.079,.016);
  monitor.add(dial);
  const tick=new T.Mesh(new T.BoxGeometry(.006,.026,.004),new T.MeshBasicMaterial({color:0xffc45e}));
  tick.position.set(0,.018,.019);
  dial.add(tick);
  // A pivoting bat handle sits beside three individually selectable legends.
  const {bezel,lever}=batSwitch(monitor,.161,-.053);
  const legends=modes.map((name,i)=>{
    const canvas=document.createElement("canvas");
    canvas.width=192; canvas.height=104;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#172124";
    ctx.fillRect(0,0,192,104);
    ctx.fillStyle="#fff5d9";
    ctx.font="bold 45px monospace";
    ctx.fillText(name.toUpperCase(),10,68,172);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const face=new T.Mesh(new T.PlaneGeometry(.052,.041),new T.MeshBasicMaterial({map}));
    face.position.set(.207,-.053+(1-i)*.046,.003);
    monitor.add(face);
    return {name,face};
  });
  const strip=document.createElement("canvas");
  strip.width=512; strip.height=56;
  const ink=strip.getContext("2d")!;
  const texture=new T.CanvasTexture(strip);
  texture.colorSpace=T.SRGBColorSpace;
  const display=new T.Mesh(new T.PlaneGeometry(.294,.039),new T.MeshBasicMaterial({map:texture}));
  display.position.set(-.069,-.106,.003);
  monitor.add(display);

  const device: "cameraLeft"|"cameraRight"=side===0?"cameraLeft":"cameraRight";
  return {monitor,screen,display,device,dial,lever,bezel,legends,ink,texture,video,target,lens,side,unit,
    // Everyone aboard shares these. The rest is how this browser draws them.
    get powered(){return unit.powered;},
    get index(){return unit.feed;},
    get mode(){return unit.mode;},
    get advance(){return unit.advance;},
    shown:{feed:unit.feed,revision:-1},detail:0,next:0,online:true};
}
type Receiver=ReturnType<typeof receiver>;

export function security(overhead:T.Group, structure:Structure, pen:()=>Run|undefined, pack?:Pack, position?:(i:number)=>T.Vector3,ptz?:ReturnType<typeof roofCamera>,
  power={switches:instruments()}, online=power.switches,monitors=new Monitors(structure),
  // Without anyone to check the commands, carry them out here.
  send=(command:Extract<Command,{do:"monitor"|"roofCamera"|"device"}>)=>{
    if(command.do==="monitor")monitors.set(command.side,command.mode,command.feed);
    else if(command.do==="device")power.switches[command.id]=command.on;
    else ptz?.mount.turn(command.pan,command.tilt,command.zoom);
  }) {
  monitors.pets=pack?.dogs.length??0;
  monitors.roof=!!ptz;
  const panel=document.querySelector<HTMLDialogElement>("#cctv")!;
  const mode=document.querySelector<HTMLSelectElement>("#feedRate")!;
  const knob=document.getElementById("selector")!;
  const label=document.getElementById("feedName")!;
  const source=document.getElementById("feedSource")!;
  const receivers=[receiver(overhead,0,monitors.units[0]),receiver(overhead,1,monitors.units[1])];
  let active=receivers[0];
  const channels=[
    {name:"Front grille",source:"Factory",aim(lens:T.PerspectiveCamera){
      lens.position.set(1.35,1.7,-10.07);
      lens.lookAt(1.45,-2.6,-12.4);
      return true;
    }},
    {name:"Rear",source:"Factory",aim(lens:T.PerspectiveCamera){
      lens.position.set(0,3.5,9.92);
      lens.lookAt(0,-1,18);
      return true;
    }},
    {name:"Greenhouse",source:"Retrofit",aim(lens:T.PerspectiveCamera){
      lens.position.set(-.7,elevation(2)+1.68,6.56);
      lens.lookAt(.1,elevation(2)+.48,.3);
      return levelCount(structure.plan)>2;
    }},
    {name:"Chicken pen",source:"Retrofit",aim(lens:T.PerspectiveCamera){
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
    }},
    ...(pack?.dogs ?? []).map(({name},i)=>({
      name,source:"Pet cam",
      aim(lens:T.PerspectiveCamera,partner?:number){
        const pet=pack?.dogs[i];
        if(!pack || !pet)return false;
        const other=partner===undefined?undefined:pack.dogs[partner];
        let {x,z}=position?.(i)??pet;
        const y=elevation(pack.height(i));
        let halfHeight=1.24;
        if(other && other.deck===pet.deck && partner!==undefined){
          const rival=position?.(partner)??other;
          const dx=rival.x-x,dz=rival.z-z;
          const distance=Math.hypot(dx,dz);
          const shift=Math.min(.5,1.35/Math.max(.01,distance));
          x+=dx*shift;
          z+=dz*shift;
          halfHeight+=Math.min(1.7,Math.max(Math.abs(dx)*.56,Math.abs(dz))*.65);
        }
        // Clip the deck above and use a longer lens so jumping and climbing
        // animals stay in frame even when they reach the ceiling.
        lens.near=3.24;
        lens.fov=T.MathUtils.radToDeg(2*Math.atan(halfHeight/4.2));
        lens.position.set(x,y+5,z+(panel.open ? .24*halfHeight:0));
        lens.rotation.x=-Math.PI/2;
        return true;
      }
    }))
  ];
  let warning:WeatherTarget|undefined;
  const roofIndex=channels.length;
  if(ptz)channels.push({name:"Roof PTZ",source:"Gangway",aim(lens){
    if(!ptz.available())return false;
    ptz.aim(lens,warning);
    return true;
  }});
  const pad=document.getElementById("ptzPad")!;
  const moves=[[-1,0,0],[1,0,0],[0,1,0],[0,-1,0],[0,0,-1],[0,0,1]];
  moves.forEach(([pan,tilt,zoom],i)=>{
    document.getElementById("ptz"+i)!.onclick=()=>{
      if(warning || !ptz || active.index!==roofIndex)return;
      send({do:"roofCamera",pan,tilt,zoom});
      ptz.follow();
      if(active.mode!=="Stay")configure(active,"Stay");
    };
  });
  const toggle=document.getElementById("feedToggle") as HTMLInputElement;
  const buttons=modes.map(name=>document.getElementById("feed"+name)!);
  const sides=["Left","Right"].map(name=>document.getElementById("feed"+name)!);
  const eventLabel=document.getElementById("feedEvent")!;
  const powerButton=document.getElementById("feedPower")!;
  const switchedOn=(r:Receiver)=>power.switches[r.device];
  function refreshPower(r:Receiver){
    const powered=switchedOn(r) && online[r.device];
    if(powered===r.powered)return;
    monitors.power(r.unit,powered);
    r.display.visible=powered;
    r.video.color.setHex(0);
    r.online=false;
    r.detail=r.next=0;
    if(powered)follow();
    else if(r===active)sync();
  }
  function togglePower(r:Receiver){
    send({do:"device",id:r.device,on:!switchedOn(r)});
    refreshPower(r);
    if(r===active)sync();
  }
  powerButton.onclick=()=>togglePower(active);
  function sync(){
    const channel=channels[active.index];
    knob.style.transform="rotate("+(-active.dial.rotation.z)+"rad)";
    label.textContent=channel.name;
    powerButton.setAttribute("aria-pressed",String(switchedOn(active)));
    source.textContent=active.powered?channel.source+" · Live":"Monitor off";
    const message=document.getElementById("noSignal")!;
    message.hidden=active.powered && active.online;
    message.textContent=active.powered?"NO SIGNAL":switchedOn(active)?"NO POWER":"MONITOR OFF";
    toggle.value=String(modes.indexOf(active.mode));
    toggle.setAttribute("aria-valuetext",active.mode);
    toggle.parentElement?.setAttribute("data-mode",active.mode);
    buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(active.mode===modes[i])));
    sides.forEach((b,i)=>b.setAttribute("aria-pressed",String(active.side===i)));
    pad.hidden=!active.powered || active.index!==roofIndex || !!warning || !ptz?.available();
    eventLabel.textContent=!active.powered?"":active.index===roofIndex && warning ? warning.title+" · Tracking" :
      active.mode==="Motion" && monitors.latest && monitors.latest.until>performance.now()
      ?monitors.latest.title:"";
  }
  // Redraw each monitor whose picture was chosen again, by anyone.
  function follow(){
    for(const r of receivers)if(r.shown.revision!==r.unit.revision)paint(r);
  }
  function paint(r:Receiver){
    const {index}=r;
    if(r.shown.feed!==index)r.detail=0;
    r.shown={feed:index,revision:r.unit.revision};
    r.lever.rotation.x=(modes.indexOf(r.mode)-1)*1.03;
    for(const {name,face} of r.legends)face.material.color.setHex(name===r.mode?0xffc35a:0xabb9bc);
    r.next=0;
    r.dial.rotation.z=Math.PI*.75-1.5*Math.PI*index/(channels.length-1);
    const ink=r.ink;
    ink.fillStyle="#081211"; ink.fillRect(0,0,512,56);
    ink.fillStyle="#ffcf77"; ink.font="bold 43px monospace";
    ink.fillText(channels[index].name.toUpperCase(),9,43,310);
    ink.fillStyle=r.mode==="Motion"?"#88efcd":"#bdd7dc";
    ink.font="bold 38px monospace";
    ink.fillText(r.mode.toUpperCase(),345,42);
    r.texture.needsUpdate=true;
    if(r===active)sync();
  }
  function configure(r:Receiver,setting:Mode,index=r.index){
    send({do:"monitor",side:r.side,mode:setting,feed:index});
    follow();
    try {localStorage.setItem("homeship-monitor-"+r.side,JSON.stringify([r.mode,r.index]));}
    catch { /* Session only */ }
  }
  function select(step:number,r=active){
    if(!step){monitors.tune(r.unit);follow();return;}
    configure(r,"Stay",(r.index+step+channels.length)%channels.length);
  }
  function focus(side:number){
    active=receivers[side];
    sync();
  }
  function activity(title:string,pet?:number,partner?:number){
    if(monitors.activity(title,pet,partner))notice();
  }
  function notice(){
    follow();
    // A driver can jump directly to an alert without interrupting an open feed.
    if(!panel.open && (!active.powered || active.mode!=="Motion")){
      const motion=receivers.find(r=>r.powered && r.mode==="Motion");
      if(motion)focus(motion.side);
    }
  }
  function weatherAlert(target?:WeatherTarget){
    if(!ptz)return;
    if(!ptz.available())target=undefined;
    const changed=monitors.warn(target?.title);
    warning=target;
    if(target || changed)ptz.point(target);
    // New radar fixes move the head without restarting the preview timer.
    if(!changed)return;
    if(target)notice();
    else follow();
    for(const r of receivers)if(r.index===roofIndex)r.next=0;
    sync();
  }
  receivers.forEach(r=>{
    try {
      const [setting,index]=JSON.parse(localStorage.getItem("homeship-monitor-"+r.side)??"[]");
      if(modes.includes(setting) && Number.isInteger(index) && channels[index]){
        r.unit.mode=setting;
        r.unit.feed=setting==="Motion" && index===roofIndex?3:index;
      }
    } catch { /* Use factory settings */ }
    refreshPower(r);
    monitors.tune(r.unit);
  });
  follow();
  toggle.oninput=()=>configure(active,modes[Number(toggle.value)]);
  buttons.forEach((button,i)=>button.onclick=()=>configure(active,modes[i]));
  sides.forEach((button,i)=>button.onclick=()=>focus(i));
  try {
    const saved=localStorage.getItem("homeship-feed-rate");
    if([...mode.options].some(o=>o.value===saved))mode.value=saved!;
  } catch { /* Session only */ }
  mode.onchange=()=>{
    try {localStorage.setItem("homeship-feed-rate",mode.value);} catch { /* Session only */ }
    for(const r of receivers)r.next=0;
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
    if(e.target!==toggle && (e.key==="ArrowLeft"||e.key==="ArrowRight")){
      e.preventDefault();
      if(!e.repeat) select(e.key==="ArrowLeft"?-1:1);
    }
    e.stopPropagation();
  };
  const flat=new T.Scene();
  flat.background=new T.Color(0x060909);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),active.video);
  flat.add(quad);
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  ortho.position.z=1;
  const point=new T.Vector3();
  function update(now=performance.now()){
    const title=monitors.latest?.title;
    for(const r of receivers)refreshPower(r);
    monitors.step(now);
    if(title && !monitors.latest?.title)sync();
    follow();
    if(!warning)ptz?.follow();
  }
  function due(r:Receiver,camera:T.PerspectiveCamera,near:boolean){
    if(!r.powered)return false;
    const now=performance.now();
    if(panel.open){
      if(r!==active)return false;
    }else{
      if(!near || now<r.next)return false;
      r.screen.getWorldPosition(point).project(camera);
      if(Math.abs(point.x)>1.25 || Math.abs(point.y)>1.25 || Math.abs(point.z)>1)return false;
      r.next=now+1000*Number(mode.value);
    }
    const lens=r.lens;
    lens.rotation.set(0,0,0);
    lens.near=.04;
    lens.fov=74;
    // Downward previews only need nearby geometry. Keep the sky and
    // distant objects in range for rear, greenhouse and roof views.
    const downward=r.index===0 || (r.index>=3 && r.index<roofIndex);
    lens.far=!panel.open && downward ? 24 : 260;
    const online=channels[r.index].aim(lens,r.mode==="Motion"?monitors.latest?.partner:undefined);
    lens.updateProjectionMatrix();
    if(online!==r.online){
      r.online=online;
      r.video.color.setHex(online?0xffffff:0);
      if(r===active)sync();
    }
    if(online){
      r.target.setSize(panel.open?960:192,panel.open?540:108);
    }
    return online;
  }
  let resumeAt=0;
  let preferred=0;
  function pending(camera:T.PerspectiveCamera,near:boolean,moving:boolean,now=performance.now()){
    if(panel.open)return due(active,camera,near)?[active]:[];
    if(!near){
      for(const r of receivers)r.detail=0;
      return [];
    }
    const live=Number(mode.value)===0;
    if(!live && moving){
      resumeAt=now+250;
      return [];
    }
    if(!live && now<resumeAt)return [];
    // Separate expensive scene passes even when both screens become
    // visible together. Live previews alternate every frame.
    for(const r of [receivers[preferred],receivers[1-preferred]]){
      if(!due(r,camera,true))continue;
      preferred=1-r.side;
      resumeAt=now+200;
      return [r];
    }
    return [];
  }
  // Approximate projected diameter in pixels from each mesh's world bounds.
  // Keep whole instance batches together and leave lights and children intact.
  const sphere=new T.Sphere();
  const skipped=new Map<T.Mesh,number>();
  function previewDetail(scene:T.Scene,r:Receiver){
    const lens=r.lens;
    lens.updateMatrixWorld();
    const minPixels=[10,4,1][r.detail];
    const scale=r.target.height*lens.projectionMatrix.elements[5];
    scene.traverseVisible(obj=>{
      if(!(obj instanceof T.Mesh) || !obj.frustumCulled || !obj.layers.test(lens.layers))return;
      const bounds=obj instanceof T.InstancedMesh || obj instanceof T.SkinnedMesh ||
        obj instanceof T.BatchedMesh ? obj : obj.geometry;
      if(!bounds.boundingSphere)bounds.computeBoundingSphere();
      sphere.copy(bounds.boundingSphere!).applyMatrix4(obj.matrixWorld);
      const depth=-sphere.center.applyMatrix4(lens.matrixWorldInverse).z;
      if(sphere.radius*scale < minPixels*(depth-sphere.radius)){
        skipped.set(obj,obj.layers.mask);
        obj.layers.disableAll();
      }
    });
  }
  return {receivers,panel,switchedOn,togglePower,select,activity,weatherAlert,update,due,pending,
    setMode(r:Receiver,mode:Mode=modes[(modes.indexOf(r.mode)+1)%modes.length]){
      configure(r,mode);
    },
    reset(){
      monitors.latest=undefined;
      weatherAlert();
      monitors.reset();
      follow();
    },
    rotary(r:Receiver){
      return {min:-.75*Math.PI,max:.75*Math.PI,angle:()=>-r.dial.rotation.z,
        turn(angle:number){
          const slot=Math.round((angle/(.75*Math.PI)+1)*(channels.length-1)/2);
          if(slot!==r.index)select(slot-r.index,r);
        }};
    },
    focus,
    open(){sync();panel.showModal();},
    capture(r:Receiver,renderer:T.WebGLRenderer,scene:T.Scene){
      if(!r.powered)return;
      const preview=!panel.open;
      const shadows=renderer.shadowMap.autoUpdate;
      const matrices=scene.matrixWorldAutoUpdate;
      const mast=r.index===roofIndex ? ptz?.mast : undefined;
      const mastVisible=mast?.visible;
      const monitors=receivers.map(unit=>unit.monitor.visible);
      const target=renderer.getRenderTarget();
      try {
        for(const unit of receivers)unit.monitor.visible=false;
        if(mast)mast.visible=false;
        if(preview){
          // Reuse the last main-view shadow map instead of drawing all casters again.
          renderer.shadowMap.autoUpdate=false;
          if(matrices)scene.updateMatrixWorld();
          scene.matrixWorldAutoUpdate=false;
          previewDetail(scene,r);
        }
        renderer.setRenderTarget(r.target);
        renderer.render(scene,r.lens);
        if(preview)r.detail=Math.min(2,r.detail+1);
      } finally {
        for(const [mesh,mask] of skipped)mesh.layers.mask=mask;
        skipped.clear();
        scene.matrixWorldAutoUpdate=matrices;
        renderer.shadowMap.autoUpdate=shadows;
        if(mast)mast.visible=mastVisible!;
        receivers.forEach((unit,i)=>unit.monitor.visible=monitors[i]);
        renderer.setRenderTarget(target);
      }
    },
    present(renderer:T.WebGLRenderer,aspect:number){
      quad.material=active.video;
      quad.visible=active.powered && active.online;
      const ratio=aspect/active.lens.aspect;
      quad.scale.set(Math.min(1,1/ratio),Math.min(1,ratio),1);
      renderer.render(flat,ortho);
    }
  };
}
