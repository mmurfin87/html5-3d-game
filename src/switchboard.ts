import * as T from "three";
import { Parts, rise } from "./model.ts";
import { wings } from "./electrical.ts";
import { mainRating } from "./protection.ts";
import type { Journey } from "./power.ts";

// Pixel coordinates on the face, viewed looking aft. The centre aisle stays clear.
const scale = 1.92 / 1024, height = .94, faceZ = -7.55;
const labels = { main:"MAIN BUS", traction:"TRACTION", solar:"SOLAR", actuator:"MOTORS",
  radar:"RADAR", weather:"WEATHER", radio:"RADIO", cameras:"CAMERA", hvac:"HVAC", lamps:"LAMPS", dome:"CAB" };
function layout(factory: boolean) {
  const ids = factory ? ["main","traction","dome"] as const : ["solar","actuator","radar","weather","radio","cameras","hvac","lamps"] as const;
  // Keep the factory switches left of the cabinet that obscures the right edge.
  const pitch = factory ? 232 : 960 / ids.length;
  const cells = ids.map((id,i) => ({
    id: String(id), label: labels[id] as string, x: 32 + (i+.5)*pitch,
    y: factory ? 324 : 291, w: pitch-14, h: factory ? 344 : 302,
  }));
  if (!factory) wings.forEach((wing, side) => wing.sections.forEach((id,i) => {
    cells.push({id,label:(side ? "S" : "P") + (i+1),x:92+(side*4+i)*120,y:602,w:110,h:192});
  }));
  return cells;
}
type Cell = ReturnType<typeof layout>[number];

export function switchboard(j: Journey) {
  const root = new T.Group();
  root.name = "Engineering switchboards";
  const frames = new Parts();
  const boards = [true,false].map(factory => {
    const centre = factory ? -1.5 : 1.5;
    const cells = layout(factory);
    const canvas = document.createElement("canvas");
    canvas.width=1024; canvas.height=768;
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    const face = new T.Mesh(new T.PlaneGeometry(1.92,1.44),new T.MeshBasicMaterial({map}));
    face.rotation.y = Math.PI;
    face.position.set(centre,height,faceZ);
    root.add(face);
    const rim = factory ? 0x6d8b91 : 0x997344;
    frames.box(centre,height,faceZ+.028,1.98,1.5,.05,0x1a2528);
    for (const side of [-1,1]) {
      frames.box(centre+.973*side,height,faceZ-.012,.032,1.5,.065,rim);
      frames.box(centre,height+.735*side,faceZ-.012,1.98,.03,.065,rim);
    }
    const levers = new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({
      roughness:.57, metalness:.22, emissive:0x170e06,
    }),cells.length*3);
    levers.frustumCulled=false;
    root.add(levers);
    const c=canvas.getContext("2d")!;
    function rect(x:number,y:number,w:number,h:number,color:string) {
      c.fillStyle=color; c.fillRect(x,y,w,h);
    }
    function text(value:string,x:number,y:number,size:number,color="#fff3ce",maxWidth?:number) {
      c.font="bold "+size+"px monospace";
      c.textAlign="center"; c.fillStyle=color; c.fillText(value,x,y,maxWidth);
    }
    const ink="#111b1d", accent=factory?"#83e6df":"#ffbf52";
    function base() {
      rect(0,0,1024,768,factory?"#263f46":"#483c2c");
      rect(24,24,976,80,ink);
      text(factory?"01   /   FACTORY POWER":"02   /   FIELD RETROFITS",512,81,46,accent);
      if (!factory) text("P V    •    PORT     /     STARBOARD",512,485,25);
      rect(0,716,1024,52,"#e8aa36");
      for(let x=-50;x<1030;x+=80) {
        c.save(); c.translate(x,716); c.transform(1,0,.65,1,0,0);
        rect(0,0,40,52,ink); c.restore();
      }
      for(const x of [13,1011]) for(const y of [14,705]) {
        c.fillStyle="#b9bbab"; c.beginPath(); c.arc(x,y,7,0,Math.PI*2); c.fill();
        rect(x-5,y-1,10,2,ink);
      }
    }
    function drawCell(cell:Cell,i:number,state:string,aimed:boolean,reading:string) {
      const {x,y,w,h,label,id}=cell;
      const mini=h<200;
      const color=state==="Connected"?"#65f8a9":state==="Tripped"||state==="Device fault"?
        "#ff684b":state==="Shed"?"#ffce50":"#a4abad";
      rect(x-w/2,y-h/2,w,h,aimed?"#fffbd2":"#10191b");
      rect(x-w/2+5,y-h/2+5,w-10,h-10,"#273033");
      rect(x-w/2+10,y-h/2+11,w-20,mini?32:46,factory?"#c0d6d5":"#e5cda1");
      text(label,x,y-h/2+(mini?36:45),factory?38:mini?26:22,ink,w-24);
      const meterY=y-h/2+(mini?46:64), meterH=mini?29:factory?53:40;
      rect(x-w/2+9,meterY,w-18,meterH,"#060f12");
      const digits=reading.startsWith("+")?"#80ffca":reading==="0 W"?"#99acaf":"#ffcc76";
      c.font="bold "+(factory?35:mini?20:22)+"px monospace";
      c.fillStyle=digits;
      c.fillText(reading,x,meterY+meterH*.74,w-26);
      const pivot=y+(mini?22:29), travel=mini?17:31;
      rect(x-w*.2,pivot-travel-16,w*.4,2*travel+32,"#080e10");
      const lampY=y+h/2-(mini?40:57);
      c.shadowColor=color; c.shadowBlur=16;
      rect(x-w*.26,lampY,w*.52,11,color); c.shadowBlur=0;
      const short=state==="Connected"?"ON":state==="Tripped"?"TRIP":state==="Isolated"?"OFF":state.toUpperCase();
      text(short,x,y+h/2-14,mini?19:factory?36:18,color,w-14);
      const pos = j.trips[id] ? 0 : j.circuits[id] ? 1 : -1;
      const gripY=height+(384-pivot+pos*travel)*scale;
      const gripX=centre+(512-x)*scale;
      const width=w*scale*(factory ? .48 : .72);
      for(let n=0;n<3;n++) {
        const offset=n===0?0:n===1?-1:1;
        const matrix=new T.Matrix4().makeScale(n?width*.12:width,mini ? .035 : .062,n ? .032 : .028);
        matrix.setPosition(gripX+offset*width*.36,gripY,faceZ-(n ? .017 : .046));
        levers.setMatrixAt(i*3+n,matrix);
        levers.setColorAt(i*3+n,new T.Color(n?0x97a2a0:id==="main"?0xe54123:factory?0xebae42:0xe8972d));
      }
    }
    let last="", lastSwitches="", nextMeter=0;
    function refresh(bus:Journey["bus"], aim?:Cell) {
      const states=cells.map(cell=>j.breakerState(cell.id,bus.auxiliary));
      const switches=states.join()+"|"+(aim?.id ?? "");
      const now=performance.now();
      if (switches===lastSwitches && now<nextMeter) return;
      lastSwitches=switches;
      nextMeter=now+250;

      const loads:Record<string,number>={...bus.delivered,main:bus.load};
      const readings=cells.map(({id})=>{
        const source=id==="solar" || id.includes(".pv.");
        const kw=source ? (id==="solar"?bus.solar:j.sectionKW(id)) : loads[id];
        const watts=Math.round(kw*1000);
        if (!watts) return "0 W";
        return (source?"+":"−")+(watts<1000?watts+" W":kw.toFixed(2)+" kW");
      });
      const fault=j.trips.main;
      const line=!factory?"":fault?"F01  OVERLOAD   "+j.peakFaultKW.toFixed(2)+" kW":
        !j.mainOnline?"F02  MAIN OPEN":bus.load.toFixed(1)+" / "+mainRating+" kW     BAT "+j.batteryLabel+"%";
      const key=switches+line+readings.join();
      if (key===last) return;
      last=key;
      base();
      cells.forEach((cell,i)=>drawCell(cell,i,states[i],aim===cell,readings[i]));
      if(factory) {
        rect(36,520,952,174,"#081819");
        const color=fault?"#ff764a":accent;
        text(line,512,586,44,color);
        for(let i=0;i<32;i++) rect(66+28*i,619,22,40,
          fault||i<bus.load/mainRating*32 ? i>26?"#ff734a":color:"#213a3c");
      }
      levers.instanceMatrix.needsUpdate=true;
      if(levers.instanceColor) levers.instanceColor.needsUpdate=true;
      map.needsUpdate=true;
    }
    return {centre,cells,refresh};
  });
  root.add(frames.finish());
  const direction=new T.Vector3();
  function target(camera:T.Camera) {
    camera.getWorldDirection(direction);
    if(direction.z<=0) return;
    const distance=(faceZ-camera.position.z)/direction.z;
    if(distance<0 || distance>2.1) return;
    const x=camera.position.x+direction.x*distance;
    const y=384-(camera.position.y+rise+direction.y*distance-height)/scale;
    for(const board of boards) {
      const u=512+(board.centre-x)/scale;
      const cell=board.cells.find(cell=>Math.abs(cell.x-u)<cell.w/2 && Math.abs(cell.y-y)<cell.h/2);
      if(cell) return cell;
    }
  }
  function update(camera:T.Camera, active:boolean) {
    const aim=active?target(camera):undefined;
    const bus=j.bus;
    for(const board of boards) board.refresh(bus,aim);
    return aim;
  }
  return {root,update,target};
}
