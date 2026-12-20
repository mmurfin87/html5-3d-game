import {powerBoard} from "./model.ts";
import * as T from "three";
import {Receiver, arc, bins, range, sweepSeconds} from "./radar.ts";
import type {Weather} from "./weather.ts";

const palette=["#0b2530","#136b61","#21b883","#a4cb42","#36588b","#549de4","#7ab9ee","#804185","#eb7aa4","#ff583a"];
const mint="#75f3ce";
function draw(screen:HTMLCanvasElement, rx:Receiver, road:number, time:number){
  const c=screen.getContext("2d")!;
  c.setTransform(1,0,0,1,240,240);
  c.fillStyle="#06141d";
  c.fillRect(-240,-240,480,480);
  if(!rx.online.display || !rx.online.receiver || !rx.online.scanner){
    const age=time-(rx.offlineSince??time);
    c.fillStyle="#ffcb76";
    c.font="bold 39px monospace";
    c.textAlign="center";
    c.fillText(!rx.online.display?"DISPLAY OFF":!rx.online.receiver?"NO RECEIVER":"RADAR OFFLINE",0,-10);
    if(rx.online.display && rx.online.receiver)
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
    c.translate(0,(road-ray.road)*219/range);
    c.rotate(i*arc-Math.PI/2);
    for(let j=0;j<bins;j++){
      const r=219/bins;
      const start=j;
      while(j+1<bins && ray.returns[j+1]===ray.returns[start]) j++;
      c.fillStyle=ray.blind?"#895d30":palette[ray.returns[start]];
      c.beginPath();
      c.arc(0,0,(j+1)*r+.5,0,arc+.005);
      c.arc(0,0,start*r,arc+.005,0,true);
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
    c.fillStyle="#07151fc9";
    c.fillRect(r*36.5-23,-34,24,32);
    c.fillStyle="#fff3bb";
    c.fillText(String(r),r*36.5-21,-7);
  }
  c.fillText("FWD",-29,-207);
  c.fillText("KM",193,225);
  c.fillText(rx.lastSweep===undefined?"SCAN…":"SCAN "+Math.floor(time-rx.lastSweep)+"s",-232,225);
}

export function weatherStation(roof:T.Group, barometer:T.Group, texture:T.CanvasTexture, weather:Weather){
  const rx=new Receiver();
  const screen=document.querySelector<HTMLCanvasElement>("#scope")!;
  const outlook=document.getElementById("outlook")!;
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
    box(roof,x,h/2,z,.055,h,.055,steel);
    box(roof,x,h-.08,z,.09,.14,.09,gold);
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
    box(cups,.215*Math.sin(a),0,.215*Math.cos(a),.08,.08,.085,ivory).rotation.y=a;
  }
  const probe=mount("probe",-.46,.96,-3);
  for(let i=-2;i<=2;i++) box(probe,0,i*.038,0,.17,.025,.17,ivory);
  let last=-1, previous=0;
  function update(road:number){
    rx.observe(weather,road);
    const d=rx.online, current=rx.history.at(-1);
    if(d.scanner && d.receiver) scanner.rotation.y=-rx.angle;
    const t=weather.elapsed;
    if(current?.bearing!==undefined) vane.rotation.y=Math.PI-current.bearing;
    cups.rotation.y+=(current?.speed??0)*.14*Math.max(0,Math.min(1.2,t-previous));
    previous=t;
    if(t>=last && t-last<.125) return;
    last=t;
    const panel=document.getElementById("radar")!;
    panel.classList.toggle("unavailable",!d.display || !d.receiver);
    panel.classList.toggle("noScan",!d.scanner);
    const summary=!d.display?"Display offline":!d.receiver?"Weather receiver offline":rx.forecast.summary;
    if(outlook.textContent!==summary) outlook.textContent=summary;
    draw(screen,rx,road,t);
    texture.needsUpdate=true;
    const trend=document.querySelector<HTMLCanvasElement>("#trends")!.getContext("2d")!;
    trend.clearRect(0,0,600,144);
    trend.font="bold 23px monospace";
    if(!d.display || !current) return;
    (["temperature","humidity","pressure"] as const).forEach((key,i)=>{
      const values=rx.history.map(s=>s[key]);
      const valid=values.filter(v=>v!==undefined);
      const min=Math.min(...valid), span=Math.max(.1,Math.max(...valid)-min);
      trend.fillStyle=trend.strokeStyle=[ "#ffcb76", "#91d5ff", mint ][i];
      const value=current[key];
      const age=valid.length ? Math.round(t-rx.history[values.lastIndexOf(valid[valid.length-1])].time) : 0;
      const label=value!==undefined ? value.toFixed(1)+[" °C"," %"," hPa"][i]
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
  return {update,rx};
}
