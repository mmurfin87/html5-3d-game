import type { Send } from "./commands.ts";
import type { Consoles, Radar } from "./consoles.ts";
import {weatherFace} from "./weatherFace.ts";
import {deviceKW} from "./electrical.ts";
import {instrumentPanel} from "./instrumentPanel.ts";
import type {Journey} from "./power.ts";
import { formatSpeed, formatTemp } from "./units.ts";
import {Anemometer} from "./anemometer.ts";
import {powerBoard} from "./model.ts";
import * as T from "three";
import {Receiver, arc, gates, closeGates, closeRange, edge, range, strikeLifetime, sweepSeconds} from "./radar.ts";
import type {Weather} from "./weather.ts";

const palette=["#0b2530","#136b61","#21b883","#a4cb42","#36588b","#549de4","#7ab9ee","#804185","#eb7aa4","#ff583a"];
const mint="#75f3ce";
const inbound=["#2c6858","#20b87a","#60ffad","#c2ffe1"];
const outbound=["#823f47","#d34a4c","#ff7366","#ffd2bf"];
function velocityColor(v:number){
  const speed=Math.abs(v);
  if(speed<4) return "#435365";
  return (v<0?inbound:outbound)[speed<15?0:speed<35?1:speed<70?2:3];
}
function draw(screen:HTMLCanvasElement, rx:Receiver, road:number, time:number,velocity:boolean,radius:number,scannerOn:boolean){
  const count=radius===closeRange?closeGates:gates;
  const scale=219/radius;
  const c=screen.getContext("2d")!;
  c.setTransform(1,0,0,1,240,240);
  c.fillStyle="#06141d";
  c.fillRect(-240,-240,480,480);
  if(!rx.online.display)return;
  if(!rx.online.receiver || !rx.online.scanner){
    if(!scannerOn && rx.online.receiver){
      c.textAlign="center";
      c.strokeStyle="#23404a";
      c.lineWidth=2;
      c.beginPath(); c.arc(0,0,214,0,2*Math.PI); c.stroke();
      c.fillStyle="#abccc9";
      c.font="bold 36px monospace";
      c.fillText("RADAR OFF",0,-10);
      c.fillStyle=mint;
      c.font="26px monospace";
      c.fillText(deviceKW.scanner+" kW saved",0,40);
      c.textAlign="start";
      return;
    }
    const age=time-(rx.offlineSince??time);
    c.fillStyle="#ffcb76";
    c.font="bold 39px monospace";
    c.textAlign="center";
    c.fillText(!rx.online.receiver?"NO RECEIVER":"RADAR OFFLINE",0,-10);
    if(rx.online.receiver)
      c.fillText(Math.floor(age)+" s offline",0,50);
    c.textAlign="start";
    return;
  }
  c.save();
  c.beginPath();
  c.arc(0,0,219,0,7);
  c.clip();
  rx.rays.forEach((ray,i)=>{
    if(time-ray.time>sweepSeconds+.25) return;
    c.save();
    c.translate(0,(road-ray.road)*scale);
    c.rotate(i*arc-Math.PI/2);
    const color=(j:number)=>ray.blind?"#895d30":velocity && ray.precip[j]?
      velocityColor(ray.velocity[j]):palette[ray.precip[j]];
    for(let j=0;j<count;j++){
      const start=j, fill=color(j);
      while(j+1<count && color(j+1)===fill) j++;
      c.fillStyle=fill;
      c.beginPath();
      c.arc(0,0,edge(j+1)*scale+.5,0,arc+.005);
      c.arc(0,0,edge(start)*scale,arc+.005,0,true);
      c.fill();
    }
    c.restore();
  });
  c.strokeStyle="#96dcd888";
  c.lineWidth=1.5;
  for(const r of [73,146,218]){
    c.beginPath(); c.arc(0,0,r,0,7); c.stroke();
  }
  c.fillStyle="#a2d7ce66";
  c.fillRect(-219,0,438,1);
  c.fillRect(0,-219,1,438);
  c.rotate(rx.angle);
  c.fillStyle=mint;
  c.fillRect(-1,-220,3,220);
  c.restore();
  c.fillStyle="#fff3bb";
  c.beginPath(); c.moveTo(0,-12); c.lineTo(8,9); c.lineTo(0,5); c.lineTo(-8,9); c.fill();
  c.font="bold 32px monospace";
  for(const r of [2,4,6]){
    const label=String(r*radius/range), width=label.length*19+4;
    c.fillStyle="#07151fc9";
    c.fillRect(r*36.5-width,-34,width,32);
    c.fillStyle="#fff3bb";
    c.fillText(label,r*36.5-width+2,-7);
  }
  c.save();
  c.lineJoin="round";
  c.lineWidth=4;
  c.strokeStyle="#100e20";
  c.fillStyle="#ffdf44";
  for(const strike of rx.strikes){
    const x=strike.x*scale,y=(road-strike.y)*scale;
    if(Math.hypot(x,y)>219) continue;
    c.globalAlpha=1-.75*(time-strike.time)/strikeLifetime;
    c.beginPath();
    c.moveTo(x+2,y-15); c.lineTo(x-10,y+2); c.lineTo(x-2,y+2);
    c.lineTo(x-6,y+15); c.lineTo(x+10,y-4); c.lineTo(x+2,y-4);
    c.lineTo(x+9,y-15); c.closePath();
    c.stroke(); c.fill();
  }
  c.restore();
  c.save();
  c.textAlign="right";
  c.fillStyle=rx.online.radio?"#ffdf44":"#ff9776";
  c.fillText(rx.online.radio?"⚡ "+strikeLifetime+"s":"⚡ OFF",232,-202);
  c.restore();
  if(rx.rotation){
    const x=rx.rotation.x*scale,y=(road-rx.rotation.y)*scale;
    if(Math.hypot(x,y)<220){
      c.beginPath();
      c.arc(x,y,22,0,2*Math.PI);
      c.strokeStyle="#15101c";
      c.lineWidth=8;
      c.stroke();
      c.strokeStyle="#ffcf48";
      c.lineWidth=4;
      c.stroke();
    }
  }
  c.fillStyle="#fff3bb";
  c.fillText(velocity?"VEL":"PREC",-232,-202);
  c.fillText("FWD",-29,-207);
  c.fillText("KM",193,225);
  c.fillText(rx.lastSweep===undefined?"SCAN…":"SCAN "+Math.floor(time-rx.lastSweep)+"s",-232,225);
}

export function weatherStation(roof:T.Group, barometer:T.Group, texture:T.CanvasTexture, weather:Weather, journey:Journey, send:Send, {radar}:Consoles){
  const rx=new Receiver();
  const updatePanel=instrumentPanel(journey,rx,send);
  const updateFace=weatherFace(barometer);
  const screen=document.querySelector<HTMLCanvasElement>("#scope")!;
  const outlook=document.getElementById("outlook")!;
  const mode=document.querySelector<HTMLSelectElement>("#radarMode")!;
  const distance=document.querySelector<HTMLSelectElement>("#radarRange")!;
  const rotation=document.querySelector<HTMLElement>("#radar .couplet")!;
  let shown=mode.value+distance.value;
  function show(){
    mode.value=radar.view;
    distance.value=String(radar.range);
    shown=mode.value+distance.value;
    document.getElementById("rainKey")!.hidden=mode.value==="wind";
    document.getElementById("velocityKey")!.hidden=mode.value!=="wind";
    screen.setAttribute("aria-label",mode.selectedOptions[0].text+" radar, road ahead up, "+distance.selectedOptions[0].text);
    last=-1;
  }
  mode.onchange=()=>{send({do:"radar",view:mode.value as Radar["view"]});show();};
  distance.onchange=()=>{send({do:"radar",range:Number(distance.value) as Radar["range"]});show();};
  const cube=new T.BoxGeometry();
  const steel=0x384e58, ivory=0xeee5cd, gold=0xffac37;
  function box(parent:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    const mesh=new T.Mesh(cube,new T.MeshLambertMaterial({color}));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    parent.add(mesh);
    return mesh;
  }
  box(barometer,0,0,-.105,.18,.1,.035,steel).name="weather.barometer";
  function mount(name:string,x:number,y:number,z:number){
    const group=new T.Group();
    group.name="weather."+name;
    group.position.set(x,y,z);
    roof.add(group);
    return group;
  }
  for(const [id,x,z,h] of [["weather.scanner",.46,-5,1.74],["weather.sensors",-.46,-3,1.6]] as const){
    roof.add(powerBoard(id,x,z));
    box(roof,x,h/2,z,.055,h,.055,steel).name=id+".mast";
    box(roof,x,h-.08,z,.09,.14,.09,gold).name=id+".mast";
  }
  const scanner=mount("scanner",.46,1.79,-5);
  box(scanner,0,0,0,.92,.16,.14,ivory);
  box(scanner,0,0,-.075,.76,.08,.02,steel);
  box(scanner,0,.09,0,.16,.04,.12,gold);
  const vane=mount("vane",-.46,1.35,-3);
  box(vane,0,0,0,.028,.026,.6,ivory);
  box(vane,0,0,.22,.035,.15,.16,gold);
  const cups=mount("anemometer",-.46,1.65,-3);
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3;
    box(cups,.11*Math.sin(a),0,.11*Math.cos(a),.02,.02,.22,steel).rotation.y=a;
    box(cups,.215*Math.sin(a),0,.215*Math.cos(a),.08,.08,.085,i===0 ? gold : ivory).rotation.y=a;
  }
  const probe=mount("probe",-.46,.96,-3);
  for(let i=-2;i<=2;i++) box(probe,0,i*.038,0,.17,.025,.17,ivory);
  const meter=new Anemometer();
  function spin(dt:number, truckSpeed:number){
    const {surface,gust}=weather.local;
    meter.step(dt,surface,gust,truckSpeed);
    cups.rotation.y=meter.angle;
    vane.rotation.y=meter.vane;
  }
  let last=-1;
  function update(road:number){
    rx.observe(weather,road);
    const d=rx.online, current=rx.history.at(-1);
    if(d.scanner && d.receiver) scanner.rotation.y=-rx.angle;
    if(shown!==radar.view+radar.range) show(); // Someone else can switch it.
    const t=weather.elapsed;
    if(t>=last && t-last<.125) return;
    last=t;
    updateFace(updatePanel(),journey.switches,d);
    mode.disabled=distance.disabled=!d.scanner || !d.receiver || !d.display;
    const panel=document.getElementById("radar")!;
    panel.classList.toggle("unavailable",!d.receiver);
    panel.classList.toggle("noScan",!d.display || !d.scanner);
    const summary=!d.receiver?"Weather receiver offline":rx.forecast.summary;
    if(outlook.textContent!==summary) outlook.textContent=summary;
    const warning=rx.warning(road);
    rotation.hidden=!warning;
    if(rx.rotation){
      const text=warning+" · Radar rotation · "+formatSpeed(rx.rotation.difference) + " difference";
      if(rotation.textContent!==text) rotation.textContent=text;
    }
    draw(screen,rx,road,t,mode.value==="wind",Number(distance.value),journey.switches.scanner);
    texture.needsUpdate=true;
    const trend=document.querySelector<HTMLCanvasElement>("#trends")!.getContext("2d")!;
    trend.clearRect(0,0,600,144);
    trend.font="bold 23px monospace";
    if(!current) return;
    (["temperature","humidity","pressure"] as const).forEach((key,i)=>{
      const values=rx.history.map(s=>s[key]);
      const valid=values.filter(v=>v!==undefined);
      const min=Math.min(...valid), span=Math.max(.1,Math.max(...valid)-min);
      trend.fillStyle=trend.strokeStyle=[ "#ffcb76", "#91d5ff", mint ][i];
      const value=current[key];
      const age=valid.length ? Math.round(t-rx.history[values.lastIndexOf(valid[valid.length-1])].time) : 0;
      const label=value!==undefined ? (i===0 ? formatTemp(value) : value.toFixed(1)+(i===1 ? " %" : " hPa"))
        : valid.length ? "stale "+age+" s" : "offline";
      trend.fillText(["Air","RH","Bar"][i]+"  "+label,4,i*48+32);
      trend.beginPath();
      let gap=true;
      values.forEach((v,j)=>{
        if(v===undefined){gap=true;return;}
        const x=596-(values.length-1-j)*5, y=i*48+40-32*(v-min)/span;
        if(gap) trend.moveTo(x,y);
        else trend.lineTo(x,y);
        gap=false;
      });
      trend.lineWidth=3;
      trend.stroke();
    });
  }
  return {update,rx,spin};
}
