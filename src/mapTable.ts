import type { Send } from "./commands.ts";
import {buildings,streaming,city,floridaStart,region as mapId,place as mapName,mainWay} from "./region.ts";
import * as T from "three";
import { project,activeRoute,clearRoute,requestDestination,onRoad,terrain,blocks, roads, closestRoad, viewAt, length, type Alignment } from "./route.ts";
import type { Journey } from "./power.ts";

// North points right on the landscape paper. East points down.
const florida=mapId==="orlando";
function centered(lon:number,lat:number,scale:number) {
  const [,x,y]=mainWay.points[0];
  const factor=111195/1.8*scale;
  return {scale,x:256-(lat-y)*factor,y:147-(lon-x)*factor*Math.cos(y*Math.PI/180)};
}
const tampa=mapId==="tampa";
const west=mapId==="i4west";
const region=west ? {scale:.0037,x:291,y:255} : tampa ? {scale:.052,x:256,y:147} : florida ? centered(-81.3975,28.385,.0114) : city ? centered(-106.053,39.48,.121) : {scale:.039,x:139,y:155};
export const town=west ? centered(-81.324,28.232,.073) : tampa ? {scale:.18,x:256,y:147} : florida ? centered(-81.4065,28.296,.21) : city ? centered(-106.046,39.481,.235) : {scale:.218,x:-447,y:192};
const cloud=centered(-81.2836,28.248,.21);
const downtown=centered(-81.376,28.542,.235);
type Sheet=typeof region;
function paper(p:T.Vector3,sheet:Sheet) {
  return {x:sheet.x-p.z*sheet.scale,y:sheet.y+p.x*sheet.scale};
}

export function marker(distance: number, beatty: boolean, airportRoad = false, alignment:Alignment={},sheet=region) {
  if (!beatty) {
    const metres = T.MathUtils.euclideanModulo(distance * 1.8, 5000);
    return { x: 40 + 432 * metres / 5000, y: 152+(alignment.lateral??0)*432*1.8/5000, heading: (alignment.yaw??0)+(alignment.reversed ? Math.PI : 0) };
  }
  const pose = viewAt(distance,airportRoad,alignment).invert();
  return {
    ...paper(new T.Vector3().setFromMatrixPosition(pose),sheet),
    heading: Math.atan2(-pose.elements[8], pose.elements[10]),
  };
}

// Keep the token reachable for developer dragging beyond the paper edges.
function tableMarker(position:Placement,beatty:boolean,sheet:Sheet) {
  const p=marker(position.distance,beatty,position.airportRoad,position,sheet);
  return {...p,x:T.MathUtils.clamp(p.x,24,488),y:T.MathUtils.clamp(p.y,24,276)};
}

type Placement = Alignment & {distance:number; airportRoad:boolean};
export function snap(x:number,y:number,current:number,beatty:boolean,sheet=region):Placement {
  const period = beatty ? length : 5000/1.8;
  const start = city ? 0 : Math.floor(current/period)*period;
  const end = city ? Infinity : start+period-.0001;
  if(!beatty) return {
    distance:T.MathUtils.clamp(start+(x-40)*period/432,start,end),airportRoad:false
  };
  const point=new T.Vector3((y-sheet.y)/sheet.scale,0,(sheet.x-x)/sheet.scale);
  const {index,t}=closestRoad(point);
  return {distance:Math.min(end,start+t*roads[index].curve.getLength()),
    airportRoad:index===1,street:index>1 ? index : 0};
}

// Chart-space units keep the gesture consistent across zoom and screen sizes.
// Use a short history so a single noisy pointer event cannot reverse the cab.
type Sample = {x:number; y:number; time:number};
export function dragFacing(first:Sample, reversed:boolean) {
  const history=[first];
  return (point:Sample, roadHeading:number) => {
    history.push(point);
    while(history.length>2 && history[1].time<=point.time-90) history.shift();
    const from=history[0];
    const along=(point.x-from.x)*Math.cos(roadHeading)+(point.y-from.y)*Math.sin(roadHeading);
    const elapsed=point.time-from.time;
    if(Math.abs(along)>=8 && Math.abs(along)*1000>220*elapsed) reversed=along<0;
    return reversed;
  };
}

function editor(canvas:HTMLCanvasElement,beatty:boolean,getSheet:()=>Sheet,send:Send) {
  const toggle=document.querySelector<HTMLInputElement>("#mapDev")!;
  const hint=document.getElementById("mapHint")!;
  const dialog=canvas.closest("dialog")!;
  let journey:Journey|undefined;
  let drag:{id:number; x:number; y:number; start:number; facing:ReturnType<typeof dragFacing>; target?:Placement}|undefined;
  const instructions="Drag quickly along a road to face that way. Drag slowly to fine-tune. Release to stop.";
  const status=document.getElementById("routeStatus")!;
  const start=document.querySelector<HTMLButtonElement>("#routeStart")!;
  const clear=document.querySelector<HTMLButtonElement>("#routeClear")!;
  let message="";
  const distanceText=(units:number)=>units>=555.56 ? (units*.0018).toFixed(2)+" km" : Math.round(units*1.8)+" m";
  function controls(j:Journey) {
    if(!dialog.open || canvas.hidden) return;
    const state=activeRoute(j,beatty);
    const ready=j.stepsUp && j.driveOnline && j.charge>0 && onRoad(j,beatty);
    start.hidden=!state || j.arrived || toggle.checked;
    clear.hidden=j.destinationRoad<0 || toggle.checked;
    start.textContent=!j.stepsUp ? (j.stepsRequestedUp?"Raising steps…":"Raise steps") : j.autopilot ? "Stop" : "Start autopilot";
    start.disabled=!j.stepsUp ? !j.canToggleSteps || j.stepsRequestedUp : !j.autopilot && !ready;
    let text="Tap a road to choose a destination.";
    if(state) {
      const name=beatty ? roads[state.goal.road].name : "Highway";
      const left=Math.max(0,state.plan.total-state.progress);
      const next=state.plan.turns.find(t=>t.at>=state.progress);
      text=j.arrived ? "Arrived · "+name : name+" · "+distanceText(left)+" remaining";
      if(!j.arrived) {
        if(j.blocked) text+=" · Obstacle";
        else if(!onRoad(j,beatty)) text+=" · Return to pavement";
        else if(!j.driveOnline || !j.charge) text+=" · Drive unavailable";
        else if(j.panelsWaiting) text+=" · "+j.state;
        else if(next) text+=" · "+next.symbol+" "+roads[next.road].name+" in "+distanceText(next.at-state.progress);
      }
    } else if(j.destinationRoad>=0) text="No connected route. Choose another road.";
    status.hidden=toggle.checked;
    if(status.textContent!==(message||text)) status.textContent=message||text;
  }
  start.onclick=()=>{
    if(!journey) return;
    if(!journey.stepsUp) send({do:"steps",up:!journey.stepsRequestedUp});
    else if(journey.autopilot) send({do:"stop"});
    else if(activeRoute(journey,beatty)) send({do:"pilot",on:true});
  };
  let selection=0;
  clear.onclick=()=>{
    selection++;
    if(!journey) return;
    if(journey.autopilot) journey.command("stop");
    clearRoute(journey);
    message="";
  };
  canvas.onclick=async e=>{
    if(toggle.checked || !journey || drag) return;
    const p=point(e);
    const target=snap(p.x,p.y,journey.distance,beatty,getSheet());
    const road=target.street || (target.airportRoad ? 1 : 0);
    const at=city ? target.distance : T.MathUtils.euclideanModulo(target.distance,beatty ? length : 5000/1.8);
    if(!onRoad(journey,beatty)) {
      message="Drive onto a road before planning a route.";
      return;
    }
    const ticket=++selection;
    message="Finding route…";
    try{
      const plan=await requestDestination(journey,beatty,{road,at});
      if(ticket===selection) message=plan ? "" : "No connected route. Previous selection unchanged.";
    }catch{
      if(ticket===selection) message="Route unavailable. Try again when stopped.";
    }
  };
  function reset() {
    message="";
    drag=undefined;
    canvas.classList.toggle("editing",toggle.checked);
    hint.textContent=toggle.checked ? instructions : "";
  }
  toggle.onchange=reset;
  dialog.addEventListener("close",()=>{toggle.checked=false; reset();});
  // Undo the orthographic camera's tilt to intersect the paper plane.
  function point(e:MouseEvent) {
    const r=canvas.getBoundingClientRect();
    return {x:512*(e.clientX-r.left)/r.width,
      y:150+300*.92*Math.hypot(1,.55)*((e.clientY-r.top)/r.height-.5)};
  }
  canvas.onpointerdown=e=>{
    if(!toggle.checked || !journey || drag || e.button!==0 || !e.isPrimary) return;
    const p=point(e), m=tableMarker(journey,beatty,getSheet());
    if(Math.hypot(p.x-m.x,p.y-m.y+5)>30) return;
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:p.x-m.x,y:p.y-m.y,start:journey.distance,
      facing:dragFacing({...p,time:e.timeStamp},journey.reversed)};
  };
  canvas.onpointermove=e=>{
    if(!drag || drag.id!==e.pointerId) return;
    const p=point(e);
    drag.target=snap(p.x-drag.x,p.y-drag.y,drag.start,beatty,getSheet());
    const road=marker(drag.target.distance,beatty,drag.target.airportRoad,drag.target,getSheet());
    drag.target.reversed=drag.facing({...p,time:e.timeStamp},road.heading);
    hint.textContent=(beatty ? roads[drag.target.street || (drag.target.airportRoad ? 1 : 0)].name : "Highway")
      +" · Release to reposition and stop";
  };
  canvas.onpointerup=e=>{
    if(!drag || drag.id!==e.pointerId) return;
    if(drag.target && journey && toggle.checked && dialog.open) {
      journey.command("stop");
      clearRoute(journey);
      Object.assign(journey,drag.target,{turnStart:0,spurOrigin:0,lateral:0,longitudinal:0,blocked:false,yaw:0});
    }
    reset();
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(drag?.id===e.pointerId) reset();
  };
  return (j:Journey)=>{journey=j; controls(j); return drag?.target ?? j;};
}

type ChartData={outlines:Pick<typeof buildings[number],"tags"|"ring">[];ground:typeof import("./region.ts").layers};
function chart(beatty: boolean,sheet=region,data?:ChartData) {
  const point=([x,y]:number[])=>project(["",x,y]);
  const lots=data?.outlines??buildings;
  const rings=data?.outlines.map(b=>b.ring.map(point))??blocks;
  const ground=data?.ground.map(l=>({...l,points:l.points.map(point)}))??terrain;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 600;
  const c = canvas.getContext("2d")!;
  c.scale(2,2);
  c.fillStyle = "#efd8a6";
  c.fillRect(0,0,512,300);
  c.strokeStyle = "#c7b586";
  c.lineWidth = .6;
  for(let i=0;i<512;i+=24) {
    c.strokeRect(i,0,24,300);
    if(i<300) c.strokeRect(0,i,512,24);
  }
  c.strokeStyle = "#735534";
  c.lineWidth = 2;
  c.strokeRect(7,7,498,286);
  const ink = "#193e40";
  function label(text:string,x:number,y:number,size=14) {
    c.fillStyle = ink;
    c.font = "bold "+size+"px monospace";
    c.strokeStyle="#efd8a6";
    c.lineWidth=3;
    c.strokeText(text,x,y);
    c.fillText(text,x,y);
  }
  function road(points: {x:number;y:number}[],color:string,width:number) {
    c.beginPath();
    for(const p of points) c.lineTo(p.x,p.y);
    c.strokeStyle = "#fff1cc";
    c.lineWidth = width+(beatty ? .9 : 4);
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  const detail=sheet!==region;
  if(beatty) {
    c.save();
    c.beginPath();
    c.rect(10,43,492,207);
    // The overview also uses the margins north and south of the street grid.
    if(!detail) c.rect(115,14,270,273);
    c.clip();
    c.lineCap="round";
    c.lineJoin="round";
    for(const {kind,points,tags} of ground) {
      if(!detail && kind!=="waterway") continue;
      c.beginPath();
      for(const point of points) {
        const p=paper(point,sheet);
        c.lineTo(p.x,p.y);
      }
      if(kind==="waterway") {
        c.strokeStyle="#5e9496";
        c.lineWidth=tags.waterway==="river" ? 1.3 : .55;
        c.stroke();
      } else {
        c.fillStyle=kind==="parking" ? "#998d79" : kind==="landuse" ? "#b685572e" :
          tags.natural==="water" ? "#79a7a2" : "#8e8a5933";
        c.fill();
      }
    }
    for(const r of [...roads].reverse()) {
      const highway=r.kind==="motorway" || r.kind==="trunk";
      const major=highway || r.index<2 || ["primary","secondary","tertiary"].includes(r.kind);
      const color=r.index===0 ? "#a43721" : highway ? "#236076" : major ? ink : r.kind==="track" ? "#98754b" : "#486566";
      const width=detail ? (major ? 4 : 1.7) : (florida ? (highway || r.index===0 ? 2 : .45) : major ? 2.6 : .85);
      road(r.samples.map(p=>paper(p,sheet)),color,width);
    }
    if(detail) {
      const landmarks:Record<string,[number,number]>={
        "Hilltop Baptist Church":[203,54],
        "The Atomic Inn":[256,244],
        "Stagecoach Hotel and Casino":[367,211],
      };
      c.lineWidth=.55;
      for(const [i,ring] of rings.entries()) {
        const {tags}=lots[i];
        c.beginPath();
        for(const point of ring) {
          const p=paper(point,sheet);
          c.lineTo(p.x,p.y);
        }
        c.fillStyle=tags.building==="roof" ? "#f3dba6" : tags.tourism ? "#b55329" :
          tags.amenity ? "#236762" : "#ad7951";
        c.strokeStyle="#573b2d";
        c.fill();
        c.stroke();
      }
      for(const [i,{tags}] of lots.entries()) {
        const anchor=landmarks[tags.name];
        if(!anchor) continue;
        const p=paper(new T.Box3().setFromPoints(rings[i]).getCenter(new T.Vector3()),sheet);
        const [x,y]=anchor;
        c.beginPath();
        c.moveTo(p.x,p.y);
        c.lineTo(x,y-3);
        c.strokeStyle=ink;
        c.lineWidth=.9;
        c.stroke();
        label(tags.name.replace(" Hotel and Casino",""),x,y,10);
      }
    }
    c.restore();
    if(city) {
      if(west){
        if(detail) label("Florida’s Turnpike",255,132,12);
        else{
          label("Kissimmee",315,257,12);
          label("St. Cloud",249,272,12);
          label("Orlando",358,251,12);
          label("Lakeland",191,137,12);
          label("Tampa",183,43,12);
        }
      }else if(tampa) label("I-4 / I-275",260,112,12);
      else if(!detail && florida) {
        label("Kissimmee",122,131,13);
        label("Orlando",374,163,13);
        label("St. Cloud",92,230,13);
        label("I-4",270,78,12);
        label("Turnpike",315,94,12);
      } else if(detail && florida) {
        if(sheet===town) label("Broadway Ave",145,142,12);
        else if(sheet===cloud) label("13th Street",233,122,12);
        else label("Lake Eola",254,189,12);
      } else if(!florida) label("Main Street",148,178,12);
    } else if(detail) {
      label("NV 374",112,65);
      label("US 95",82,222);
      label("Main St",302,183,12);
      label("2nd St",165,237,12);
    } else {
      label("BEATTY",285,128,14);
      label("NV 374",140,53,12);
      label("Airport Rd",65,113,12);
      label("US 95",66,162,14);
    }
  } else road([marker(0,false),{x:472,y:152}],"#a43721",8);
  const title=florida && detail ? (sheet===town?"Kissimmee, FL":sheet===cloud?"St. Cloud, FL":"Downtown Orlando, FL") : mapName;
  label(city?title.toUpperCase():beatty?(detail?"BEATTY  /  STREETS":"BEATTY, NV"):"HIGHWAY  /  5 KM",22,36,19);
  label("N →",440,37,21);
  c.fillStyle=ink;
  c.fillRect(24,268,beatty ? sheet.scale*(detail?500:2000)/1.8 : 432/5,4);
  label(beatty?(detail?"500 m":"2 km"):"1 km",24,260);
  label(beatty?"© OpenStreetMap contributors":"REPEATING SECTION",250,273,13);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Cab faces +X. Build the miniature in paper pixels with height along +Z.
function dumpTruck() {
  const truck = new T.Group();
  const gold=0xffa514, dark=0x272931;
  const cube = new T.BoxGeometry();
  const tire = new T.CylinderGeometry(4,4,4,16);
  const materials = new Map<number,T.MeshStandardMaterial>();
  function part(x:number,y:number,z:number,w:number,d:number,h:number,color:number,geo:T.BufferGeometry=cube) {
    if(!materials.has(color)) materials.set(color,new T.MeshStandardMaterial({color,roughness:.7}));
    const mesh=new T.Mesh(geo,materials.get(color));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,d,h);
    truck.add(mesh);
  }
  part(0,0,5,38,17,4,dark);
  part(13,0,10,12,19,8,gold);
  part(14,0,14,10,18,6,0x164052);
  part(13,0,18,13,20,2,gold);
  part(20,0,6,2,20,3,0x848981);
  part(-7,0,9,26,21,4,0xb65a12);
  part(-7,0,11,22,17,1,0x613c29);
  for(const side of [-1,1]) {
    for(const x of [-15,-5,13]) part(x,side*10,4,1,1,1,dark,tire);
    part(-7,side*10,14,27,2,8,gold);
    part(-7+side*12,0,14,2,19,8,gold);
    part(19.5,side*6,10,1,4,2,0xfff6cc);
  }
  return truck;
}

export function mapTable(width:number,depth:number,beatty:boolean,send:Send) {
  const face = new T.Mesh(new T.PlaneGeometry(width,depth),new T.MeshBasicMaterial({map:chart(beatty)}));
  face.rotation.x = -Math.PI/2;
  const truck = dumpTruck();
  truck.scale.setScalar(width/512);
  truck.userData.target = "map";
  face.add(truck);

  const canvas = document.querySelector<HTMLCanvasElement>("#chart")!;
  const scene = new T.Scene();
  const replica = face.clone();
  replica.rotation.x = 0;
  const sun = new T.DirectionalLight(0xfff6db,2.4);
  sun.position.set(-2,3,4);
  scene.add(replica,sun,new T.HemisphereLight(0xffffff,0xffe6bf,1.7));
  const camera = new T.OrthographicCamera(-width/2,width/2,depth*.46,-depth*.46,.1,4);
  camera.position.set(0,-.55,1);
  camera.lookAt(0,0,0);
  let renderer:T.WebGLRenderer|undefined;
  let sheet=florida ? (floridaStart==="downtown"?downtown:floridaStart==="stcloud"?cloud:floridaStart?region:town) : region;
  const zoom=document.querySelector<HTMLButtonElement>("#townMap")!;
  zoom.hidden=!beatty;
  const overview=face.material.map;
  const sheets=florida ? [region,town,cloud,downtown] : [region,town];
  const textures=new Map([[region,overview]]);
  function zoomLabel(){
    zoom.textContent=sheet===region ? (florida?"Kissimmee":"Town streets") :
      florida && sheet===town ? "St. Cloud" : florida && sheet===cloud ? "Downtown Orlando" : "Region";
  }
  zoomLabel();
  zoom.onclick=()=>{
    sheet=sheets[(sheets.indexOf(sheet)+1)%sheets.length];
    zoomLabel();
  };
  let previousPlan:ReturnType<typeof activeRoute>;
  let previousSheet:Sheet|undefined;
  function trace(j:Journey) {
    const state=j.destinationRoad>=0 ? activeRoute(j,beatty) : undefined;
    if(state===previousPlan && previousSheet===sheet) return;
    previousPlan=state;
    previousSheet=sheet;
    if(!textures.has(sheet)){
      textures.set(sheet,chart(true,sheet));
      if(streaming && florida){
        const target=sheet;
        fetch("./maps/orlando/chart-"+sheets.indexOf(target)+".json").then(r=>{
          if(!r.ok) throw Error(r.statusText);
          return r.json();
        }).then((data:ChartData)=>{
          const texture=chart(true,target,data);
          const old=textures.get(target);
          textures.set(target,texture);
          if(old!==face.material.map) old?.dispose();
          previousSheet=undefined;
        }).catch(error=>console.warn("Using road-only chart",error));
      }
    }
    const base=textures.get(sheet)!;
    if(![...textures.values()].includes(face.material.map)) face.material.map?.dispose();
    face.material.map=base;
    if(!state || !base) return;
    const drawing=document.createElement("canvas");
    drawing.width=1024;
    drawing.height=600;
    const c=drawing.getContext("2d")!;
    c.drawImage(base.image as HTMLCanvasElement,0,0);
    c.scale(2,2);
    c.beginPath();
    c.rect(10,43,492,207);
    if(sheet===region) c.rect(115,14,270,273);
    c.clip();
    c.beginPath();
    let end={x:0,y:0};
    for(const point of state.plan.points) {
      end=beatty ? paper(point,sheet) : {x:40-point.z*432*1.8/5000,y:152+point.x*432*1.8/5000};
      c.lineTo(end.x,end.y);
    }
    c.lineCap=c.lineJoin="round";
    c.strokeStyle="#fff6ce";
    c.lineWidth=6;
    c.stroke();
    c.strokeStyle="#007367";
    c.lineWidth=3.5;
    c.stroke();
    c.beginPath();
    c.arc(end.x,end.y,6,0,2*Math.PI);
    c.fillStyle="#b32f12";
    c.fill();
    c.strokeStyle="#fff6ce";
    c.lineWidth=2;
    c.stroke();
    const texture=new T.CanvasTexture(drawing);
    texture.colorSpace=T.SRGBColorSpace;
    face.material.map=texture;
  }
  const preview = editor(canvas,beatty,()=>sheet,send);
  function place(model:T.Object3D,position:Placement,z:number) {
    const p=tableMarker(position,beatty,sheet);
    model.scale.setScalar(width/512*(beatty ? .62 : 1));
    model.position.set((p.x/512-.5)*width,(.5-p.y/300)*depth,z);
    model.rotation.z=-p.heading;
  }
  function update(j:Journey) {
    trace(j);
    place(truck,j,.021);
    const target=preview(j);
    if(canvas.hidden || !canvas.closest("dialog")?.open) return;
    if(!renderer) {
      renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:true});
      renderer.setSize(1024,540,false);
    }
    place(replica.children[0],target,0);
    renderer.render(scene,camera);
  }
  return {face,update};
}
