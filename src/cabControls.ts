import {feed} from "./electrical.ts";
import {sensors,sensorY} from "./instrumentPanel.ts";
import { formatTemp, roadSpeed } from "./units.ts";
import { vanPanel } from "./vanPanel.ts";
import { survivorPower } from "./instruments.ts";
import { doorTargets } from "./doorTargets.ts";
import { doorReach, type Leaf } from "./doors.ts";
import { knobGesture } from "./knob.ts";
import { tapSlop } from "./touch.ts";
import { speedAngle, keyBank, type Rotary } from "./cabKeys.ts";
import { doorPlan } from "./doorPlan.ts";
import {roadLabel,onRoad} from "./route.ts";
import {defaultRadioSound,airtime,conversations,tune,channels,type radioReceiver} from "./radio.ts";
import type { Settings } from "./saves.ts";
import * as T from "three";
import { cabItems, select, targets, type Target } from "./furniture.ts";
import type { Journey } from "./power.ts";
import { isVan, type Walker } from "./ship.ts";
import type { Send } from "./commands.ts";
import { definitionOf } from "./definitions.ts";
import { cabLights, headlightSettings, next } from "./panels.ts";
import type { Player } from "./player.ts";

function clock(hour: number) {
  const m = Math.round(hour*60);
  return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
}
export function cabControls(
  walker: Walker,
  me: Player,
  send: Send,
  j: Journey,
  cockpit: ReturnType<typeof import("./model.ts").cab>,
  camera: T.Camera,
  canvas: HTMLCanvasElement,
  overview: () => boolean,
  keys: Set<string>,
  weather: (detail?: boolean) => string,
  walkingLook: () => boolean,
  radio:ReturnType<typeof radioReceiver>,
  beatty:boolean,
  mouseAim: () => boolean,
  canInteract: () => boolean,
  armed: () => boolean,
  cctv: ReturnType<typeof import("./security.ts").security>,
  online:Journey["switches"]=j.switches,
  // Is an animal standing between the finger and a control at this distance?
  covered:(e:PointerEvent,distance:number)=>boolean=()=>false,
) {
  const {root, stick, walls} = cockpit;
  const handsFree = () => canInteract() && !armed();
  const panel = document.querySelector("dialog")!;
  const button = document.getElementById("station")!;
  const title = panel.querySelector("h2")!;
  const readout = panel.querySelector("p")!;
  const command = panel.querySelector<HTMLButtonElement>("#panelCommand")!;
  const stop = document.getElementById("stop")!;
  const chart = document.getElementById("chart")!;
  let active: Target | undefined;
  const { consoles } = walker.vehicle;
  const setChannel = (channel: number) => send({do:"tune",channel});
  const { seats } = walker.vehicle;
  const driving = () => seats.occupant("driver") === me.id;
  const facing = { x: 0, z: -1 };
  function pilotRefusal() {
    if (j.autopilot) return;
    if (!j.driveOnline) return "No drive power · Check Engineering";
    if (!j.charge) return "Battery empty";
    if (!onRoad(j,beatty)) return "Return to the road first";
  }
  function stepsRefusal() {
    if (!definitionOf(walker.structure.plan).steps) return "The van has no powered steps";
    if (!j.canToggleSteps) return "Stop before lowering the steps";
  }
  function current(direct?: Target) {
    if (overview() || walker.route) return;
    if (driving()) return direct ?? "seat";
    if(!direct && walkingLook() && walk.pitch>.05){
      const aimX=walker.p.x-Math.tan(walk.yaw)*(9.29+walker.p.z);
      if(Math.cos(walk.yaw)>.65){
        for(const id of ["weather","radio"] as const)
          if(aimX>=targets[id].left && aimX<=targets[id].right) direct=id;
      }
    }
    const id = select(walker.p, facing, direct);
    return id === "seat" && seats.taken("driver", me.id) ? undefined : id;
  }
  const panelSteps = panel.querySelector<HTMLButtonElement>("#panelSteps")!;
  const driverSteps = document.querySelector<HTMLButtonElement>("#steps")!;
  function updateSteps(button: HTMLButtonElement) {
    show(button.id, j.stepsRequestedUp ? "Lower front steps" : "Raise front steps");
    button.disabled = !!stepsRefusal();
    button.classList.toggle("waiting",j.stepsWaiting);
    if (isVan(walker.structure.plan)) show(button.id, "Camper van");
  }
  panelSteps.onclick = () => {
    if (active === "nav" && current("nav")) toggleSteps();
  };
  const toggleSteps = () => send({do:"steps",up:!j.stepsRequestedUp});
  const togglePilot = () => send({do:"pilot",on:!j.autopilot});
  const togglePanels = () => send({do:"panels",out:!j.requested});
  driverSteps.onclick = () => {
    if (driving() && !overview()) toggleSteps();
  };
  function refresh() {
    command.classList.toggle("waiting",active === "nav" ? j.pilotAlert : active === "solar" && j.panelsWaiting);
    switch (active) {
      case "dash":
        show("panelCabLight", "Cab lights · " + j.lights.cab);
        el("panelCabLight").setAttribute("aria-pressed",String(view.cabLight));
        command.textContent = "Headlights · " + view.headlights;
        return (
          roadSpeed(j.speed) + "   ·   Battery " +
          j.batteryLabel +
          "%\nMotor (estimated)   " +
          Math.round(Math.abs(j.speed) * 600) +
          " RPM   ·   " +
          formatTemp(28 + Math.abs(j.speed) * 9, 0) + "\nDrive draw " +
          j.driveKW.toFixed(1) +
          " kW\n" +
          j.state
        );
      case "nav":
        updateSteps(panelSteps);
        steer.disabled = throttle.disabled = !j.stepsUp;
        command.disabled = !!pilotRefusal();
        command.textContent = j.autopilot
          ? "Disengage autopilot"
          : "Engage autopilot";
        return (
          roadSpeed(j.speed) + "   ·   "+roadLabel(j,beatty)+"   ·   " +
          j.state +
          "\nCruise speed applies while autopilot is on."
        );
      case "solar":
        if (isVan(walker.structure.plan)) {
          camperPanel.update();
          return "";
        }
        plan.update();
        command.textContent = j.requested ? "Retract solar panels" : "Deploy solar panels";
        const power=survivorPower(j);
        return (j.motorOnline ? "" : "Wing drive offline · Check Engineering\n") +
          "Generation "+power.generation+" · Total load "+power.load+"\n"+
          "Battery "+j.batteryLabel+"% · "+power.remaining+
          (j.bus.battery<0 ? " left (game time)" : "")+"\n"+
          "Extension "+Math.round(j.extension*100)+"%";
      case "radio":
        command.textContent = "Next channel";
        return radio.status;
      case "weather":
        return (
          (j.clock.daylight ? "Daylight" : "Night") +
          "   ·   Sunrise "+clock(j.clock.sunrise)+"   ·   Sunset "+clock(j.clock.sunset)+"\n" +
          weather(true)
        );
      case "map":
        return (
          roadLabel(j,beatty)+"   ·   " +
          (j.odometer * 0.0018).toFixed(2) +
          " km travelled"
        );
      default:
        return "";
    }
  }
  function use(direct?: Target) {
    if (panel.open) {
      panel.close();
      return;
    }
    const id = current(direct);
    if (!id) return;
    keys.clear();
    if (id === "seat") {
      release();
      center();
      send(driving() ? {do:"stand"} : {do:"sit",seat:"driver"});
      return;
    }
    el("navCruise").hidden = id !== "nav";
    el("panelCabLight").hidden = id !== "dash";
    el("manualDrive").hidden = id !== "nav";
    if(document.pointerLockElement===canvas) document.exitPointerLock();
    if(driving()){
      release();
      endPan();
    }
    el("radioPanel").hidden=id!=="radio";
    if(id==="radio"){
      radioChannel.value=String(consoles.channel);
    }
    active = id;
    const camper = id === "solar" && isVan(walker.structure.plan);
    if (id === "solar" && !camper) plan.open();
    el("locks").hidden = id !== "solar" || camper;
    el("vanPanel").hidden = !camper;
    readout.hidden = camper;
    title.textContent = camper ? "Survivor · Camper van" : id === "solar" ? "Survivor · Solar & security" : targets[id].prompt;
    command.hidden = camper || (id !== "dash" && targets[id].action !== "configure");
    command.disabled = false;
    panelSteps.hidden = stop.hidden = id !== "nav";
    el("radar").hidden = id !== "weather";
    chart.hidden = id !== "map";
    el("mapTools").hidden = id !== "map";
    readout.textContent = refresh();
    panel.showModal();
  }
  panel.onclose = () => {
    if(active==="nav") releaseThrottle();
    active = undefined;
    keys.clear();
  };
  const volume=panel.querySelector<HTMLInputElement>("#radioVolume")!;
  const mute=panel.querySelector<HTMLInputElement>("#radioMute")!;
  const squelch=panel.querySelector<HTMLInputElement>("#squelch")!;
  const auto=panel.querySelector<HTMLInputElement>("#autoSquelch")!;
  function showSound(){
    const sound=radio.sound;
    volume.value=String(sound.volume);
    mute.checked=sound.muted;
    squelch.value=String(sound.squelch);
    squelch.disabled=auto.checked=sound.auto;
    panel.querySelector("output#volumeValue")!.textContent=sound.volume+"%";
    panel.querySelector("output#squelchValue")!.textContent=sound.auto ? "Adaptive" :
      sound.squelch ? sound.squelch+"%" : "Open";
  }
  volume.oninput=mute.onchange=squelch.oninput=auto.onchange=()=>{
    Object.assign(radio.sound,{volume:volume.valueAsNumber,muted:mute.checked,
      squelch:squelch.valueAsNumber,auto:auto.checked});
    showSound();
  };
  showSound();
  const radioCall=panel.querySelector<HTMLSelectElement>("#radioCall")!;
  const radioChannel=panel.querySelector<HTMLSelectElement>("#radioChannel")!;
  conversations.forEach((turns,i)=>{
    const seconds=Math.round(airtime(turns));
    const duration=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
    radioCall.add(new Option(turns[0].source[0]+" ↔ "+turns[1].source[0]+" · "+duration,String(i)));
  });
  const levels=panel.querySelector<HTMLFieldSetElement>("#radioLevels")!;
  function showLevels(){
    const turns=conversations[radioCall.selectedIndex];
    levels.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((slider,i)=>{
      const station=turns[i].source[0];
      const label=levels.querySelectorAll("label")[i];
      const manual=label.querySelector("input")!;
      const value=label.querySelector("output")!;
      label.querySelector("span")!.textContent=station;
      slider.setAttribute("aria-label",station+" signal strength");
      const fixed=radio.overrides.get(station);
      manual.checked=fixed!==undefined;
      slider.value=String(Math.round((fixed ?? .5)*100));
      function display(){
        value.value=manual.checked ? slider.value+"%" : "Auto";
        slider.setAttribute("aria-valuetext",value.value);
      }
      function apply(){
        if(manual.checked) radio.overrides.set(station,slider.valueAsNumber/100);
        else radio.overrides.delete(station);
        display();
      }
      manual.onchange=apply;
      slider.oninput=()=>{manual.checked=true;apply();};
      display();
    });
  }
  radioCall.onchange=showLevels;
  showLevels();
  for(let i=1;i<=channels;i++) radioChannel.add(new Option("CH "+i,String(i)));
  panel.querySelector<HTMLButtonElement>("#radioStart")!.onclick=()=>{
    setChannel(Number(radioChannel.value));
    radio.trigger(Number(radioChannel.value),Number(radioCall.value));
  };
  radio.canvas.onclick=e=>{
    const rect=radio.canvas.getBoundingClientRect();
    setChannel(Math.min(channels,1+Math.floor((e.clientX-rect.left)*channels/rect.width)));
  };
  command.onclick = () => {
    if (active === "dash") {
      cycleHeadlights();
      return;
    }
    if (active === "radio") {
      setChannel(tune(consoles.channel+1));
      return;
    }
    if (!active || !driving() && !current(active)) return;
    if (active === "solar") togglePanels();
    if (active === "nav") togglePilot();
  };
  stop.onclick = () => {
    if (active === "nav" && current("nav")) {
      send({do:"stop"});
    }
  };
  const el = (id: string) => document.getElementById(id)!;
  for (const [id, action] of [
    ["auto", togglePilot],
    ["brake", () => send({do:"stop"})],
    ["arrays", togglePanels],
  ] as const) {
    el(id).onclick = () => {
      if (driving() && !overview()) {
        if (action !== togglePanels) {
          release();
          keys.clear();
        }
        action();
      }
    };
  }
  el("security").onclick = () => use("solar");
  const camperPanel = vanPanel(el("vanPanel"),walker.doors,j,command,send);
  const plan = doorPlan(el("locks"), walker.doors, send);
  el("stand").onclick = () => {
    if (driving()) use();
  };
  const ranges = document.querySelectorAll<HTMLInputElement>(".cruise");
  let shownCruise: number | undefined;
  function syncCruise() {
    shownCruise = j.cruise;
    for (const input of ranges) {
      input.value = String(j.cruise);
      const value = roadSpeed(j.cruise);
      input.setAttribute("aria-valuetext", value);
      input.previousElementSibling!.textContent = "Cruise " + value;
    }
  }
  for (const input of ranges)
    input.oninput = () => setSpeed(input.valueAsNumber);
  syncCruise();

  const walk = { yaw: 0, pitch: -0.19 };
  const view = {
    yaw: 0,
    pitch: -0.13,
    get headlights() { return j.headlights; },
    get cabLight() { return j.lights.cab!=="Off"; },
    move(dx: number, dy: number) {
      if (!driving()) {
        walk.yaw -= dx;
        walk.pitch = T.MathUtils.clamp(walk.pitch - dy, -1.4, 1.4);
        return;
      }
      this.yaw = T.MathUtils.clamp(this.yaw - dx, -2.55, 2.55);
      this.pitch = T.MathUtils.clamp(this.pitch - dy, -1.23, 0.95);
    },
    step(dt: number) {
      if (!driving() && !walkingLook()) return;
      const axis = (positive: string, negative: string) =>
        Number(keys.has(positive)) - Number(keys.has(negative));
      this.move(axis("l", "j") * dt * 2, axis("k", "i") * dt * 1.5);
    },
  };
  let lookedAround = false;
  let pan: { id: number; x: number; y: number; moving?: boolean } | undefined;
  function endPan() {
    panelDrag=undefined;
    if (pan && canvas.hasPointerCapture(pan.id))
      canvas.releasePointerCapture(pan.id);
    pan = undefined;
  }
  function center() {
    endPan();
    view.yaw = 0;
    view.pitch = -0.13;
  }
  el("center").onclick = center;
  function cycleHeadlights() {
    send({do:"headlights",to:next(headlightSettings,j.headlights)});
  }
  el("headlights").onclick = cycleHeadlights;
  function toggleCabLight() {
    send({do:"cabLight",to:next(cabLights,j.lights.cab)});
  }
  el("panelCabLight").onclick = el("cabLight").onclick = toggleCabLight;
  window.addEventListener("keydown", (e) => {
    if (
      document.querySelector("dialog[open]") ||
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    if(!driving()) return;
    if(/^Digit[0-9]$/.test(e.code)) setChannel(Number(e.code.slice(-1)) || channels);
    if (e.code === "KeyC") center();
    if (e.code === "KeyH") el("headlights").click();
    if (e.code === "KeyB") el("cabLight").click();
  });
  const notice = el("controlNotice");
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function explain(reason: string) {
    notice.textContent = reason;
    notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.hidden = true; },2600);
  }
  const bank = keyBank(root,explain);
  const doorways = doorTargets(walker.doors,walls.leaves);
  let doorFocus: ReturnType<typeof doorways.target>;
  function inReach(door: Leaf) {
    const p = walker.doorPosition;
    return !driving() && door.deck === p.deck && Math.hypot(door.x-p.x,door.z-p.z)<doorReach;
  }
  cockpit.survivor.status=()=>{
    const doors=walker.doors.leaves;
    return {camper:isVan(walker.structure.plan),total:doors.length, locked:walker.doors.locked,
      open:doors.filter(d=>d.open>0).length};
  };
  const wings=bank.panelControl(-.34,.179,"SOLAR",{station:"solar", label:() => "Solar panels",
    powered:() => j.motorOnline && j.charge>0, active:() => j.requested, press:togglePanels});
  bank.panelControl(-.05,.179,"AUTO DOORS",{station:"solar",
    label:() => "Auto doors · Open as you approach", active:() => !walker.doors.locked,
    press:() => {
      send({do:"doors",auto:true});
      explain("Doors open as you approach");
    }},"go");
  bank.panelControl(.24,.179,"LOCKDOWN",{station:"solar", label:() => "Lockdown · Close all doors",
    active:() => walker.doors.locked,
    press:() => {
      send({do:"doors",auto:false});
      explain("All doors closing · Press a door to open it");
    }},"stop");
  let panelFocus: ReturnType<typeof reachableKey>;
  bank.panelControl(-.34,.208,"LIGHTS",{station:"dash", label:() => "Headlights · "+view.headlights,
    press:cycleHeadlights},()=>view.headlights);
  bank.panelControl(-.115,.208,"CAB",{station:"dash", label:() => "Cab · "+j.lights.cab,
    active:() => view.cabLight, press:toggleCabLight},()=>j.lights.cab);
  const pilot=bank.panelControl(-.31,.204,"PILOT",{station:"nav", label:() => "PILOT",
    refusal:pilotRefusal,
    powered:() => j.driveOnline && j.charge>0, active:() => j.autopilot, press:() => { release(); keys.clear(); togglePilot(); }});
  bank.panelControl(.31,.204,"STOP",{station:"nav", label:() => "STOP",
    press:() => { release(); keys.clear(); send({do:"stop"}); }},"stop");
  const frontSteps=bank.panelControl(.28,-.22,"STEPS",{station:"nav", label:() => "STEPS",
    refusal:stepsRefusal, powered:() => j.mainOnline && j.charge>0, active:() => j.stepsRequestedUp, press:toggleSteps});
  bank.interlock(pilot.key,frontSteps.key,()=>j.stepsUp);
  bank.interlock(pilot.key,wings.key,()=>!j.panelsWaiting,()=>!j.requested);
  let panelDrag: {rotary:Rotary, id:number, gesture:ReturnType<typeof knobGesture>, hit:T.Intersection} | undefined;
  let direction=1;
  function setSpeed(value:number) {
    send({do:"cruise",speed:T.MathUtils.clamp(Math.round(value*10)/10,.5,5)});
    syncCruise();
  }
  const dial=bank.panelControl(-.345,-.22,"SET",{
    station:"nav", label:()=>"Cruise · "+roadSpeed(j.cruise),
    press(){
      if (j.cruise>=5) direction=-1;
      if (j.cruise<=.5) direction=1;
      setSpeed(j.cruise+direction*.1);
    },
    rotary:{min:speedAngle(.5),max:speedAngle(5),angle:()=>speedAngle(j.cruise),
      turn:angle=>setSpeed(2.75+angle*3/Math.PI),readout:()=>roadSpeed(j.cruise)},
  });
  const span=Math.PI*.75;
  const tuning=bank.radioDial(cockpit.radioDials.tuning,{
    station:"radio",label:()=>"Tune · CH "+consoles.channel,
    press:()=>setChannel(tune(consoles.channel+1)),
    rotary:{min:-span,max:span,angle:()=>span*(2*(consoles.channel-1)/(channels-1)-1),
      turn:a=>setChannel(1+Math.round((1+a/span)*(channels-1)/2))},
  });
  let volumeDirection=1;
  function setVolume(value:number) {
    radio.sound.volume=T.MathUtils.clamp(Math.round(value),0,100);
    showSound();
  }
  const gain=bank.radioDial(cockpit.radioDials.volume,{
    station:"radio",label:()=>"Volume · "+radio.sound.volume+"%",
    press(){
      if(radio.sound.volume>=100)volumeDirection=-1;
      if(radio.sound.volume<=0)volumeDirection=1;
      setVolume(radio.sound.volume+5*volumeDirection);
    },
    rotary:{min:-span,max:span,angle:()=>span*(radio.sound.volume/50-1),
      turn:a=>setVolume(50*(1+a/span))},
  });
  function radarSelector(x:number,title:string,id:string,values:[string,string],labels:[string,string]){
    const select=el(id) as HTMLSelectElement;
    bank.radarToggle(cockpit.barometer,x,title,labels,()=>Number(select.value===values[1]),()=>{
      select.value=select.value===values[0]?values[1]:values[0];
      select.dispatchEvent(new Event("change",{bubbles:true}));
    },()=>online.scanner && online.display && online.receiver);
  }
  radarSelector(-.275,"MODE","radarMode",["rain","wind"],["PREC","VEL"]);
  radarSelector(-.189,"RANGE","radarRange",["6000","1500"],["6 km","1.5 km"]);
  const hasSupply=(id:keyof Journey["switches"])=>j.auxiliaryFeed(feed(id)) && j.healthy[id];
  for(const [id,x,title] of [["scanner",-.275,"RADAR"],["display",-.189,"DISPLAY"]] as const){
    bank.powerSwitch(cockpit.barometer,x,.103,"radar."+title,title,()=>j.switches[id],
      ()=>send({do:"device",id,on:!j.switches[id]}),()=>hasSupply(id));
  }
  sensors.forEach(({id,label},i)=>{
    bank.powerSwitch(cockpit.barometer,.281,sensorY(i),"weather."+id,label,()=>j.switches[id],
      ()=>send({do:"device",id,on:!j.switches[id]}),()=>hasSupply(id));
  });
  bank.powerSwitch(cockpit.overhead.getObjectByName("radio.receiver")!,-.172,.072,"radio.power","Radio power",
    ()=>j.switches.radio,()=>send({do:"device",id:"radio",on:!j.switches.radio}),()=>hasSupply("radio"));
  bank.alarmButton(cockpit.barometer,el("radarClear") as HTMLButtonElement);
  bank.receiverControl(cockpit.beacon,"weather",()=>el("radarClear").textContent||"Clear siren & light",
    ()=>el("radarClear").click());
  bank.receiverControl(cockpit.barometer.getObjectByName("weather.display")!,"weather",
    ()=>"Weather report",()=>use("weather"));
  bank.receiverControl(cockpit.overhead.getObjectByName("radio.display")!,"radio",
    ()=>"Open radio",()=>use("radio"));
  const selectors=cctv.receivers.map(r=>{
    bank.powerSwitch(r.monitor,.109,-.107,"camera."+r.side+".power",r.side?"Right monitor":"Left monitor",
      ()=>cctv.switchedOn(r),()=>cctv.togglePower(r),()=>hasSupply(r.device));
    bank.receiverControl(r.screen,"radio",()=>"Security · "+r.mode,()=>{
      cctv.focus(r.side);
      el("cameras").click();
    });
    for(const {face,name} of r.legends){
      bank.receiverControl(face,"radio",()=>"Camera · "+name,()=>cctv.setMode(r,name));
    }
    for(const part of [r.bezel,r.lever]){
      bank.receiverControl(part,"radio",()=>"Camera mode · "+r.mode,()=>cctv.setMode(r));
    }
    const key=bank.receiverControl(r.dial,"radio",()=>"Next camera",()=>cctv.select(1,r));
    key.rotary=cctv.rotary(r);
    return {group:r.dial,key};
  });
  const dials=[dial,tuning,gain,...selectors];
  window.addEventListener("blur", endPan);
  // Project the physical handle so the hit area follows the camera and viewport.
  let drag: number | undefined,
    originX = 0, origin = 0;
  function release() {
    if (drag !== undefined && canvas.hasPointerCapture(drag))
      canvas.releasePointerCapture(drag);
    drag = undefined;
    send({do:"steer",throttle:0,steering:0});
  }
  const ray = new T.Raycaster();
  let cursor: MouseEvent | undefined;
  canvas.addEventListener("pointermove", e => {
    cursor = e.pointerType === "touch" ? undefined : e;
  });
  canvas.addEventListener("pointerleave", () => { cursor = undefined; });
  function aimRay(e?: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    const aim = walkingLook() && mouseAim();
    camera.updateMatrixWorld();
    ray.setFromCamera(aim || !e ? new T.Vector2() : new T.Vector2(
      ((e.clientX - rect.left) * 2) / rect.width - 1,
      1 - ((e.clientY - rect.top) * 2) / rect.height,
    ), camera);
    return ray.ray;
  }
  function pick(e?: MouseEvent) {
    aimRay(e);
    const deck = walker.p.deck;
    const controls = deck === -1 ? walls.serviceDoor : deck === 2 ? walls.greenhouseDoor : root;
    return ray.intersectObject(controls).find(({object}) => {
      if (!(object instanceof T.Mesh)) return false;
      for (let node: T.Object3D | null = object; node; node = node.parent)
        if (!node.visible) return false;
      return true;
    });
  }
  function reachableKey(object?: T.Object3D) {
    const key = object && bank.keys.get(object);
    if (!key) return;
    if (driving() || current(key.station)) return key;
  }
  function canOperate() {
    return !overview() && !walker.route && handsFree() && !document.querySelector("dialog[open]");
  }
  // Find what a tap here would operate. The action checks its reach again,
  // because the player can move before the finger lifts.
  type Control = {distance:number; run:()=>void; handled:boolean; station?:boolean};
  function controlAt(e: MouseEvent): Control | undefined {
    if (!canOperate()) return;
    const hit = pick(e);
    if (!hit) return;
    const leaf = doorways.target(hit)?.door;
    if (leaf) {
      if (!inReach(leaf)) {
        // An automatic door opens on the way there. Others need the hint.
        if (driving() || leaf.mode === "Auto") return;
        return {distance:Infinity, handled:true, station:true, run:() => explain("Move closer to the door")};
      }
      // An open or automatic doorway must not take a tap meant for a pet beyond it.
      const idle = leaf.mode === "Auto" || leaf.open > 0;
      return {distance:idle ? Infinity : hit.distance, handled:true,
        run:() => { if (inReach(leaf)) send({do:"door",name:leaf.name}); }};
    }
    const key = reachableKey(hit.object);
    if (key) return {distance:hit.distance, handled:true,
      run:() => { if (driving() || current(key.station)) key.press(); }};
    const receiver = receiverButton(hit);
    if (receiver) return {distance:hit.distance, handled:true,
      run:() => { if (current("radio")) { receiver.press(); showSound(); } }};
    let node: T.Object3D | null = hit.object;
    while (node && !node.userData.target) node = node.parent;
    if (!node) return;
    const {target} = node.userData;
    if (driving() && target === "seat") return;
    return {distance:Infinity, station:true, run:() => use(target),
      handled:node.name==="weather.receiver" || node.name==="radio.receiver"};
  }
  // Every finger keeps the control it landed on. Browsers send no click for a
  // second finger or one that drifts, so touches act as they lift.
  type Press = Control & {down:PointerEvent; moved:boolean};
  const presses = new Map<number,Press>();
  let mousePress: Press | undefined, settled = false;
  const operates = (press?: Press): press is Press =>
    !!press && !press.moved && canOperate() && !covered(press.down,press.distance);
  canvas.addEventListener("touchend", e => {
    if (settled) e.preventDefault();
  }, {passive:false});
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    settled = false;
    const landed = controlAt(e);
    const press = landed && {...landed,down:e,moved:false};
    if (e.pointerType === "mouse") mousePress = press;
    if (press) presses.set(e.pointerId,press);
    else presses.delete(e.pointerId);
    if (panelDrag) return;
    lookedAround = false;
    const hit = handsFree() && (driving() || current("nav") || current("radio") || current("solar") || walker.doors.nearest(walker.doorPosition)) ? pick(e) : undefined;
    const key=hit && reachableKey(hit.object);
    const control=key?.rotary && dials.find(d=>d.key===key);
    if (hit && control && key?.rotary && !overview() && !walker.route && !pan && drag===undefined) {
      const rotary=key.rotary;
      const center=control.group.localToWorld(control===dial ? new T.Vector3(0,.082,.017) : new T.Vector3(0,0,.04));
      const gesture=knobGesture(center,camera,canvas,e,walkingLook() && mouseAim(),
        rotary.angle(),rotary.min,rotary.max);
      panelDrag={rotary,id:e.pointerId,gesture,hit};
      if (document.pointerLockElement!==canvas) canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (document.pointerLockElement === canvas) return;
    const onStick = hit?.object.parent?.parent === stick;
    if (!driving() && !onStick) {
      if (!walkingLook() || pan || e.pointerType === "mouse") return;
      lookedAround = false;
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    const point = stick.localToWorld(new T.Vector3(0, 0.22, 0)).project(camera);
    const dx = e.clientX - rect.left - ((1 + point.x) * rect.width) / 2;
    const dy = e.clientY - rect.top - ((1 - point.y) * rect.height) / 2;
    if (
      (hit && bank.keys.has(hit.object)) ||
      point.z < -1 ||
      point.z > 1 ||
      Math.hypot(dx, dy) > Math.max(34, rect.height * 0.09)
    ) {
      if (pan) return;
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (drag !== undefined) return;
    presses.delete(e.pointerId);
    mousePress = undefined;
    originX = e.clientX;
    origin = e.clientY;
    drag = e.pointerId;
    canvas.setPointerCapture(drag);
  });
  canvas.addEventListener("pointermove", (e) => {
    const press = presses.get(e.pointerId);
    if (press && Math.hypot(e.clientX-press.down.clientX,e.clientY-press.down.clientY) >= tapSlop)
      press.moved = true;
    if (panelDrag?.id===e.pointerId) {
      const angle=panelDrag.gesture.move(e);
      if (angle!==undefined) {
        lookedAround=true;
        if (press) press.moved=true;
        if (handsFree() && !overview() && !walker.route && reachableKey(panelDrag.hit.object) &&
            !document.querySelector("dialog[open]")) panelDrag.rotary.turn(angle);
      }
      return;
    }
    if (pan?.id === e.pointerId) {
      if (!driving() && !walkingLook()) return endPan();
      if (!pan.moving && (press ? !press.moved : Math.hypot(e.clientX-pan.x, e.clientY-pan.y) < 5)) return;
      pan.moving = lookedAround = true;
      const sensitivity =
        2.7 / Math.min(canvas.clientWidth, canvas.clientHeight);
      view.move(
        (e.clientX - pan.x) * sensitivity,
        (e.clientY - pan.y) * sensitivity,
      );
      pan.x = e.clientX;
      pan.y = e.clientY;
    }
    if (e.pointerId !== drag) return;
    const axis = (delta:number) => Math.abs(delta)<4 ? 0 : delta/Math.min(90,canvas.clientHeight*.17);
    send({do:"steer",throttle:axis(origin-e.clientY),steering:axis(e.clientX-originX)});
  });
  for (const event of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(event, (e) => {
      if (panelDrag?.id===e.pointerId) panelDrag=undefined;
      if (e.pointerId === drag) release();
      if (e.pointerId === pan?.id) endPan();
      const press = presses.get(e.pointerId);
      presses.delete(e.pointerId);
      if (event==="pointerup" && e.pointerType !== "mouse" && operates(press)) {
        settled = true;
        press.run();
      }
    });
  window.addEventListener("blur", () => {
    release();
    presses.clear();
    mousePress = undefined;
  });
  const throttle = panel.querySelector<HTMLInputElement>("#throttle")!;
  const steer=panel.querySelector<HTMLInputElement>("#steer")!;
  function releaseThrottle(){
    throttle.value=steer.value="0";
    send({do:"steer",throttle:0,steering:0});
  }
  function applySliders(){
    if(active==="nav" && current("nav")) send({do:"steer",throttle:throttle.valueAsNumber,steering:steer.valueAsNumber});
  }
  for(const slider of [throttle,steer]) {
    slider.oninput=applySliders;
    for(const event of ["pointerup","pointercancel","keyup"])
      slider.addEventListener(event,()=>{slider.value="0";applySliders();});
  }
  window.addEventListener("blur",()=>{if(active==="nav") releaseThrottle();});
  const driveKeys = new Set(["w", "s", "arrowup", "arrowdown", "a", "d", "arrowleft", "arrowright"]);
  function keyboard(e: KeyboardEvent) {
    const key = e.key.toLowerCase();
    if (
      document.querySelector("dialog[open]") ||
      !driving() ||
      !driveKeys.has(key) ||
      drag !== undefined
    )
      return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.type === "keydown") keys.add(key);
    else keys.delete(key);
    const held = (letter: string, arrow: string) => Number(keys.has(letter) || keys.has("arrow" + arrow));
    send({do:"steer", throttle:held("w","up") - held("s","down"), steering:held("d","right") - held("a","left")});
  }
  window.addEventListener("keydown", keyboard);
  window.addEventListener("keyup", keyboard);
  function show(id: string, text: string) {
      const node = el(id);
      if (node.textContent !== text) node.textContent = text;
    }
  // The touch layout keeps driving essentials in view and the rest in a drawer.
  const driver = el("driver");
  let drawer = false;
  function showDrawer(open: boolean) {
    drawer = open;
    driver.classList.toggle("open", open);
    show("drivePanels", open ? "Close" : "Panels");
    el("drivePanels").setAttribute("aria-expanded", String(open));
  }
  el("drivePanels").onclick = () => showDrawer(!drawer);
  for (const [id, source] of [["barStand","stand"],["barAuto","auto"],["barStop","brake"]])
    el(id).onclick = () => el(source).click();
  function updateDriver() {
    show("barSpeed", roadSpeed(j.speed));
    show("barCharge", (j.infinitePower ? "∞" : j.batteryLabel + "%") + " battery");
    show("barState", j.faultAlert || (j.stepsUp ? j.state : "Steps down · Open Panels"));
    show("lookHelp", document.pointerLockElement === canvas ? "Esc for cursor" : "Drag to look");
    show("headlights", "Headlights · " + view.headlights);
    show("cabLight", "Cab · " + j.lights.cab);
    el("cabLight").setAttribute("aria-pressed", String(view.cabLight));
    show("conditions", el("clock").textContent + " · " + weather());
    show("rate", el("time").textContent!);
    show("driveSpeed", roadSpeed(j.speed));
    show("draw", "Draw " + j.driveKW.toFixed(1) + " kW");
    show("economy", j.speed ? j.efficiency.toFixed(1) + " m / 1%" : "— m / 1%");
    (el("load") as HTMLMeterElement).value = j.draw;
    show(
      "gauges",
      "Battery " +
        j.batteryLabel +
        "%\n" +
        Math.round(Math.abs(j.speed) * 600) +
        " RPM\nMotor " +
        formatTemp(28 + Math.abs(j.speed) * 9, 0),
    );
    show(
      "heading",
      roadLabel(j,beatty)+" · " + (j.odometer * 0.0018).toFixed(2) + " km\n" + (j.faultAlert || j.state) + " · Cab " + formatTemp(j.rooms.Cab, 0),
    );
    if (shownCruise !== j.cruise) syncCruise(); // Someone else can turn the dial.
    updateSteps(driverSteps);
    (el("auto") as HTMLButtonElement).disabled = !!pilotRefusal();
    for (const id of ["auto","barAuto"]) el(id).classList.toggle("waiting",j.pilotAlert);
    el("arrays").classList.toggle("waiting",j.panelsWaiting);
    show("auto", "Autopilot " + (j.autopilot ? "on" : "off"));
    el("auto").setAttribute("aria-pressed", String(j.autopilot));
    show("barAuto", "Autopilot " + (j.autopilot ? "on" : "off"));
    el("barAuto").setAttribute("aria-pressed", String(j.autopilot));
    (el("barAuto") as HTMLButtonElement).disabled = (el("auto") as HTMLButtonElement).disabled;
    show(
      "generation",
      "+" +
        j.generationKW.toFixed(1) +
        " kW\n" +
        Math.round(j.extension * 100) +
        "% extended",
    );
    show("arrays", j.requested ? "Retract solar panels" : "Deploy solar panels");
  }
  button.onclick = () => panelFocus ? panelFocus.press() : use();
  const sight = document.createElement("div");
  sight.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:5px;height:5px;border:1px solid black;border-radius:50%;background:white;pointer-events:none";
  sight.hidden = true;
  document.body.append(sight);
  // Receiver controls are batched into the housing. Share the same local
  // hit areas for the focus highlight and the click action.
  const glow = new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    color:0xfff4c0,transparent:true,opacity:.32,depthWrite:false,
  }));
  glow.raycast = () => {};
  function receiverButton(hit:T.Intersection) {
    if (!hit.object.parent) return;
    const node = hit.object.parent;
    if (node.name !== "radio.receiver" || !current("radio")) return;
    const {x,y} = node.worldToLocal(hit.point.clone());
    const sound = radio.sound;
    function dial(x:number,y:number,w:number,press:()=>void) {
      return {node,x,y,z:.037,w,h:w,label:y>0?"Raise squelch":"Lower squelch",press};
    }
    function key(x:number,y:number,label:string,press:()=>void) {
      return {node,x,y,z:.017,w:.028,h:.018,label,press};
    }
    if (Math.abs(x-.076)<.025 && Math.abs(y)<.065) {
      if (Math.abs(y)<.018) return key(.076,0,"Toggle adaptive squelch",()=>{sound.auto=!sound.auto;});
      return dial(.076,y>0 ? .042 : -.04,.035,()=>{
        sound.auto=false;
        sound.squelch=T.MathUtils.clamp(sound.squelch+(y>0 ? 5 : -5),0,100);
      });
    }
    if (y<-.06 && x>=-.138 && x<.048) {
      const i = Math.floor((x+.138)/.031);
      return key(-.123+i*.031,-.077,"Channel "+(i+1),()=>setChannel(i+1));
    }
  }
  canvas.addEventListener("click", (e) => {
    const press = mousePress;
    mousePress = undefined;
    if (settled || lookedAround) {
      e.preventDefault();
      return;
    }
    if (!operates(press)) return;
    if (press.handled) e.preventDefault();
    press.run();
  });
  return {
    // The animal handler leaves a tap alone once a control has claimed it.
    get claimed() { return settled || operates(mousePress); },
    // For touches that land on something drawn over the scene. Consoles are too
    // broad a target here: an idle tap on the thumbstick must not open a panel.
    tapAt(e: PointerEvent) {
      const control = controlAt(e);
      if (control && !control.station) return () => { if (canOperate()) control.run(); };
    },
    use,
    walk,
    view,
    facing,
    pause() {
      presses.clear();
      mousePress = undefined;
      endPan();
      release();
    },
    settings() {
      const { headlights, cabLight, yaw, pitch } = view;
      return { channel:consoles.channel, radioSound:{...radio.sound}, seated: driving(), headlights, cabLight, yaw, pitch };
    },
    restore(s: Settings) {
      consoles.channel = tune(s.channel);
      Object.assign(radio.sound,s.radioSound ?? defaultRadioSound);
      showSound();
      if (s.seated) seats.take("driver", me.id);
      else seats.leave("driver", me.id);
      j.headlights = s.headlights as typeof j.headlights;
      view.yaw = s.yaw;
      view.pitch = s.pitch;
      facing.x = 0;
      facing.z = -1;
      syncCruise();
    },
    get twisting(){return !!panelDrag;},
    get focusedDoor(){return doorFocus?.door;},
    useFocusedControl() {
      if (panelDrag) return true;
      if (panelFocus && (driving() || current(panelFocus.station)) && canInteract() && !overview() &&
          !walker.route && !document.querySelector("dialog[open]")) {
        panelFocus.press();
        return true;
      }
      if (!doorFocus || !inReach(doorFocus.door) || !canInteract() || overview() ||
          walker.route || document.querySelector("dialog[open]")) return false;
      send({do:"door",name:doorFocus.door.name});
      return true;
    },
    get channel(){return consoles.channel;},
    get radarOpen() { return panel.open && active==="weather"; },
    get seated() {
      return driving();
    },
    seat: cabItems.seat,
    update(compact: boolean, wide: boolean) {
      // Switches and their labels are subpixel details in the distant truck view.
      // Restore them before picking, including the first frame back in the cab.
      for(const group of bank.fineControls) group.visible=!wide;
      doorways.place(driving() || walkingLook(),overview(),inReach);
      const near = driving() || walker.doors.nearest(walker.doorPosition) || current();
      const ready = near && !overview() && !walker.route && canInteract() && !document.querySelector("dialog[open]");
      const weapon = armed();
      const aiming = walkingLook() && (weapon || mouseAim());
      sight.hidden = !(ready && aiming && !weapon);
      // A drawn weapon has its own center reticle, even with the cursor released.
      // Overhead aiming uses the cursor. E operates the outlined object.
      const hit = ready && panelDrag ? panelDrag.hit : ready && !pan && drag === undefined && (aiming || cursor)
        ? pick(aiming ? undefined : cursor) : undefined;
      doorFocus = doorways.target(hit);
      if (doorFocus && !inReach(doorFocus.door)) doorFocus = undefined;
      doorways.focus(doorFocus);
      const key = hit && reachableKey(hit.object);
      bank.update(key ? hit?.object : undefined);
      const receiver = !key && hit && receiverButton(hit);
      panelFocus = receiver ? {station:"radio",label:()=>receiver.label,
        press(){receiver.press();showSound();}} : key;
      glow.visible = !!receiver;
      if (receiver) {
        const {node,x,y,z,w,h} = receiver;
        if (glow.parent !== node) node.add(glow);
        glow.position.set(x,y,z);
        glow.scale.set(w,h,1);
      }
      if (panel.open) {
        const value = refresh();
        if (readout.textContent !== value) readout.textContent = value;
      }
      el("controls").classList.toggle("driving", driving());
      if (driving()) {
        updateDriver();
        return;
      }
      if (drawer) showDrawer(false);
      const id = doorFocus ? undefined : current();
      button.hidden = !id;
      if (id) {
        const label =
          (compact ? "" : "E · ") + (panelFocus?.label() ?? (id==="solar" && isVan(walker.structure.plan) ? "Survivor · Camper van" : targets[id].prompt));
        if (button.textContent !== label) button.textContent = label;
      }
      return panelFocus ? undefined : id;
    },
  };
}
