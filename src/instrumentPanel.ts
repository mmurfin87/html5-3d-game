import {formatSpeed,formatTemp,units} from "./units.ts";
export const sensors=[
  {id:"probe", label:"Temperature", unit:"°C", key:"temperature", short:"TEMP"},
  {id:"humidity", label:"Humidity", unit:"%", key:"humidity", short:"RH"},
  {id:"pressure", label:"Pressure", unit:"hPa", key:"pressure", short:"BARO"},
  {id:"speed", label:"Wind speed", unit:"m/s", key:"speed", short:"WIND"},
  {id:"vane", label:"Wind direction", unit:"°", key:"bearing", short:"DIR"}
] as const;
export const sensorY=(i:number)=>.088-i*.05;

import type {Device} from "./devices.ts";
import type {Journey} from "./power.ts";
import type {Send} from "./commands.ts";
import type {Receiver} from "./radar.ts";
import {deviceKW} from "./electrical.ts";

const segments=["abcdef","bc","abdeg","abcdg","bcfg","acdfg","acdefg","abc","abcdefg","abcdfg"];
function digits(canvas:HTMLCanvasElement,text:string){
  if(canvas.dataset.value===text) return;
  canvas.dataset.value=text;
  canvas.height=48;
  canvas.width=text.length*32-(text.includes(".")?20:0);
  const ctx=canvas.getContext("2d")!;
  for(const char of text){
    ctx.fillStyle="#78f4ce";
    if(char==="."){
      ctx.fillRect(2,41,6,6);
      ctx.translate(12,0);
      continue;
    }
    const lit=segments[Number(char)] ?? "g";
    function bar(id:string,x:number,y:number,vertical=false){
      ctx.save();
      ctx.translate(x,y);
      if(vertical) ctx.rotate(Math.PI/2);
      ctx.fillStyle=lit.includes(id)?"#78f4ce":"#15343c";
      ctx.beginPath();
      ctx.moveTo(-9,0);ctx.lineTo(-6,-2.5);ctx.lineTo(6,-2.5);
      ctx.lineTo(9,0);ctx.lineTo(6,2.5);ctx.lineTo(-6,2.5);
      ctx.fill();
      ctx.restore();
    }
    bar("a",15,3);bar("b",25,13.5,true);bar("c",25,34.5,true);
    bar("d",15,45);bar("e",5,34.5,true);bar("f",5,13.5,true);bar("g",15,24);
    ctx.translate(32,0);
  }
}

export function instrumentPanel(j:Journey,rx:Receiver,send:Send){
  const buttons=new Map<Device,HTMLButtonElement>();
  function power(parent:HTMLElement,id:Device,label:string,compact=false){
    const button=document.createElement("button");
    button.className="power";
    button.type="button";
    button.dataset.device=id;
    button.setAttribute("aria-label",label+" power");
    button.title=label+" · "+deviceKW[id]*1000+" W";
    button.onclick=()=>{send({do:"device",id,on:!j.switches[id]});};
    if(!compact) button.textContent=label;
    parent.prepend(button);
    buttons.set(id,button);
  }
  const top=document.getElementById("instrumentPower")!;
  power(top,"display","Display");
  power(top,"receiver","Receiver");
  power(document.getElementById("scannerPower")!,"scanner","Radar");
  power(document.getElementById("radioPower")!,"radio","Radio");
  const rows=sensors.map(({id,label,unit,key})=>{
    const row=document.createElement("div");
    row.className="instrument";
    power(row,id,label,true);
    const readout=document.createElement("div");
    readout.innerHTML='<b>'+label+'</b><output><canvas></canvas>'+unit+'</output>';
    row.prepend(readout);
    document.getElementById("instruments")!.append(row);
    return {id,key,unit:String(unit),canvas:readout.querySelector("canvas")!};
  });
  return ()=>{
    let watts=0;
    for(const [id,button] of buttons){
      const on=j.switches[id], live=rx.online[id];
      if(live && id!=="radio") watts+=deviceKW[id]*1000;
      button.setAttribute("aria-pressed",String(on));
      button.classList.toggle("blocked",on && !live);
      const name=button.closest(".instrument")?"":button.getAttribute("aria-label")!.split(" ")[0]+" ";
      const text=name+(!on?"OFF":live?"ON":"N/A");
      if(button.textContent!==text) button.textContent=text;
    }
    const total=top.querySelector("strong")!;
    const load="WX · "+watts+" W";
    if(total.textContent!==load) total.textContent=load;
    const sample=rx.history.at(-1);
    for(const row of rows){
      const {key,canvas}=row;
      const unit=row.unit=key==="temperature"?units.temperature:key==="speed"?units.speed:row.unit;
      if(canvas.nextSibling!.textContent!==unit) canvas.nextSibling!.textContent=unit;
      const value=rx.online.receiver?sample?.[key]:undefined;
      const text=value===undefined?"---":key==="bearing"?
        String(Math.round(value*180/Math.PI+360)%360).padStart(3,"0"):key==="speed"?
        formatSpeed(value).split(" ")[0]:key==="temperature"?
        formatTemp(value).slice(0,-unit.length):value.toFixed(1);
      digits(canvas,text);
      canvas.setAttribute("aria-label",value===undefined?"Unavailable":text+" "+unit);
    }
    return rows;
  };
}
