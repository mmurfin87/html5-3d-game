import * as T from "three";
import { Parts, rise } from "./model.ts";
import type { Journey } from "./power.ts";
import type { Room } from "./thermal.ts";

// A vertical trunk behind the cab bulkhead feeds the forward wall of each deck.
export function climatePlant(j:Journey) {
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
  ray.far=2.2;
  const centre=new T.Vector2();
  function station(room:Room,deck:number,z:number,reverse=false) {
    const group=new T.Group();
    group.position.set(room==="Engineering"?-1.6:-2,deck*rise,z);
    if(reverse) group.rotation.y=Math.PI;
    const parts=new Parts(), b=parts.box.bind(parts);
    b(0,1.19,0,.66,.45,.08,brass);
    b(0,1.19,.043,.623,.416,.025,dark);
    b(0,1.54,0,.78,.17,.1,steel);
    for(let i=0;i<4;i++) b(0,1.48+i*.04,.057,.73,.018,.025,dark);
    if(!reverse && deck>=0) b(-.23,.87,-.05,.16,1.74,.12,steel);
    group.add(parts.finish());
    root.add(group);
    const canvas=document.createElement("canvas");
    canvas.width=512; canvas.height=320;
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const screen=new T.Mesh(new T.PlaneGeometry(.59,.37),new T.MeshBasicMaterial({map}));
    screen.position.set(0,1.19,.06);
    group.add(screen);
    const ctx=canvas.getContext("2d")!;
    let last="";
    function update({air,auxiliary}:Journey["bus"]) {
      const c=j.controls[room], kw=air.output[room];
      const lines=[room.toUpperCase()+" / "+c.mode.toUpperCase(),j.rooms[room].toFixed(1)+"°",
        "SET "+c.target+"°C",!c.vent?"VENT CLOSED":!j.mainOnline||!j.circuits.hvac?"NO POWER":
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
        ctx.fillText(line,256,[44,137,188,246,294][i]);
      });
      map.needsUpdate=true;
    }
    return {group,room,deck,update};
  }
  const stations=[station("Engineering",-1,-9.21),station("Cab",0,-7.65,true),
    station("Storage",0,-7.36),station("Habitat",1,-7.36),station("Greenhouse",2,-7.36)];
  function target(camera:T.Camera,room?:Room) {
    const s=stations.find(s=>s.room===room);
    if(!s?.group.visible)return;
    ray.setFromCamera(centre,camera);
    return ray.intersectObject(s.group).length?room:undefined;
  }
  function update(levels:T.Group[]) {
    const bus=j.bus;
    for(const s of stations) {
      s.group.visible=s.deck<0 || levels[s.deck].visible;
      if(s.group.visible)s.update(bus);
    }
  }
  return {root,target,update};
}
