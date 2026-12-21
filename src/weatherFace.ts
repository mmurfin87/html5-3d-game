import * as T from "three";
import type {Device} from "./devices.ts";
import {sensors,sensorY,type instrumentPanel} from "./instrumentPanel.ts";

type Rows=ReturnType<ReturnType<typeof instrumentPanel>>;
type States=Record<Device,boolean>;

export function weatherFace(unit:T.Object3D){
  const plate=document.createElement("canvas");
  plate.width=680;
  plate.height=1128;
  const c=plate.getContext("2d")!;
  const map=new T.CanvasTexture(plate);
  map.colorSpace=T.SRGBColorSpace;
  const face=new T.Mesh(new T.PlaneGeometry(.17,.282),new T.MeshBasicMaterial({map}));
  face.position.set(.225,0,-.003);
  unit.add(face);
  const metal=c.createLinearGradient(0,0,0,1128);
  metal.addColorStop(0,"#495a62");
  metal.addColorStop(1,"#1c272f");
  const print=(text:string,x:number,y:number,size:number,color:string)=>{
    c.fillStyle=color;
    c.font="bold "+size+"px monospace";
    c.fillText(text,x,y);
  };
  let previous="";
  return (rows:Rows,switches:States,online:States)=>{
    const state=rows.map(r=>[r.canvas.dataset.value,r.unit,switches[r.id],online[r.id]].join()).join();
    if(previous===state)return;
    previous=state;
    c.fillStyle=metal;
    c.fillRect(0,0,680,1128);
    print("SURFACE WX",35,77,49,"#ffca70");
    print("OFF  ON",475,76,38,"#dce5e7");
    rows.forEach(({canvas,id,unit},i)=>{
      const y=564-sensorY(i)*4000;
      c.fillStyle="#061316";
      c.beginPath();
      c.roundRect(18,y-90,450,180,14);
      c.fill();
      print(sensors[i].short,36,y-37,42,"#b5c9c8");
      print(unit,445-c.measureText(unit).width,y-37,42,"#b5c9c8");
      if(switches[id] && !online[id])print("!",221,y-37,42,"#ffb54d");
      if(!online.display || !switches[id])return;
      const width=canvas.width*2;
      c.drawImage(canvas,445-width,y-23,width,96);
    });
    map.needsUpdate=true;
  };
}
