import {indicatorColor,powerRocker} from "./powerRocker.ts";
import {weatherSwitch} from "./batSwitch.ts";
import * as T from "three";
import { cabItems } from "./furniture.ts";
type Console = "dash" | "nav" | "solar";
export type Key = {
  station: Console | "radio" | "weather";
  label: () => string;
  press: () => void;
  active?: () => boolean;
  powered?: () => boolean;
  // Why the control cannot act right now, or nothing when it can.
  refusal?: () => string | undefined;
  rotary?: Rotary;
};

export type Rotary = {
  angle:()=>number;
  min:number;
  max:number;
  turn:(angle:number)=>void;
  readout?:()=>string;
};

export const speedAngle=(value:number)=>(value-2.75)*Math.PI/3;

export const blinkPeriod = 700;

export function keyBank(root: T.Group, refused: (reason: string) => void = () => {}) {
  const fineControls: T.Group[] = [];
  const keys = new Map<T.Object3D, Key>();
  const draws: (() => void)[] = [];
  let focus: T.Object3D | undefined;
  const interlocks: {dependent: Key; required: Key; waiting: () => boolean; answered: () => boolean}[] = [];
  // An active control that needs another one first. Both lamps blink until the
  // requirement is met, or the dependent control is switched off. Once answered,
  // only the required control keeps blinking.
  function interlock(dependent: Key, required: Key, met: () => boolean, answered = () => false) {
    interlocks.push({dependent,required,waiting:()=>!!dependent.active?.() && !met(),answered});
  }
  function lampColor(key: Key, on: boolean, available: boolean) {
    const dark = performance.now()%blinkPeriod >= blinkPeriod/2 &&
      interlocks.some(({dependent,required,waiting,answered}) =>
        (key===required || (key===dependent && !answered())) && waiting());
    return indicatorColor(on,available && !dark);
  }
  function panelControl(x:number, z:number, title:string, action:Key & {station:Console}, kind:"rocker"|"stop"|"go"|(()=>string)="rocker") {
    const base=cabItems[action.station];
    const beam=typeof kind==="function" ? kind : undefined;
    let until=0, balked=0;
    const key:Key={...action, press(){
      const reason=action.refusal?.();
      if (reason) {
        balked=performance.now()+180;
        refused(reason);
        return;
      }
      until=performance.now()+160;
      action.press();
    }};
    const group = new T.Group();
    fineControls.push(group);
    group.position.set(base.x+x,.746,base.z+z);
    root.add(group);
    function part(w:number,h:number,d:number,color:number,y:number,z=0,parent:T.Object3D=group) {
      const mesh = new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
      mesh.position.set(0,y,z);
      parent.add(mesh);
      keys.set(mesh,key);
      return mesh;
    }
    part(.211,.016,.126,0x23323a,.008);
    // A tilted plaque rises above the switch, clear of the grip at seated eye height.
    function plaque(x:number,y:number,z:number,w:number,h:number,tilt:number) {
      const backing=part(w,.012,h,0x14222c,y,z);
      backing.position.x=x;
      backing.rotation.x=tilt;
      const canvas=document.createElement("canvas");
      canvas.width=512;
      canvas.height=Math.round(512*h/w);
      const ctx=canvas.getContext("2d")!;
      const map=new T.CanvasTexture(canvas);
      map.colorSpace=T.SRGBColorSpace;
      const face=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
      face.rotation.x=-Math.PI/2;
      face.position.y=.0065;
      backing.add(face);
      keys.set(face,key);
      return (text:string,color="#fff1c9")=>{
        ctx.fillStyle="#10212a";
        ctx.fillRect(0,0,512,canvas.height);
        ctx.fillStyle=color;
        ctx.textAlign="center";
        ctx.textBaseline="middle";
        ctx.font="bold "+Math.round(canvas.height*.85)+"px monospace";
        ctx.fillText(text,256,canvas.height*.53,488);
        map.needsUpdate=true;
      };
    }
    plaque(0,.094,-.048,.211,.067,.72)(title);
    part(.208,.065,.018,0x192930,.048,-.061);
    if (beam) plaque(0,.019,.05,.207,.032,.32)(title==="CAB"?"OFF WHITE RED":"OFF  AUTO  ON");
    const rotary=action.rotary;
    const outline=new T.Box3Helper(new T.Box3(
      new T.Vector3(-.106,0,-.079),new T.Vector3(rotary?.readout ? .307 : .106,.125,.069)),0xfff191);
    const line=outline.material as T.LineBasicMaterial;
    line.depthTest=false;
    line.depthWrite=false;
    outline.renderOrder=100;
    outline.visible=false;
    group.add(outline);
    let sync:()=>void;
    if (beam) {
      part(.182,.008,.029,0x080f12,.021);
      const grip=part(.051,.034,.048,0xbb8644,.04);
      part(.007,.002,.043,0xffedab,.018,0,grip);
      sync=()=>{
        const mode=beam();
        grip.position.x=mode==="Off" ? -.066 : mode==="Auto" || mode==="White" ? 0 : .066;
        grip.material.emissive.setHex(mode==="Red"?0xff1504:mode==="White"?0xffca83:0);
      };
    } else if (kind==="stop" || kind==="go" || rotary) {
      const stop=!rotary;
      function disc(radius:number,height:number,y:number,color:number) {
        const mesh=new T.Mesh(new T.CylinderGeometry(radius,radius,height,32),
          new T.MeshStandardMaterial({color}));
        mesh.position.set(0,y,.017);
        group.add(mesh);
        keys.set(mesh,key);
        return mesh;
      }
      disc(.049,.015,.025,stop ? 0xffc129 : 0xb18b52);
      const cap=disc(.043,stop ? .029 : .05,stop ? .045 : .056,kind==="go" ? 0x1f9a63 : stop ? 0xe32618 : 0x243945);
      if (rotary) {
        const stripe=part(.008,.003,.036,0xffda86,.026,-.02,cap);
        stripe.material.emissive.setHex(0x99702c);
        const display=rotary.readout && plaque(.208,.068,0,.196,.1,.72);
        if (display) part(.196,.045,.074,0x14222c,.035,0).position.x=.208;
        let last="";
        sync=()=>{
          cap.rotation.y=-rotary.angle();
          const value=rotary.readout?.();
          if (display && value && value!==last) display(last=value,"#78ffbe");
        };
      } else sync=()=>{
        cap.position.y=performance.now()<until ? .033 : .045;
        // A button that selects a mode glows while that mode is on.
        cap.material.emissive.setHex(!key.active?.() ? 0 : kind==="go" ? 0x35d98c : 0xb01408);
      };
    } else {
      part(.121,.012,.086,0x090f14,.022,.017);
      const rocker=part(.105,.026,.074,0x50626a,.04,.017);
      const lamp=part(.074,.003,.012,0x000000,.014,-.019,rocker);
      part(.068,.004,.005,0x9caeb0,.014,.022,rocker);
      sync=()=>{
        const on=key.active?.();
        // A refused press gives halfway, then springs back.
        rocker.rotation.x=performance.now()<balked ? 0 : on ? -.31 : .31;
        lamp.material.emissive.setHex(lampColor(key,!!on,key.powered?.() ?? true));
      };
    }
    draws.push(()=>{
      outline.visible=!!focus && keys.get(focus)===key;
      sync();
    });
    return {key,group};
  }
  function radioDial({mount,grip,r}:{mount:T.Group,grip:T.Group,r:number},key:Key & {rotary:Rotary}) {
    // A stationary pick surface covers the grip and the space between ridges.
    const hit=new T.Mesh(new T.BoxGeometry(r*2.15,r*2.15,.044),new T.MeshBasicMaterial({visible:false}));
    hit.position.z=.02;
    mount.add(hit);
    mount.traverse(node=>{if(node instanceof T.Mesh)keys.set(node,key);});
    const outline=new T.Box3Helper(new T.Box3(
      new T.Vector3(-r*1.08,-r*1.08,0),new T.Vector3(r*1.08,r*1.08,.043)),0xfff191);
    const line=outline.material as T.LineBasicMaterial;
    line.depthTest=line.depthWrite=false;
    outline.renderOrder=100;
    outline.visible=false;
    mount.add(outline);
    draws.push(()=>{
      grip.rotation.z=-key.rotary.angle();
      outline.visible=!!focus && keys.get(focus)===key;
    });
    return {key,group:mount};
  }
  function receiverControl(node:T.Object3D,station:"radio"|"weather",label:()=>string,press:()=>void) {
    const key:Key={station,label,press};
    // Keep the outline on the entire switch as the paddle tilts.
    node.updateWorldMatrix(true,true);
    const local=node.matrixWorld.clone().invert();
    const bounds=new T.Box3();
    node.traverse(child=>{
      if(!(child instanceof T.Mesh))return;
      keys.set(child,key);
      child.geometry.computeBoundingBox();
      const transform=new T.Matrix4().multiplyMatrices(local,child.matrixWorld);
      bounds.union(child.geometry.boundingBox!.clone().applyMatrix4(transform));
    });
    const outline=new T.Box3Helper(bounds.expandByScalar(.003),0xfff191);
    const line=outline.material as T.LineBasicMaterial;
    line.depthTest=line.depthWrite=false;
    outline.renderOrder=100;
    outline.visible=false;
    node.add(outline);
    draws.push(()=>{outline.visible=!!focus && keys.get(focus)===key;});
    return key;
  }
  function radarToggle(parent:T.Group,x:number,title:string,
    labels:[string,string],index:()=>number,press:()=>void,live:()=>boolean) {
    const group=new T.Group();
    group.position.set(x,.006,0);
    group.name="radar."+title;
    fineControls.push(group);
    parent.add(group);
    const canvas=document.createElement("canvas");
    canvas.width=320; canvas.height=484;
    const ctx=canvas.getContext("2d")!;
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    group.add(new T.Mesh(new T.PlaneGeometry(.08,canvas.height/4000),new T.MeshBasicMaterial({map})));
    const mount=new T.Group();
    mount.scale.setScalar(.83);
    group.add(mount);
    const {lever,illuminate}=weatherSwitch(mount,-.023,-.01);
    lever.scale.z=.77;
    receiverControl(group,"weather",()=>title+" · "+labels[index()],press);
    let last=-1;
    draws.push(()=>{
      illuminate(live());
      const selected=index();
      if(last===selected)return;
      last=selected;
      lever.rotation.x=selected ? .8 : -.8;
      ctx.fillStyle="#0c1b21";
      ctx.fillRect(0,0,320,canvas.height);
      ctx.textAlign="center";
      ctx.fillStyle="#ffe7b6";
      ctx.font="bold 65px monospace";
      ctx.fillText(title,160,64,304);
      ctx.font="bold 60px monospace";
      labels.forEach((text,i)=>{
        ctx.fillStyle=i===selected?"#78ffbe":"#9db3bc";
        ctx.fillText(text,231,i===0?155:408,163);
      });
      map.needsUpdate=true;
    });
  }
  function powerSwitch(parent:T.Object3D,x:number,y:number,name:string,label:string,
    on:()=>boolean,press:()=>void,available:()=>boolean){
    const group=new T.Group();
    group.name=name;
    group.position.set(x,y,0);
    fineControls.push(group);
    parent.add(group);
    const top=name.startsWith("radar.");
    if(top){
      const canvas=document.createElement("canvas");
      canvas.width=320; canvas.height=236;
      const ctx=canvas.getContext("2d")!;
      ctx.fillStyle="#0c1b21";
      ctx.fillRect(0,0,320,236);
      ctx.fillStyle="#ffe7b6";
      ctx.textAlign="center";
      ctx.font="bold 48px monospace";
      ctx.fillText(label,160,47);
      const map=new T.CanvasTexture(canvas);
      map.colorSpace=T.SRGBColorSpace;
      group.add(new T.Mesh(new T.PlaneGeometry(.08,.059),new T.MeshBasicMaterial({map})));
    }
    const update=powerRocker(group,top?-.007:0,top ? .53 : .39);
    receiverControl(group,name.startsWith("weather.") || top ? "weather" : "radio",()=>label+(on()?" · On":" · Off"),press);
    draws.push(()=>update(on(),available()));
  }
  function alarmButton(parent:T.Group,clear:HTMLButtonElement) {
    const group=new T.Group();
    fineControls.push(group);
    group.name="radar.silence";
    group.position.set(-.232,-.095,0);
    group.scale.y=.8;
    parent.add(group);
    group.add(new T.Mesh(new T.BoxGeometry(.166,.089,.012),new T.MeshStandardMaterial({color:0x11191d})));
    const cap=new T.Mesh(new T.BoxGeometry(.15,.073,.021),new T.MeshStandardMaterial({color:0xb32322}));
    cap.position.z=.016;
    group.add(cap);
    const canvas=document.createElement("canvas");
    canvas.width=450; canvas.height=216;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#ae2421";
    ctx.fillRect(0,0,450,216);
    ctx.fillStyle="#fff2d9";
    ctx.font="bold 94px monospace";
    ctx.textAlign="center";
    ctx.fillText("SILENCE",225,94);
    ctx.fillText("ALARM",225,191);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const face=new T.Mesh(new T.PlaneGeometry(.148,.071),new T.MeshBasicMaterial({map}));
    face.position.z=.011;
    cap.add(face);
    let until=0;
    receiverControl(group,"weather",()=>"Silence Alarm",()=>{
      until=performance.now()+160;
      clear.click();
    });
    draws.push(()=>{cap.position.z=performance.now()<until ? .006 : .016;});
  }
  return {fineControls, interlock, panelControl, radioDial, receiverControl, radarToggle, powerSwitch, alarmButton, keys, update(target?:T.Object3D) {
    focus = target;
    for (const draw of draws) draw();
  }};
}
