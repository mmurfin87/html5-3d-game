import { formatSpeed, formatTemp } from "./units.ts";
import {stormDefaults, stormKeys, minScale, maxScale} from "./stormSettings.ts";
import {devices,labels,type Device} from "./devices.ts";
import { panelCover, snowReport, surfaces, snowPace } from "./snow.ts";
import type { Snowpack } from "./snowpack.ts";
import { scenarios, type Scenario } from "./severe.ts";
import { reading, seasons, spacing, year } from "./atmosphere.ts";
import type { Conditions } from "./fronts.ts";
import type { Weather } from "./weather.ts";
import type { Journey } from "./power.ts";
import { patience, type Ask } from "./developer.ts";

export function vehicleWeather(a: Conditions) {
  const wind = Math.hypot(a.surface.forward,a.surface.east)*a.gust;
  return (a.nearest<1500 ? a.stage+" "+Math.round(a.nearest)+" m · " : "")+`${a.fog>.65 && !a.mm ? "Fog" : a.type} · ${a.mm.toFixed(1)} mm/h · Gust ${formatSpeed(wind)} · ${Math.round(a.irradiance)} W/m² · Vis ${Math.round(a.sight.metres)} m`;
}

function layers(air: Conditions) {
  return `Surface  ${reading(air.surface)}\nUpper    ${reading(air.upper)}\n`+
    `${air.front} · Cloud ${Math.round(air.cloud*100)}% · Fog ${Math.round(air.fog*100)}%\n`+
    `Dew ${formatTemp(air.dew)} · Ground ${formatTemp(air.ground)} · Δ ${air.tendency.toFixed(1)} hPa/15s\nCharge ${Math.round(air.charge*100)}% · Shear ${formatSpeed(air.shear)}`;
}

// Everything here that changes the world goes through `send`. On a server's world
// that only asks, and what came of it shows a moment later (`remote`).
export function weatherLab(w: Weather, snow: Snowpack, j: Journey, online:Readonly<Record<Device,boolean>>, pace:{readonly climateRate:number},
  send:Ask, remote=false) {
  const panel = document.createElement("dialog");
  panel.id = "weather-lab";
  panel.setAttribute("aria-label","Weather console");
  panel.innerHTML = `
    <div class="vehicle">
      <button class="close">Close</button>
      <h2>Vehicle weather · F8</h2>
      <strong class="storm"></strong>
      <div class="layers"></div>
      <label><input type="checkbox"> Keep vehicle readings on HUD</label>
    </div>
    <div class="tools">
      <div class="map">
        <label>Map <select class="layer"><option>Surface pressure</option><option>Upper pressure</option><option selected>Precipitation</option><option>Visibility</option><option>Severe weather</option></select></label>
        · 500 m · forward ↑
        <div class="grid" tabindex="0" role="group" aria-label="Weather map. Move with arrows, Enter to pin."></div>
        <div class="legend"></div>
      </div>
      <div>
        <div class="seed">
          <label>Seed a storm <select>${scenarios.map(s=>`<option>${s}</option>`).join("")}</select></label>
          <button>Develop</button>
          <div role="status">Aims at the pin or vehicle position. Allow 15–45 climate seconds.</div>
        </div>
        <details class="tuning">
          <summary>Storm settings</summary>
          <p>Size and duration affect new storms. Rain, snow and extra lightning bolts change live. Saved with this game.</p>
          <div></div>
          <button>Reset storm defaults</button>
        </details>
        <div>
          <button class="strike">Enable click-to-strike lightning</button>
        </div>
        <details class="devices">
          <summary>Instruments · all online</summary>
          <div></div>
          <button>Restore all</button> · ${remote ? "For everyone aboard" : "Session only"}
        </details>
        <div class="loads">
          <label>Snow <select>${surfaces.map(s=>`<option>${s.name}</option>`).join("")}</select></label>
          <div></div>
          <button class="powder">Add 20 cm of snowfall everywhere</button>
          <span class="remaining" role="status"></span>
        </div>
        <div class="inspect"><strong></strong><div class="layers"></div></div>
        Hover or use arrows to inspect. Click, tap or press Enter to pin an offset. Repeat to release.
        <p class="summary"></p>
        <input aria-label="Year position in seconds" type="range" min="0" max="4799" style="width:100%">
        <div class="seasons">${seasons.map(s => `<button>${s}</button>`).join("")}</div>
        <label>Climate rate <select class="rate"><option>0</option><option selected>1</option><option>10</option><option>60</option></select> × game</label>
        <p>${remote ? "These change the weather for everyone in this world." : "Clock edits persist in saves."} Rate resets on close. Scrubbing regenerates cells. Rates are liquid equivalent. Climate speed moves storms while the day clock runs normally.</p>
      </div>
    </div>`;
  const {touch,settled,clear}=patience();
  const faults=panel.querySelector(".devices")!;
  const switches=devices.map(key=>{
    const label=document.createElement("label");
    const toggle=document.createElement("input");
    toggle.type="checkbox";
    toggle.checked=online[key];
    toggle.onchange=()=>{ touch(toggle,send({do:"instrument",id:key,on:toggle.checked})); status(); };
    label.append(toggle,labels[key]);
    faults.querySelector("div")!.append(label);
    return {key,toggle};
  });
  function status(){
    for(const {key,toggle} of switches) if(settled(toggle)) toggle.checked=online[key];
    const count=switches.filter(({toggle})=>!toggle.checked).length;
    faults.querySelector("summary")!.textContent="Instruments · "+(count?count+" offline":"all online");
  }
  faults.querySelector("button")!.onclick=()=>{
    for(const {key,toggle} of switches) if(!toggle.checked){
      toggle.checked=true;
      touch(toggle,send({do:"instrument",id:key,on:true}));
    }
    status();
  };
  const hud = document.createElement("div");
  hud.id = "weather-readout";
  hud.hidden = true;
  const stopStrike = document.createElement("button");
  stopStrike.id = "stop-strike";
  stopStrike.textContent = "Lightning active · Stop (Esc)";
  stopStrike.hidden = true;
  document.body.append(panel, hud, stopStrike);
  const slider = panel.querySelector<HTMLInputElement>("[type=range]")!;
  const tuning = panel.querySelector(".tuning")!;
  const names = {size:"Storm size",duration:"Duration",lightning:"Extra bolts",snow:"Snowfall",rain:"Rainfall"};
  const controls = stormKeys.map(key=>{
    const row = document.createElement("label");
    const input = document.createElement("input");
    const value = document.createElement("span");
    value.setAttribute("aria-hidden","true");
    input.type="range";
    input.min=String(minScale);
    input.max=String(maxScale);
    input.step="0.1";
    function show(scale:number){
      input.value=String(scale);
      value.textContent=scale.toFixed(1)+"×";
      input.setAttribute("aria-valuetext",value.textContent);
    }
    function set(scale:number){
      show(scale);
      touch(input,send({do:"stormSetting",key,value:scale}));
    }
    input.oninput=()=>{
      set(input.valueAsNumber);
      update();
    };
    row.append(names[key],input,value);
    tuning.querySelector("div")!.append(row);
    return {sync:()=>{ if(settled(input)) show(w.tuning[key]); },reset:()=>set(stormDefaults[key])};
  });
  tuning.querySelector("button")!.onclick=()=>{
    for(const control of controls) control.reset();
    update();
  };
  const keep = panel.querySelector<HTMLInputElement>("[type=checkbox]")!;
  const rate = panel.querySelector<HTMLSelectElement>(".rate")!;
  const setRate = (value: number) => {
    rate.value = String(value);
    touch(rate,send({do:"climateRate",rate:value}));
  };
  rate.onchange = () => setRate(Number(rate.value));
  const layer = panel.querySelector<HTMLSelectElement>(".layer")!;
  const grid = panel.querySelector<HTMLElement>(".grid")!;
  const center = 144;
  let pinned: number | undefined;
  let cursor = center;
  const offset = (i: number) => [(i%17-8)*spacing,(8-Math.floor(i/17))*spacing];
  let seeded: Weather["cells"][number] | undefined;
  const sample = (x=0,y=0) => w.sample(j.clock.hour,x,j.distance*1.8+y);
  const cells = Array.from({length:289}, (_,i) => {
    const cell = document.createElement("span");
    if (i === center) cell.className = "center";
    cell.onpointerenter = () => inspect(i);
    cell.onclick = () => toggle(i);
    grid.append(cell);
    return cell;
  });
  function inspect(i: number) {
    cells[cursor].classList.remove("active");
    cursor = i;
    cells[i].classList.add("active");
    const [x,y] = offset(i);
    panel.querySelector(".inspect strong")!.textContent =
      `${i === pinned ? "Pinned" : "Sample"} · ${Math.abs(x)} m ${x<0?"left":"right"} · ${Math.abs(y)} m ${y<0?"back":"ahead"}`;
    const air = sample(x,y);
    panel.querySelector(".inspect .layers")!.textContent = vehicleWeather(air)+"\n"+layers(air);
  }
  function toggle(i: number) {
    if (pinned !== undefined) cells[pinned].classList.remove("pinned");
    pinned = pinned === i ? undefined : i;
    if (pinned !== undefined) cells[pinned].classList.add("pinned");
    inspect(i);
  }
  grid.onpointerleave = () => inspect(pinned ?? center);
  grid.onkeydown = e => {
    const col = cursor % 17;
    if (e.key === "ArrowLeft") inspect(cursor - Number(col>0));
    else if (e.key === "ArrowRight") inspect(cursor + Number(col<16));
    else if (e.key === "ArrowUp") inspect(cursor >= 17 ? cursor-17 : cursor);
    else if (e.key === "ArrowDown") inspect(cursor < 272 ? cursor+17 : cursor);
    else if (e.key === "Enter") toggle(cursor);
    else return;
    e.preventDefault();
  };
  function update() {
    const air = sample();
    const c = air.climate;
    const recent = w.strike.time>=0 && w.climateTime-w.strike.time<30
      ? " · Strike: "+w.strike.target+" ("+Math.round(w.climateTime-w.strike.time)+"s ago)" : "";
    const storm = vehicleWeather(air)+recent;
    const loads=snowReport(snow.deposits);
    if (!panel.open) {
      hud.textContent = `${c.season} · ${storm}\n${layers(air)}\n${loads}`;
      return;
    }
    if (seeded && !w.cells.includes(seeded)) {
      panel.querySelector(".seed [role=status]")!.textContent="Seeded cell no longer active.";
      seeded=undefined;
    }
    if (settled(slider)) slider.value = String(Math.floor(w.climateTime % year));
    // Snowfall and new storms start a stopped climate again.
    if (settled(rate)) rate.value = String(pace.climateRate);
    controls.forEach(control=>control.sync());
    status();
    panel.querySelector(".summary")!.textContent =
      `${c.season} · ${(w.climateTime%year/60).toFixed(2)} / 80 min · seed ${w.seed}` +
      (c.blend ? `\n${c.from} → ${c.to} ${Math.round(c.blend*100)}%` : "");
    panel.querySelector(".vehicle .layers")!.textContent = layers(air);
    panel.querySelector(".storm")!.textContent = storm;
    panel.querySelector(".remaining")!.textContent=w.powderTicks
      ? w.powderTicks+" cm left · 1 cm per climate second" : "";
    const index=panel.querySelector<HTMLSelectElement>(".loads select")!.selectedIndex;
    const deposit=snow.deposits[index];
    const walkPace=snowPace(deposit.depth);
    const map=deposit.grid?.depth;
    const walkable=["ground","deck"].includes(surfaces[index].kind);
    panel.querySelector(".loads div")!.textContent =
      (map ? "Mean " : "") + `${(deposit.depth*100).toFixed(1)} cm · ${deposit.mass.toFixed(2)} kg/m² · ${formatTemp(deposit.temperature)}` +
      (surfaces[index].kind==="panel" ? " · "+Math.round(panelCover(deposit)*100)+"% covered" : "") +
      (map ? " · Peak "+(Math.max(...map)*100).toFixed(1)+" cm" : walkable ? (walkPace ? " · Pace "+Math.round(walkPace*100)+"%" : " · Impassable") : "");
    panel.querySelector(".vehicle .layers")!.textContent += "\n"+loads;
    inspect(cursor);
    panel.querySelector(".legend")!.textContent = layer.selectedIndex===4 ? "Violet shows charge. Gold marks rotation. White marks the latest strike." : layer.selectedIndex===3 ? "Visibility · red below 10 m, gold below 100 m, teal above." : layer.selectedIndex===2
      ? "Rain teal · snow white · sleet blue · hail gold. Brighter means heavier."
      : "Blue low → amber high · white center";
    cells.forEach((cell,i) => {
      const air = sample(...offset(i));
      if (layer.selectedIndex===4) {
        const [x,y]=offset(i);
        const hit=recent && Math.abs(w.strike.x-x)<spacing/2 && Math.abs(w.strike.y-j.distance*1.8-y)<spacing/2;
        cell.style.background=hit ? "#fff" : air.nearest<355 ? "#ffc552" :
          `rgb(${12+184*air.charge},32,${55+198*air.charge})`;
        return;
      }
      if (layer.selectedIndex===3) {
        const m = air.sight.metres;
        cell.style.background = m<10 ? "#ff6559" : m<100 ? "#f9bd58" : m<300 ? "#53bbac" : "#246065";
        return;
      }
      if (layer.selectedIndex===2) {
        const color = air.type==="Snow" ? "240,250,255" : air.type==="Hail" ? "255,178,50"
          : air.type==="Sleet" ? "90,150,255" : "55,240,193";
        cell.style.background = air.mm ? `rgba(${color},${.22+.78*air.strength})` : "#081e28";
        return;
      }
      const p = layer.selectedIndex ? air.upper.pressure : air.surface.pressure;
      const f = layer.selectedIndex ? (p-540)/16 : (p-1013)/20;
      cell.style.background = `rgb(${135+115*f},${145+35*f},${145-100*f})`;
    });
  }
  panel.querySelector<HTMLButtonElement>(".powder")!.onclick = () => {
    send({do:"snowfall"});
    update();
  };
  const scenario = panel.querySelector<HTMLSelectElement>(".seed select")!;
  panel.querySelector<HTMLButtonElement>(".seed button")!.onclick = () => {
    const [x,y] = offset(pinned ?? center);
    const kind = scenario.value as Scenario;
    const ok = w.cells.length<96;
    if (ok) send({do:"storm",kind,x,y:j.distance*1.8+y});
    // A copy of a server's world gets new cells with every message.
    if (ok && !remote) seeded=w.cells.at(-1);
    layer.selectedIndex = ["Thunderstorm","Tornado","Hail"].includes(kind) ? 4 : kind==="Dense fog" ? 3 : 2;
    panel.querySelector(".seed [role=status]")!.textContent = ok
      ? kind+" developing toward "+(pinned===undefined?"your current location":"the pin")+". Allow 15–45 climate seconds."
      : "Storm limit reached. Wait for a cell to dissipate.";
    update();
  };
  layer.onchange = update;
  function seek(t: number) {
    slider.value = String(t);
    touch(slider,send({do:"season",time:t}));
    update();
  }
  slider.oninput = () => seek(slider.valueAsNumber);
  panel.querySelectorAll(".seasons button").forEach((b,i) =>
    b.addEventListener("click",()=>seek(i*1200+600)));
  panel.querySelector(".close")!.addEventListener("click",()=>panel.close());
  let timer = 0;
  panel.onclose = () => {
    if (pace.climateRate !== 1) setRate(1);
    hud.hidden = !keep.checked;
    if (keep.checked) update();
    else clearInterval(timer);
  };
  return {
    panel,
    startStrike: panel.querySelector<HTMLButtonElement>(".strike")!,
    stopStrike,
    open() {
      clearInterval(timer);
      hud.hidden = true;
      clear();
      panel.showModal();
      cursor = pinned ?? center;
      cells.forEach(cell => cell.classList.remove("active"));
      update();
      timer = window.setInterval(update,200);
    }
  };
}
