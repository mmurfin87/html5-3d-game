import type { Send } from "./commands.ts";
import type { CabDoors, Leaf } from "./doors.ts";
import { positionText } from "./doorPlan.ts";
import { survivorPower } from "./instruments.ts";
import type { Journey } from "./power.ts";

export function vanPanel(root: HTMLElement, system: CabDoors, journey: Journey, solar: HTMLButtonElement, send: Send) {
  const get = (id:string) => root.querySelector<HTMLElement>("#"+id)!;
  const meter = root.querySelector("meter")!;
  const text = (node:HTMLElement, value:string) => {
    if (node.textContent !== value) node.textContent = value;
  };
  function pressed(node:HTMLButtonElement, value:boolean) {
    if (node.getAttribute("aria-pressed") !== String(value)) node.setAttribute("aria-pressed",String(value));
  }
  function control(parent:HTMLElement, name:string, action:()=>void) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.onclick = () => { action(); update(); };
    parent.append(button);
    return button;
  }

  let shown: CabDoors["leaves"] | undefined;
  let rows: (() => void)[] = [];
  // The vehicle's own doors, listed again whenever it becomes another type.
  function list() {
    if (shown === system.leaves) return;
    shown = system.leaves;
    get("vanDoors").replaceChildren();
    rows = shown.map(entry);
  }
  function entry(door: Leaf) {
    const name = system.title(door);
    const row = document.createElement("div");
    row.className = "entry";
    row.setAttribute("role","group");
    row.setAttribute("aria-label",name+" door");
    const title = document.createElement("strong");
    title.textContent = name;
    const state = document.createElement("small");
    title.append(state);
    row.append(title);
    const toggle = control(row,"Open",()=>send({do:"door",name:door.name}));
    get("vanDoors").append(row);
    return () => {
      text(state,positionText(door));
      state.classList.toggle("ajar",door.open>0);
      text(toggle,door.manualOpen ? "Close" : "Open");
    };
  }
  const auto = control(get("vanModes"),"Auto doors",()=>send({do:"doors",auto:true}));
  const lockdown = control(get("vanModes"),"Lockdown",()=>send({do:"doors",auto:false}));
  control(get("vanPower"),"Solar",()=>solar.click()).id = "vanSolar";

  function update() {
    const power = survivorPower(journey);
    text(get("vanCharge"),journey.batteryLabel+"%");
    if (meter.value !== journey.charge) meter.value = journey.charge;
    text(get("vanRuntime"),power.remaining+(journey.bus.battery<0 && journey.mainOnline && journey.storedKWh ? " left" : ""));
    text(get("vanGeneration"),power.generation);
    text(get("vanLoad"),power.load);
    text(get("vanSolar"),journey.requested ? "Retract solar" : "Deploy solar");
    text(get("vanDrive"),journey.motorOnline || journey.cranked ? Math.round(journey.extension*100)+"% deployed" : "Drive offline");
    pressed(auto,!system.locked);
    pressed(lockdown,system.locked);
    list();
    for (const refresh of rows) refresh();
  }
  return {update};
}
