import {rocker} from "./powerRocker.ts";
import { formatTemp } from "./units.ts";
import * as T from "three";
import { Parts, rise } from "./model.ts";
import type { Journey } from "./power.ts";
import type { Send } from "./commands.ts";
import { next, thermostatReach, thermostatSites } from "./panels.ts";
import { modes } from "./hvac.ts";
import { knobGesture } from "./knob.ts";
import { tapSlop } from "./touch.ts";
import type { Room } from "./thermal.ts";

// A vertical trunk behind the cab bulkhead feeds the forward wall of each deck.
export function climatePlant(j:Journey, send:Send) {
  const root=new T.Group();
  const steel=0x516469, brass=0xd49854, dark=0x132329;
  const plant=new Parts();
  const box=plant.box.bind(plant);
  // Bow exchanger fins, compressor housing and two resistance heater cassettes.
  box(-1.6,-1.08,-9.68,1.52,1.23,.19,dark);
  for(let i=0;i<22;i++) box(-2.3+i*.067,-1.08,-9.8,.03,1.12,.07,steel);
  box(-1.6,-1.04,-9.37,1.52,1.5,.2,steel);
  for(const x of [-1.95,-1.25]){
    box(x,-1.45,-9.25,.61,.56,.08,dark);
    for(let i=0;i<6;i++) box(x,-1.65+i*.08,-9.2,.51,.027,.035,brass);
  }
  box(-2.23,-.32,-8.4,.19,.14,2,steel);
  box(-2.23,-.94,-7.7,.19,1.45,.17,steel);
  root.add(plant.finish());
  const ray=new T.Raycaster();
  const span=Math.PI*.75;
  const centre=new T.Vector2();
  function station(room:Room,reverse=false) {
    const {deck,x,z}=thermostatSites[room];
    const group=new T.Group();
    group.position.set(x,deck*rise,z);
    if(reverse) group.rotation.y=Math.PI;
    const parts=new Parts(), b=parts.box.bind(parts);
    b(0,1.19,0,.84,.46,.08,brass);
    b(0,1.54,0,.78,.17,.1,steel);
    for(let i=0;i<4;i++) b(0,1.48+i*.04,.057,.73,.018,.025,dark);
    if(!reverse && deck>=0) b(-.23,.87,-.05,.16,1.74,.12,steel);
    group.add(parts.finish());
    root.add(group);
    const panel=new T.Group();
    group.add(panel);
    const housing=new T.Mesh(new T.BoxGeometry(.85,.46,.045),new T.MeshStandardMaterial({color:dark}));
    panel.add(housing);
    const canvas=document.createElement("canvas");
    canvas.width=512; canvas.height=320;
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const screen=new T.Mesh(new T.PlaneGeometry(.59,.37),new T.MeshBasicMaterial({map}));
    screen.position.set(-.135,0,.024);
    screen.scale.x=.92;
    panel.add(screen);
    const settings=()=>j.controls[room];
    let direction=1;
    function control(name:string,x:number,y:number,w:number,h:number,press:()=>void,
      dial?:{angle:()=>number,turn:(value:number)=>void}) {
      const base=new T.Group();
      base.position.set(x,y,.025);
      panel.add(base);
      const box=new T.Box3Helper(new T.Box3(new T.Vector3(-w/2,-h/2,0),new T.Vector3(w/2,h/2,.083)),0xfff191);
      const line=box.material as T.LineBasicMaterial;
      line.depthTest=line.depthWrite=false;
      box.renderOrder=100;
      box.visible=false;
      base.add(box);
      const plate=new T.Mesh(new T.BoxGeometry(w,h,.006),new T.MeshBasicMaterial({color:0x233940}));
      base.add(plate);
      let sync=()=>{};
      if(name) {
        const label=document.createElement("canvas");
        label.width=256; label.height=76;
        const c=label.getContext("2d")!;
        c.fillStyle="#102328"; c.fillRect(0,0,256,76);
        c.fillStyle="#ffe7b6"; c.font="bold 65px monospace"; c.textAlign="center";
        c.fillText(name,128,60,246);
        const texture=new T.CanvasTexture(label);
        texture.colorSpace=T.SRGBColorSpace;
        const legend=new T.Mesh(new T.PlaneGeometry(.119,.04),new T.MeshBasicMaterial({map:texture}));
        legend.position.set(dial?0:-.056,dial?h/2-.023:0,.008);
        base.add(legend);
      }
      if(dial) {
        const knob=new T.Mesh(new T.CylinderGeometry(.054,.057,.062,24).rotateX(Math.PI/2),
          new T.MeshStandardMaterial({color:brass}));
        knob.position.set(0,-.021,.038);
        base.add(knob);
        const stripe=new T.Mesh(new T.BoxGeometry(.012,.045,.004),new T.MeshBasicMaterial({color:0x102328}));
        stripe.position.set(0,.024,.032);
        knob.add(stripe);
        sync=()=>{knob.rotation.z=-dial.angle();};
      } else if(name) {
        const update=rocker(base,.065);
        sync=()=>update(settings().vent,j.auxiliaryFeed("hvac"));
      }
      return {base,box,room,name,press,dial,sync};
    }
    const controls=[
      control("TEMP",.215,.117,.128,.19,()=>{
        const c=settings();
        if(c.target>=30)direction=-1;
        if(c.target<=5)direction=1;
        send({do:"climate",room,target:c.target+direction});
      },{angle:()=>span*(settings().target-17.5)/12.5,
        turn:a=>{send({do:"climate",room,target:Math.round(17.5+12.5*a/span)});}}),
      control("MODE",.351,.117,.128,.19,()=>{
        send({do:"climate",room,mode:next(modes,settings().mode)});
      },{angle:()=>span*(modes.indexOf(settings().mode)/1.5-1),
        turn:a=>{send({do:"climate",room,mode:modes[Math.round(1.5*(1+a/span))]});}}),
      control("VENT",.282,-.09,.26,.136,()=>{send({do:"climate",room,vent:!settings().vent});}),
    ];
    // The LCD still opens the full zone diagnostics.
    const lcd=control("",-.135,0,.54,.37,()=>{});
    lcd.base.position.z=.018;
    controls.push(lcd);
    const ctx=canvas.getContext("2d")!;
    let last="";
    function update({air,auxiliary}:Journey["bus"]) {
      for(const item of controls)item.sync();
      const c=j.controls[room], kw=air.output[room];
      const lines=[room.toUpperCase()+" / "+c.mode.toUpperCase(),formatTemp(j.rooms[room]),
        "SET "+formatTemp(c.target),!c.vent?"VENT CLOSED":!j.mainOnline||!j.circuits.hvac?"NO POWER":
        !auxiliary?"RESERVE":j.climatePaused?"DRIVE PAUSE":(kw>0?"HEAT":kw<0?"COOL":"IDLE")+" "+Math.abs(kw).toFixed(1)+" kW",
        "DRAW "+air.draw[room].toFixed(1)+" kW"];
      const key=lines.join();
      if(key===last)return;
      last=key;
      ctx.fillStyle="#0b2024";ctx.fillRect(0,0,512,320);
      ctx.textAlign="center";
      lines.forEach((line,i)=>{
        ctx.fillStyle=i===1?(kw>0?"#ffc573":kw<0?"#81dfff":"#ebffef"):"#a8e8d6";
        ctx.font="bold "+[34,91,36,34,32][i]+"px monospace";
        ctx.fillText(line,256,[44,137,188,246,294][i],500);
      });
      map.needsUpdate=true;
    }
    // In reach of the cutaway camera, hinge the panel out from its top edge.
    // The Cab panel also moves to the back of its plate to face the camera.
    function orient(close:boolean) {
      const lean=close ? .65 : 0, back=close && reverse;
      panel.position.set(0,1.42-.23*Math.cos(lean),(back?-1:1)*(.041+.23*Math.sin(lean)));
      panel.rotation.set(-lean,back?Math.PI:0,0,"YXZ");
    }
    return {group,room,deck,update,orient,controls,screen,lcd};
  }
  const stations=[station("Engineering"),station("Cab",true),
    station("Storage"),station("Habitat"),station("Greenhouse")];
  type Item=typeof stations[number]["controls"][number];
  let focus:Item|undefined;
  function nearby(room:Room|undefined,player:{x:number,z:number}) {
    const s=stations.find(s=>s.room===room);
    if(!s?.group.visible || Math.hypot(player.x-s.group.position.x,player.z-s.group.position.z)>thermostatReach)return;
    return s;
  }
  function target(camera:T.Camera,room:Room|undefined,player:{x:number,z:number},ndc=centre) {
    const s=nearby(room,player);
    if(!s)return;
    camera.updateMatrixWorld();
    s.group.updateWorldMatrix(true,true);
    ray.setFromCamera(ndc,camera);
    const hit=ray.intersectObject(s.group).find(h=>h.object instanceof T.Mesh);
    if(hit?.object===s.screen)return s.lcd;
    for(let node=hit?.object;node;node=node.parent??undefined) {
      const item=s.controls.find(c=>c.base===node);
      if(item)return item;
    }
  }
  // Pass the player and their room only in the cutaway view.
  function update(levels:T.Group[],wide:boolean,room?:Room,player?:{x:number,z:number}) {
    const bus=j.bus;
    for(const s of stations) {
      s.group.visible=s.deck<0 || levels[s.deck].visible;
      if(!s.group.visible)continue;
      s.orient(!!player && nearby(room,player)===s);
      // Keep the housing and LCD in the distant truck shot. Restore the
      // individual knobs and legends before returning to interactive views.
      for(const item of s.controls)item.base.visible=!wide;
      s.update(bus);
    }
  }
  function bind(canvas:HTMLCanvasElement,camera:T.Camera,player:{x:number,z:number},
    room:()=>Room|undefined,aim:()=>boolean,armed:()=>boolean,open:(room:Room)=>void) {
    let cursor:MouseEvent|undefined;
    let held:{id:number,x:number,y:number,item:Item,gesture?:ReturnType<typeof knobGesture>}|undefined;
    let consumed=false;
    function pick(e=cursor) {
      if(aim())return target(camera,room(),player);
      if(!e)return;
      const rect=canvas.getBoundingClientRect();
      return target(camera,room(),player,new T.Vector2(
        2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height));
    }
    function use(item=focus) {
      if(!item || item.room!==nearby(room(),player)?.room)return false;
      if(item.name)item.press(); else open(item.room);
      return true;
    }
    canvas.addEventListener("pointerdown",e=>{
      if(e.button!==0 || held)return;
      consumed=false;
      if(armed())return;
      const item=pick(e);
      if(!item)return;
      const center=item.base.localToWorld(new T.Vector3(0,-.021,.069));
      const gesture=item.dial && knobGesture(center,camera,canvas,e,aim(),item.dial.angle(),-span,span);
      held={id:e.pointerId,x:e.clientX,y:e.clientY,item,gesture};
      consumed=true;
      e.stopImmediatePropagation();
      if(document.pointerLockElement!==canvas)canvas.setPointerCapture(e.pointerId);
    },true);
    canvas.addEventListener("pointermove",e=>{
      cursor=e.pointerType==="touch"?undefined:e;
      if(held?.id!==e.pointerId)return;
      const angle=held.gesture?.move(e);
      if(angle!==undefined && nearby(room(),player)?.room===held.item.room && !armed())held.item.dial?.turn(angle);
    },true);
    canvas.addEventListener("pointerleave",()=>{cursor=undefined;});
    for(const event of ["pointerup","pointercancel","lostpointercapture"] as const)
      canvas.addEventListener(event,e=>{
        if(held?.id!==e.pointerId)return;
        const {item,gesture,x,y}=held;
        held=undefined;
        if(event==="pointerup" && !gesture?.moved && !armed() &&
            (pick(e)===item || Math.hypot(e.clientX-x,e.clientY-y)<tapSlop))use(item);
      },true);
    window.addEventListener("blur",()=>{held=undefined;cursor=undefined;});
    canvas.addEventListener("click",e=>{
      if(consumed){consumed=false;e.preventDefault();e.stopImmediatePropagation();}
    },true);
    return {use,get twisting(){return !!held;},refresh(){
      if(focus)focus.box.visible=false;
      if(held && (armed() || nearby(room(),player)?.room!==held.item.room))held=undefined;
      focus=held?.item??pick();
      if(!focus)return;
      focus.box.visible=true;
      const c=j.controls[focus.room];
      const action=focus.name==="TEMP" ? "Set "+formatTemp(c.target) :
        focus.name==="MODE" ? "Mode · "+c.mode :
        focus.name==="VENT" ? (c.vent?"Close vent":"Open vent") : "Thermostat";
      return focus.room+" · "+action;
    }};
  }
  return {root,bind,update,target};
}
