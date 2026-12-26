import * as T from "three";
import { alongBed, headingOf, type Bed } from "./beds.ts";
import type { Journey } from "./power.ts";
import type { Send } from "./commands.ts";
import { hasHallSwitch, lightReach, lightSites } from "./panels.ts";
import { tile, type Structure } from "./ship.ts";
import { rise } from "./model.ts";
import { directions } from "./staircase.ts";

export function habitatLights(j:Journey, structure:Structure, send:Send) {
  const root=new T.Group();
  root.position.y=rise;
  const ceiling=new T.Group();
  root.add(ceiling);
  const ray=new T.Raycaster(), center=new T.Vector2();
  ray.far=lightReach;
  const cube=new T.BoxGeometry();
  const bronze=new T.MeshLambertMaterial({color:0x995d31});
  const ivory=new T.MeshLambertMaterial({color:0xe6d5a7});
  const inset=new T.MeshLambertMaterial({color:0x172329});
  const amber=new T.MeshBasicMaterial({color:0xffa359});
  const mint=new T.MeshBasicMaterial({color:0x76ffbf});
  const unlit=new T.MeshBasicMaterial({color:0});
  const dark=new T.MeshBasicMaterial({color:0x493829});
  const lit=new T.MeshBasicMaterial({color:0xfff1c6});
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext("2d")!;
  const grad=ctx.createRadialGradient(64,64,0,64,64,64);
  grad.addColorStop(0,"#ffc373");grad.addColorStop(.46,"#ff962d66");grad.addColorStop(1,"#ff730000");
  ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const glow=new T.MeshBasicMaterial({map,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.56});
  const plane=new T.PlaneGeometry();
  function box(parent:T.Group,x:number,y:number,z:number,w:number,h:number,d:number,mat:T.Material) {
    const m=new T.Mesh(cube,mat);
    m.position.set(x,y,z);m.scale.set(w,h,d);
    parent.add(m);
    return m;
  }
  function pool(parent:T.Group,x:number,y:number,z:number,w:number,d:number) {
    const m=new T.Mesh(plane,glow);
    m.rotation.x=-Math.PI/2;
    m.position.set(x,y,z);m.scale.set(w,d,1);
    parent.add(m);
    return m;
  }
  function rocker(parent:T.Group,x:number,y:number,z:number,label:string,key:string,reverse=false) {
    const plate=new T.Group();
    plate.position.set(x,y,z);
    if(reverse)plate.rotation.y=Math.PI;
    parent.add(plate);
    box(plate,0,0,0,.21,.29,.04,bronze);
    box(plate,0,0,.024,.18,.26,.023,inset);
    if(key==="kitchen" || key==="ceiling") {
      const tag=document.createElement("canvas");
      tag.width=256;tag.height=64;
      const c=tag.getContext("2d")!;
      c.fillStyle="#241b16";c.fillRect(0,0,256,64);
      c.fillStyle="#ffd89e";c.font="bold 44px monospace";c.textAlign="center";
      c.fillText(key.toUpperCase(),128,48);
      const texture=new T.CanvasTexture(tag);
      texture.colorSpace=T.SRGBColorSpace;
      const badge=new T.Mesh(plane,new T.MeshBasicMaterial({map:texture}));
      badge.position.set(0,-.19,.028);
      badge.scale.set(.32,.08,1);
      plate.add(badge);
    }
    const grip=box(plate,0,0,.054,.127,.18,.052,ivory);
    const led=box(plate,0,.064,.084,.08,.018,.012,dark);
    const selected=()=>key==="ceiling" || key==="kitchen" ? j.lights[key] : j.lights.bunks.includes(key);
    const toggle=()=>send({do:"light",name:key,on:!selected()});
    function update(power:boolean) {
      const on=selected();
      grip.rotation.x=on?-.29:.29;
      led.position.z=on?.064:.103;
      led.material=!power?unlit:on?mint:amber;
      return power&&on;
    }
    return {plate,label,selected,toggle,update};
  }
  const main=rocker(root,lightSites.main.x,1.19,lightSites.main.z,"Ceiling lights","ceiling");
  const kitchen=rocker(root,lightSites.kitchen.x,1.19,lightSites.kitchen.z,"Kitchen lights","kitchen");
  const hall=rocker(root,lightSites.hall.x,1.18,lightSites.hall.z,"Ceiling lights","ceiling");
  const ceilingLenses:T.Mesh[]=[];
  for(const z of [-4.6,0,4.6]) {
    box(ceiling,0,1.69,z,1.44,.06,.38,bronze);
    ceilingLenses.push(box(ceiling,0,1.64,z,1.34,.052,.31,lit));
    for(const x of [-.58,.58])box(ceiling,x,1.623,z,.037,.03,.34,inset);
  }
  const task=new T.PointLight(0xffbf72,0,2.65,1.45);
  task.position.set(0,rise+1.33,-6.83);
  const strips:T.Mesh[]=[], pools:T.Mesh[]=[];
  for(const x of [-1.25,1.25]) {
    box(root,x,1.52,-7.32,2.46,.085,.36,bronze);
    strips.push(box(root,x,1.46,-7.24,2.36,.046,.134,lit));
    pools.push(pool(root,x,.626,-7,2.8,.78));
  }
  const beds=new T.Group();
  root.add(beds);
  // At the head of the bed, facing its foot.
  function bedside(bed:Bed) {
    const {x,z}=bed;
    const key=x+","+z;
    const stand=new T.Group();
    const wall=alongBed(bed,.39), look=directions[bed.heading];
    stand.position.set(wall.x,0,wall.z);
    stand.rotation.y=Math.atan2(look.x,look.z);
    beds.add(stand);
    box(stand,0,.76,0,.79,.58,.07,bronze);
    box(stand,0,.76,-.04,.74,.52,.02,inset);
    const button=rocker(stand,.21,.78,-.075,"Reading lamp",key,true);
    box(stand,-.145,.96,-.15,.31,.06,.26,bronze);
    const lens=box(stand,-.145,.895,-.15,.25,.074,.2,lit);
    const wash=pool(stand,-.07,.511,-.32,1,.73);
    return {button,key,update(power:boolean){
      wash.visible=button.update(power);
      lens.material=wash.visible?lit:dark;
    }};
  }
  const lamps:ReturnType<typeof bedside>[]=[];
  function rebuild() {
    hall.plate.visible=hasHallSwitch(structure.plan);
    beds.clear(); lamps.length=0;
    for(let x=-4;x<=4;x++)for(let z=-7;z<=7;z++) {
      const heading=headingOf(tile(1,x,z,structure.plan));
      if(heading)lamps.push(bedside({deck:1,x,z,heading}));
    }
    j.lights.bunks=j.lights.bunks.filter(id=>lamps.some(l=>l.key===id));
  }
  rebuild();
  function target(camera:T.Camera) {
    ray.setFromCamera(center,camera);
    const buttons=[main,hall,kitchen,...lamps.map(l=>l.button)].filter(b=>b.plate.visible);
    const hit=ray.intersectObjects(buttons.map(b=>b.plate))[0];
    if(!hit)return;
    return buttons.find(s=>hit.object.parent===s.plate);
  }
  let tinted:T.Group|undefined, previous=false;
  function update(level:T.Group,full:boolean,power:boolean) {
    root.visible=level.visible;
    ceiling.visible=full;
    hall.update(power);
    const on=main.update(power),work=kitchen.update(power);
    for(const m of ceilingLenses)m.material=on?lit:dark;
    for(const m of strips)m.material=work?lit:dark;
    for(const m of pools)m.visible=work;
    task.intensity=level.visible && work?2.1:0;
    for(const l of lamps)l.update(power);
    if(previous!==on || tinted!==level) {
      previous=on;tinted=level;
      level.traverse(obj=>{
        if(obj instanceof T.Mesh && obj.material.userData.zone==="Habitat"){
          obj.material.color.setHex(on?0xffb669:0xffffff);
          obj.material.opacity=on?.4:.25;
        }
      });
    }
  }
  return {root,task,target,update,rebuild};
}
