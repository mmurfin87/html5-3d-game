import { doorTitle, type CabDoors } from "./doors.ts";
import { positionText } from "./doorPlan.ts";
import { survivorPower } from "./instruments.ts";
import type { Journey } from "./power.ts";

export function vanPanel(root: HTMLElement, system: CabDoors, journey: Journey, solar: HTMLButtonElement) {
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

  const rows = system.cabLeaves.map(door => {
    const name = doorTitle(door,true);
    const row = document.createElement("div");
    row.className = "entry";
    row.setAttribute("role","group");
    row.setAttribute("aria-label",name+" door");
    const title = document.createElement("strong");
    title.textContent = name;
    const state = document.createElement("small");
    title.append(state);
    row.append(title);
    const toggle = control(row,"Open",()=>door.press());
    get("vanDoors").append(row);
    return () => {
      text(state,positionText(door));
      state.classList.toggle("ajar",door.open>0);
      text(toggle,door.manualOpen ? "Close" : "Open");
    };
  });
  const auto = control(get("vanModes"),"",()=>system.setAuto(!system.auto));
  control(get("vanModes"),"Close all",()=>system.lockdown());
  control(get("vanPower"),"Solar",()=>solar.click()).id = "vanSolar";

  function update() {
    const power = survivorPower(journey);
    text(get("vanCharge"),journey.batteryLabel+"%");
    if (meter.value !== journey.charge) meter.value = journey.charge;
    text(get("vanRuntime"),power.remaining+(journey.bus.battery<0 && journey.mainOnline && journey.storedKWh ? " left" : ""));
    text(get("vanGeneration"),power.generation);
    text(get("vanLoad"),power.load);
    text(get("vanSolar"),journey.requested ? "Retract solar" : "Deploy solar");
    text(get("vanDrive"),journey.motorOnline ? Math.round(journey.extension*100)+"% deployed" : "Drive offline");
    text(auto,"Auto doors: "+(system.auto ? "On" : "Off"));
    pressed(auto,system.auto);
    for (const refresh of rows) refresh();
  }
  return {update};
}
