import { atmosphere, reading, seasons, spacing, year } from "./atmosphere.ts";
import type { Weather } from "./weather.ts";
import type { Journey } from "./power.ts";

export function vehicleWeather(w: Weather) {
  const intensity = Math.round(w.strength * 100);
  return `${w.strength ? w.hail ? "Hail" : "Rain" : "Clear"} · Intensity ${intensity}% · Storm wind ${w.wind < 0 ? "←" : w.wind > 0 ? "→" : ""}${Math.round(Math.abs(w.wind)*3.6)} km/h`;
}

function layers(air: ReturnType<typeof atmosphere>) {
  return `Surface  ${reading(air.surface)}\nUpper    ${reading(air.upper)}`;
}

export function weatherLab(w: Weather, j: Journey) {
  const panel = document.createElement("dialog");
  panel.id = "weather-lab";
  panel.innerHTML = `
    <div class="vehicle">
      <button class="close">Close</button>
      <h2>Vehicle · F8</h2>
      <strong class="storm"></strong>
      <div class="layers"></div>
      <label><input type="checkbox"> Keep vehicle readings on HUD</label>
    </div>
    <div class="tools">
      <div class="map">
        <label>Pressure <select class="layer"><option>Surface</option><option>Upper</option></select></label>
        · 500 m · forward ↑
        <div class="grid" tabindex="0" role="group" aria-label="Pressure map. Move with arrows, Enter to pin."></div>
        Blue low → amber high · white center
      </div>
      <div>
        <div class="inspect"><strong></strong><div class="layers"></div></div>
        Hover or use arrows to inspect. Click, tap or press Enter to pin an offset. Repeat to release.
        <p class="summary"></p>
        <input aria-label="Year position in seconds" type="range" min="0" max="4799" style="width:100%">
        <div class="seasons">${seasons.map(s => `<button>${s}</button>`).join("")}</div>
        <label>Climate rate <select class="rate"><option>0</option><option selected>1</option><option>10</option><option>60</option></select> × game</label>
        <p>Clock edits persist in saves. Rate resets on close. Daylight and storms run separately. Intensity is relative. Snow and local precipitation rates are pending.</p>
      </div>
    </div>`;
  const hud = document.createElement("div");
  hud.id = "weather-readout";
  hud.hidden = true;
  document.body.append(panel, hud);
  const slider = panel.querySelector<HTMLInputElement>("[type=range]")!;
  const keep = panel.querySelector<HTMLInputElement>("[type=checkbox]")!;
  const rate = panel.querySelector<HTMLSelectElement>(".rate")!;
  const layer = panel.querySelector<HTMLSelectElement>(".layer")!;
  const grid = panel.querySelector<HTMLElement>(".grid")!;
  const center = 144;
  let pinned: number | undefined;
  let cursor = center;
  const offset = (i: number) => [(i%17-8)*spacing,(8-Math.floor(i/17))*spacing];
  const sample = (x=0,y=0) => atmosphere(w.seed,w.climateTime,j.hour,x,j.distance*1.8+y);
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
    panel.querySelector(".inspect .layers")!.textContent = layers(sample(x,y));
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
    const storm = vehicleWeather(w);
    if (!panel.open) {
      hud.textContent = `${c.season} · ${storm}\n${layers(air)}`;
      return;
    }
    slider.value = String(Math.floor(w.climateTime % year));
    panel.querySelector(".summary")!.textContent =
      `${c.season} · ${(w.climateTime%year/60).toFixed(2)} / 80 min · seed ${w.seed}` +
      (c.blend ? `\n${c.from} → ${c.to} ${Math.round(c.blend*100)}%` : "");
    panel.querySelector(".vehicle .layers")!.textContent = layers(air);
    panel.querySelector(".storm")!.textContent = storm;
    inspect(cursor);
    cells.forEach((cell,i) => {
      const air = sample(...offset(i));
      const p = layer.selectedIndex ? air.upper.pressure : air.surface.pressure;
      const f = layer.selectedIndex ? (p-540)/16 : (p-1013)/20;
      cell.style.background = `rgb(${135+115*f},${145+35*f},${145-100*f})`;
    });
  }
  layer.onchange = update;
  function seek(t: number) {
    w.climateTime = Math.floor(w.climateTime/year)*year+t;
    update();
  }
  slider.oninput = () => seek(slider.valueAsNumber);
  panel.querySelectorAll(".seasons button").forEach((b,i) =>
    b.addEventListener("click",()=>seek(i*1200+600)));
  panel.querySelector(".close")!.addEventListener("click",()=>panel.close());
  let timer = 0;
  panel.onclose = () => {
    rate.value = "1";
    hud.hidden = !keep.checked;
    if (keep.checked) update();
    else clearInterval(timer);
  };
  return {
    panel,
    open() {
      clearInterval(timer);
      hud.hidden = true;
      panel.showModal();
      cursor = pinned ?? center;
      cells.forEach(cell => cell.classList.remove("active"));
      update();
      timer = window.setInterval(update,200);
    },
    rate: () => panel.open ? Number(rate.value) : 1
  };
}
